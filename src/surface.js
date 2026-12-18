import * as T from 'three'
import { grid, dt, speed, maxSources } from './waves.js'

// RGBA16F = elevation, vertical velocity, aeration, high-water mark.
// Sampling the centre of each cell gives a zero normal derivative at
// closed walls (including the circular shaft). Portal mouths are sponges.
const update = new T.ShaderMaterial({
  depthTest: false,
  depthWrite: false,
  uniforms: {
    state: { value: null },
    transport: { value: null },
    extent: { value: new T.Vector3() },
    roundShaft: { value: false },
    stepSize: { value: new T.Vector2() },
    count: { value: 0 },
    sources: { value: new Float32Array(maxSources * 4) },
  },
  vertexShader: `varying vec2 st;
 void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader: `
 varying vec2 st;
 uniform sampler2D state, transport;
 // Horizontal velocity (m/s), and the displacement of material coordinates.
 layout(location=1) out vec4 flow;
 uniform vec3 extent;
 uniform vec2 stepSize;
 uniform bool roundShaft;
 uniform vec4 sources[${maxSources}];
 uniform int count;
 const float dt=${dt};
 bool outside(vec2 p){return roundShaft && distance(p,vec2(0.,16.))>=15.;}
 float neighbor(vec2 uv, float h){
   return outside(uv*extent.yz+vec2(extent.x,0.))?h:texture2D(state,uv).x;
 }
 void main(){
  vec2 p=vec2(extent.x,0.)+st*extent.yz;
  if(outside(p)){flow=vec4(0.);gl_FragColor=vec4(0.);return;}
  vec2 pixel=stepSize/extent.yz;
  vec4 prev=texture2D(state,st);
  vec2 ex=vec2(pixel.x,0.),ey=vec2(0.,pixel.y);
  vec2 east=vec2(neighbor(st+ex,prev.x),neighbor(st+ey,prev.x));
  vec2 west=vec2(neighbor(st-ex,prev.x),neighbor(st-ey,prev.x));
  vec2 pair=east+west;
  vec2 gradient=(east-west)/ (2.*stepSize);
  float lap=dot(pair-2.*prev.x,1./(stepSize*stepSize));
  float v=prev.y+dt*(${speed * speed}*lap-prev.x*(3.+70.*prev.x*prev.x));
  for(int i=0;i<count;i++){
    vec4 q=sources[i];
    vec2 d=p-q.xy;
    float r=dot(d,d)*q.z;
    if(r<7.) v+=q.w*(1.-r)*exp(-r);
  }
  float mouth=abs(p.x)<2.?max(0.,1.-min(p.y,extent.z-p.y)*.5):0.;
  v*=exp(-dt*(1.35+32.*mouth*mouth));
  float h=clamp(prev.x+v*dt,-.49,.93);
  // Semi-Lagrangian transport. Accelerate downhill, backtrace in metres
  // and relax the UV displacement as old bubbles drain out.
  vec2 drift=texture2D(transport,st).xy;
  vec4 upstream=texture2D(transport,st-dt*drift/extent.yz);
  vec2 velocity=upstream.xy*.966-dt*9.81*gradient;
  velocity/=max(1.,length(velocity)/2.6);
  vec2 back=st-dt*velocity/extent.yz;
  flow=vec4(velocity,(texture2D(transport,back).zw+dt*velocity)*.985);
  float compression=smoothstep(1.3,6.,-lap);
  float breaking=compression*smoothstep(.24,1.28,abs(v)+.64*length(gradient));
  // A narrow ribbon of entrained air marks the shoulder where a
  // steep front is still moving up. Backtracing stretches its wake.
  float ribbon=smoothstep(.14,.42,length(gradient))*smoothstep(.04,1.,v)
               *smoothstep(.02,.15,h)*.56;
  float foam=max(texture2D(state,back).z*.976,max(ribbon,breaking));
  // Converted vertical kinetic head. A film loses height under gravity
  // long after the crest has receded.
  float wet=max(max(0.,prev.w-dt*(.13+.72*prev.w)),max(0.,h+.045*pow(max(v,0.),2.)));
  gl_FragColor=vec4(h,v,foam,wet);
 }`,
})
const quad = new T.Mesh(new T.PlaneGeometry(2, 2), update)
quad.frustumCulled = false
const eye = new T.Camera()
const targets = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, count: 2, depthBuffer: false }),
)
let current, resolution
export const field = {
  heights: { value: null },
  currents: { value: null },
  extent: update.uniforms.extent,
  stepSize: update.uniforms.stepSize,
}
// The authored Wave Pool breaker also sets the bottom of the spray sheet.
export const breaker = `
 float wavePool(float t,float s){
    float amp=.5+.28*clamp((s-33.)/5.,0.,1.);
    float envelope=clamp((s-3.)/3.,0.,1.)*clamp((43.-s)/3.,0.,1.);
    return amp*envelope*pow(max(0.,cos((t+s/8.)*.78539816)),4.);
 }
`
export const sampleField = `
 uniform sampler2D heights;
 uniform vec3 extent;
 uniform vec2 stepSize;
 vec2 basinUV(vec3 p){return (vec2(p.x,-p.z)-vec2(extent.x,0.))/extent.yz;}
 vec2 slope(vec2 st){
   vec2 d=stepSize/extent.yz;
   return vec2(texture2D(heights,st-vec2(d.x,0.)).r-texture2D(heights,st+vec2(d.x,0.)).r,
               texture2D(heights,st+vec2(0.,d.y)).r-texture2D(heights,st-vec2(0.,d.y)).r)/(.00001+2.*stepSize);
 }
`
export function surface(renderer, sea, tier) {
  const u = update.uniforms
  if (current !== sea || resolution !== tier.grid) {
    const { left, right, length, round } = sea.d
    resolution = tier.grid
    current = sea
    const { nx, ns, dx, ds } = grid(sea.d, resolution)
    u.extent.value.set(left, right - left, length)
    u.stepSize.value.set(dx, ds)
    u.roundShaft.value = round
    renderer.setRenderTarget(null)
    for (const t of targets) t.setSize(nx, ns)
    const color = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha()
    renderer.setClearColor(0, 0)
    renderer.setRenderTarget(targets[0])
    renderer.clear()
    renderer.setClearColor(color, alpha)
  }
  for (const impulses of sea.frames) {
    u.state.value = targets[0].texture
    u.transport.value = targets[0].textures[1]
    u.count.value = impulses.length / 4
    u.sources.value.set(impulses)
    renderer.setRenderTarget(targets[1])
    renderer.render(quad, eye)
    targets.reverse()
  }
  sea.frames.length = 0
  field.heights.value = targets[0].texture
  field.currents.value = targets[0].textures[1]
  renderer.setRenderTarget(null)
}
