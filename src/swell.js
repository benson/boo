import * as T from 'three'
import { fluidStep } from './waves.js'

// Long gravity mode, k = 1/L. The open-ocean transport depth is
// tanh(kH)/k. It approaches H over the rising body and L in deep water.
// L is a penetration length, never a collision plane.
export const L = 7.5
export const draft = 0.56
export const pad = 24
export function column(y) {
  return y >= -2 ? L + 2 + y : L * Math.exp((y + 2) / L)
}
export function geometry(sea, cell) {
  const { left, right, length, round } = sea.d
  const width = right - left + 2 * pad,
    height = length + 2 * pad
  const nx = Math.ceil(width / cell),
    ns = Math.ceil(height / cell)
  const data = new Float32Array(nx * ns * 2)
  // R = underside elevation (m), G = walkable crest. A wall is
  // impermeable above its keel, but deep flow can go underneath it.
  for (let i = 0; i < data.length; i += 2) {
    data[i] = 8
    data[i + 1] = 8
  }
  const stamp = (x, s, w, l, bottom, top, a = 0) => {
    const co = Math.cos(a),
      si = Math.sin(a)
    const X = Math.abs(w * co) + Math.abs(l * si),
      S = Math.abs(l * co) + Math.abs(w * si)
    for (
      let j = Math.max(0, Math.floor(((s + pad - S / 2) * ns) / height));
      j < Math.min(ns, ((s + pad + S / 2) * ns) / height);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(((x - left + pad - X / 2) * nx) / width));
        i < Math.min(nx, ((x - left + pad + X / 2) * nx) / width);
        i++
      ) {
        const dx = ((i + 0.5) * width) / nx + left - pad - x,
          ds = ((j + 0.5) * height) / ns - pad - s
        if (Math.abs(dx * co + ds * si) > w / 2 || Math.abs(ds * co - dx * si) > l / 2) continue
        const k = 2 * (j * nx + i)
        if (bottom < data[k]) {
          data[k] = bottom
          data[k + 1] = top
        }
      }
  }
  if (round)
    for (let i = 0; i < 20; i++) {
      const a = (i * Math.PI) / 10
      stamp(15 * Math.cos(a), 16 + 15 * Math.sin(a), 0.45, 4.92, -draft, 8, a)
    }
  else {
    for (const x of [left, right]) stamp(x, length / 2, 0.36, length, -draft, 8)
    for (const s of [0, length]) stamp((right + left) / 2, s, right - left, 0.36, -draft, 8)
  }
  for (const b of sea.access?.masonry ?? []) stamp(b.x, b.s, b.w, b.l, -draft, 8)
  for (const b of sea.edges ?? []) {
    if (b.floating || ['pad', 'noodle', 'ring', 'raft', 'rope'].includes(b.type)) continue
    stamp(b.x0 ?? b.x, b.s0 ?? b.s, b.w, b.l, b.top - 0.36, b.top, b.angle)
  }
  return { nx, ns, width, height, data }
}

// Residual rinse water on the apron at load. Height in metres at the
// centre of each spill. The sheet solver takes over immediately, including
// drainage over exposed edges. Never feed it again on a quality change.
const spills = {
  1: [0.67, 2.21, 0.005],
  2: [-0.84, 2.58, 0.004],
  3: [1.05, 1.74, 0.006],
  5: [-0.53, 2.58, 0.004],
  6: [-0.94, 1.18, 0.006],
  7: [0.51, 2.54, 0.005],
  9: [0.93, 2.17, 0.003],
  10: [-0.68, 2.78, 0.006],
  11: [1.14, 1.67, 0.004],
}
const u = {
  rinse: { value: new T.Vector3() },
  shape: {},
  now: {},
  then: {},
  old: {},
  flux: {},
  dx: { value: new T.Vector2() },
  fraction: {},
  span: {},
  reset: {},
  pressure: {},
  ocean: { value: false },
  walls: {},
  rates: {},
  history: {},
  localRate: {},
  runoff: { value: new T.Vector3() },
}
const shared = `
uniform sampler2D shape,now,then,old,flux,rates,history,localRate;
uniform vec2 dx;
uniform float fraction,span,pressure;
uniform bool reset,walls,ocean;
 // A free surface only excludes the immersed portion of the body.
 // The rest of the emergent height belongs to the film, not the wake.
 float immersed(float h){return ocean?min(300.,h):h;}
const float L=${L},dt=${fluidStep},g=9.81;
const ivec2 X=ivec2(1,0),Y=ivec2(0,1);
vec2 profile(ivec2 i){
 vec2 q=texelFetch(shape,i,0).rg;
 if(!walls&&q.y>5.)q.x=8.;
 return q;
}
float bed(ivec2 i,float a){
 float y=texelFetch(now,i,0).r;
 return immersed(reset?y:mix(texelFetch(then,i,0).r,y,a))-300.;
}
float displaced(float y){return y>=-2.?L+2.+y:L*exp((y+2.)/L);}
float reach(float h){return L*tanh(max(0.,h)/L);}
`
function program(code) {
  const m = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: shared + code,
    }),
  )
  m.frustumCulled = false
  return m
}
// A bottom Fourier mode reaches the surface with gain sech(k*d).
// Split the displaced column at 0.7 and 2 m. Preserve the top slice
// locally for contact. For the two submerged slices match the small-k
// expansion (1 - (k*d)^2/2) with normalized Gaussian footprints.
// Filter the signed volume CHANGE, never the collision surface.
const split = program(`
vec3 layers(float h){
 float y=displaced(immersed(h)-300.);
 return vec3(min(L,y),clamp(y-L,0.,1.3),max(0.,y-L-1.3));
}
void main(){
 ivec2 i=ivec2(gl_FragCoord.xy);
 gl_FragColor=reset?vec4(0.):vec4((layers(texelFetch(now,i,0).r)-layers(texelFetch(then,i,0).r))/span,0.);
}`)
function spread(horizontal) {
  return program(`
void main(){
 ivec2 i=ivec2(gl_FragCoord.xy);
 vec3 local=texelFetch(rates,i,0).rgb;
 vec2 sum=local.xy,weight=vec2(1.);
 const vec2 scale=vec2(3.2,1.35);
 for(int k=1;k<=28;k++){
   ivec2 offset=${horizontal ? 'X' : 'Y'}*k;
   vec2 r=float(k)*dx.${horizontal ? 'x' : 'y'}/scale;
   vec2 w=exp(-.5*r*r);
   weight+=2.*w;
   if(all(lessThan(i+offset,textureSize(rates,0))))sum+=w*texelFetch(rates,i+offset,0).rg;
   if(all(greaterThanEqual(i-offset,ivec2(0))))sum+=w*texelFetch(rates,i-offset,0).rg;
 }
 vec2 v=sum/weight;
 ${
   horizontal
     ? ''
     : `
 // Relax over the gravitational response time sqrt(d/g). Constant
 // speeds pass unchanged and the signed tail drains on withdrawal.
 vec2 prior=reset?vec2(0.):texelFetch(history,i,0).rg;
 v=mix(prior,v,1.-exp(-span*sqrt(g/scale)));`
 }
 gl_FragColor=vec4(v,${horizontal ? '0.' : 'texelFetch(localRate,i,0).z'},0.);
}`)
}
const horizontal = spread(true),
  vertical = spread(false)
// Staggered local-inertia equations. Each face carries two signed
// discharges (m²/s), one through the opening below the slab and one
// over the crest. Both neighbours use exactly the same two numbers.
const faces = program(`
vec2 advance(ivec2 i,ivec2 j,vec2 q,float ds){
 vec4 a=texelFetch(old,i,0),b=texelFetch(old,j,0);
 vec2 A=profile(i),B=profile(j);
 float sill=max(bed(i,fraction),bed(j,fraction));
 float h=reach(min(min(A.x,B.x),max(a.x,b.x))-sill);
 float slope=(a.x-b.x+pressure*(a.w-b.w))/ds;
 float discharge=(q.x+dt*g*h*slope)/(1.+dt*(.12+.024*abs(q.x)/max(.00001,h*h)));
 float limit=h*min(5.,1.6*sqrt(g*h));
 discharge=clamp(discharge,-limit,limit);
 // Upwind wetting limiter, including a face exposed on just one side.
 discharge=clamp(discharge,-max(0.,b.x-sill)*.23*ds/dt,max(0.,a.x-sill)*.23*ds/dt);
 float sheet=0.;
 if(min(A.y,B.y)<5. && min(A.x,B.x)>-.55){
   float crest=max(A.y<5.?A.y:-1.,B.y<5.?B.y:-1.);
   float left=A.y<5.?A.y+a.y:a.x, right=B.y<5.?B.y+b.y:b.x;
   float d=max(0.,max(left,right)-crest);
   sheet=(q.y+dt*g*d*(max(crest,left)-max(crest,right))/ds)/
      (1.+dt*(.45+.018*abs(q.y)/max(1.e-6,d*d)));
   // Positivity bound on four outgoing faces of a draining cell.
   sheet=clamp(sheet,-max(0.,right-crest)*.24*ds/dt,max(0.,left-crest)*.24*ds/dt);
 }
 return vec2(discharge,sheet);
}
void main(){
 ivec2 i=ivec2(gl_FragCoord.xy);
 if(any(greaterThanEqual(i,textureSize(old,0)-1))){gl_FragColor=vec4(0.);return;}
 vec4 q=texelFetch(flux,i,0);
 vec2 e=advance(i,i+X,q.xz,dx.x),s=advance(i,i+Y,q.yw,dx.y);
 gl_FragColor=vec4(e.x,s.x,e.y,s.y);
}`)
const rinse = program(`
uniform vec3 rinse;
void main(){
 vec2 offset=gl_FragCoord.xy*dx-rinse.xy;
 float d=dot(offset*vec2(1.9,1.45),offset*vec2(1.9,1.45));
 float z=profile(ivec2(gl_FragCoord.xy)).y;
 float depth=abs(z-.5)<.01?rinse.z*max(0.,1.-d):0.;
 gl_FragColor=vec4(0.,depth,0.,0.);
}`)
const balance = program(`
uniform vec3 runoff;
// Local Lax-Friedrichs flux for steep fronts. Apply only to the
// continuity update, never accumulate this as momentum. Reconstruct
// both sides over the higher bed so a dry cell cannot donate water.
float front(ivec2 i,ivec2 j,float a){
 float b=texelFetch(old,j,0).x;
 float sill=max(bed(i,fraction),bed(j,fraction));
 float h=reach(min(min(profile(i).x,profile(j).x),max(a,b))-sill);
 return .38*sqrt(g*h)*(max(a,sill)-max(b,sill));
}
void main(){
 ivec2 i=ivec2(gl_FragCoord.xy);
 vec2 margin=vec2(min(i,textureSize(old,0)-1-i))*dx;
 float edge=min(margin.x,margin.y);
 if(edge<.01){gl_FragColor=vec4(0.);return;}
 vec4 a=texelFetch(old,i,0),q=texelFetch(flux,i,0);
 vec2 div=(q.xz-texelFetch(flux,i-X,0).xz)/dx.x+(q.yw-texelFetch(flux,i-Y,0).yw)/dx.y;
 div.x+=(front(i,i-X,a.x)+front(i,i+X,a.x))/dx.x
       +(front(i,i-Y,a.x)+front(i,i+Y,a.x))/dx.y;
 float y=bed(i,fraction);
 vec2 cap=profile(i);
 bool deck=cap.y<5.;
 float source=dt*dot(texelFetch(rates,i,0).rgb,vec3(1.));
 // Weakly compressible pressure head in a roofed column. Its storage
 // coefficient bounds the fast pressure mode at the grid CFL limit.
 float capacity=cap.x<1.8?.68:1.;
 float h=a.x+(source-dt*(div.x+(deck?0.:div.y)))/capacity;
 float water=deck?max(0.,a.y-dt*div.y):0.;
 // Deposit the collected runoff over its footprint and remove the
 // same volume from the column that supplied the film.
 if(runoff.z>0.){
   vec2 d=gl_FragCoord.xy*dx-runoff.xy;
   float dw=runoff.z*dt*exp(-dot(d,d)/.18)/.565487;
   if(deck){water+=dw;h-=dw/capacity;}
 }
 // Outgoing-wave sponge is entirely outside the playable footprint.
 h*=exp(-dt*7.*pow(1.-smoothstep(0.,17.,edge),2.));
 // Resolve the stagnation pressure of vertical squeeze flow. The
 // lateral escape velocity of a circular patch is R*w/(2*gap).
 float w=mix(a.z,source/dt,1.-exp(-dt/.38));
 float gap=max(0.,h-y);
 float speed=2.6*tanh(w*L/(5.2*max(.95,gap)));
 float head=mix(a.w,speed*abs(speed)/(2.*g),1.-exp(-dt/.26));
 gl_FragColor=vec4(max(y,h),water,w,head);
}`)
const pair = (filter = T.LinearFilter) =>
  [0, 1].map(
    () =>
      new T.WebGLRenderTarget(1, 1, {
        type: T.FloatType,
        minFilter: filter,
        magFilter: filter,
        depthBuffer: false,
      }),
  )
const transfer = pair(T.NearestFilter),
  memory = pair(T.NearestFilter)
// The top layer never spreads. Keep it in the source texture until
// the vertical pass, so all 57 vertical taps use two-channel storage.
transfer[1].texture.format = T.RGFormat
const state = pair(),
  q = pair(),
  eye = new T.Camera()
const top = [0, 1].map(
  () =>
    new T.WebGLRenderTarget(1, 1, {
      type: T.FloatType,
      format: T.RedFormat,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    }),
)
let previous
export const longMode = {
  surge: { value: null },
  discharge: { value: null },
  shell: { value: null },
  inset: { value: new T.Vector2() },
  active: { value: false },
}
// Target allocation and the room's solid raster don't require a live
// fluid tick. Leave the history reset for the first actual advance.
let prepared
export function prepareSwell(renderer, sea, tier) {
  if (prepared === sea && sea.swellTier === tier.grid) return
  prepared = sea
  const { left } = sea.d
  const { nx, ns, width, height, data } = geometry(
    sea,
    tier.grid > 400 ? 0.24 : tier.grid > 200 ? 0.28 : 0.34,
  )
  u.shape.value?.dispose()
  u.shape.value = new T.DataTexture(data, nx, ns, T.RGFormat, T.FloatType)
  u.shape.value.needsUpdate = true
  renderer.initTexture(u.shape.value)
  longMode.shell.value = u.shape.value
  longMode.inset.value.set(pad / width, pad / height)
  u.dx.value.set(width / nx, height / ns)
  const color = renderer.getClearColor(new T.Color()),
    alpha = renderer.getClearAlpha()
  renderer.setClearColor(0, 0)
  for (const rt of [...state, ...q, ...top, ...transfer, ...memory]) {
    rt.setSize(nx, ns)
    renderer.setRenderTarget(rt)
    renderer.clear()
  }
  if (spills[sea.n] && sea !== previous && !sea.swellTier) {
    const [x, s, height] = spills[sea.n]
    u.rinse.value.set(x - left + pad, s + pad, height)
    renderer.setRenderTarget(state[0])
    renderer.render(rinse, eye)
  }
  renderer.setClearColor(color, alpha)
  sea.swellTier = tier.grid
}

export function advanceSwell(renderer, sea, tier) {
  const enabled = !!sea.captureTop && !sea.isolated
  longMode.active.value = enabled
  if (!enabled) {
    previous = prepared = null
    return
  }
  const reset = sea !== previous || prepared !== sea || tier.grid !== sea.swellTier
  const { left, right, length } = sea.d
  if (reset) prepareSwell(renderer, sea, tier)
  previous = sea
  sea.captureTop(renderer, top[1], {
    left: left - pad,
    right: right + pad,
    bottom: -pad,
    length: length + pad,
  })
  u.reset.value = reset
  u.now.value = top[1].texture
  u.then.value = top[0].texture
  u.span.value = sea.frames.length / 60
  const pool = sea.spill
  if (pool?.v)
    u.runoff.value.set(
      pool.x / pool.v - left + pad,
      pool.s / pool.v + pad,
      (pool.v * 0.001) / u.span.value,
    )
  else u.runoff.value.z = 0
  sea.spill = null
  u.pressure.value = sea.pressure ?? 1
  u.ocean.value = sea.n === 13
  u.walls.value = sea.confined ?? true
  u.history.value = memory[0].texture
  renderer.setRenderTarget(transfer[0])
  renderer.render(split, eye)
  u.localRate.value = transfer[0].texture
  u.rates.value = transfer[0].texture
  renderer.setRenderTarget(transfer[1])
  renderer.render(horizontal, eye)
  u.rates.value = transfer[1].texture
  renderer.setRenderTarget(memory[1])
  renderer.render(vertical, eye)
  memory.reverse()
  u.rates.value = memory[0].texture
  const steps = sea.frames.length * 2
  for (let i = 1; i <= steps; i++) {
    u.fraction.value = i / steps
    u.old.value = state[0].texture
    u.flux.value = q[0].texture
    renderer.setRenderTarget(q[1])
    renderer.render(faces, eye)
    q.reverse()
    u.flux.value = q[0].texture
    renderer.setRenderTarget(state[1])
    renderer.render(balance, eye)
    state.reverse()
  }
  top.reverse()
  longMode.surge.value = state[0].texture
  longMode.discharge.value = q[0].texture
  if (reset) sea.longMode = { L, pad, shape: u.shape.value, dx: u.dx.value }
  sea.longMode.state = state[0]
  sea.longMode.top = top[0]
}

export const swellPasses = [split, vertical, rinse, faces, balance]
export { horizontal }
