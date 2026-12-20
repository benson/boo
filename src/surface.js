import { prepareFilm } from './displacement.js'
import { prepareSwell } from './swell.js'
import { startup } from './startup.js'
import { experiment, omit } from './ablate.js'
import { channel } from './readback.js'
const copySurface = channel(true)
import { mark } from './perf.js'
import { dispatch, receive } from './mpm.js'
import { shortWave, serviceTexture } from './air.js'
import { advanceSwell, longMode, L } from './swell.js'
import { sweep, film } from './displacement.js'
import * as T from 'three'
import { grid, fluidStep, speed, maxSources } from './waves.js'
import { side, sweepBather } from './bather.js'
import { section } from './boundaries.js'

// Linear shallow water, staggered grid. Each pixel owns its east and
// south face velocities. Reconstruct the other two with the same face
// equation, so the volume leaving one cell exactly enters its neighbour.
// A 60 Hz gameplay tick contains two symplectic 120 Hz fluid steps.
const vertexShader = 'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}'
function pass(uniforms, fragmentShader) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader,
      fragmentShader,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}
const u = {
  ...longMode,
  previousFlow: { value: null },
  prior: { value: null },
  elapsed: { value: 0 },
  state: { value: null },
  transport: { value: null },
  detail: { value: null },
  mask: { value: null },
  extent: { value: new T.Vector3() },
  stepSize: { value: new T.Vector2() },
  count: { value: 0 },
  sources: { value: new Float32Array(maxSources * 4) },
  first: { value: false },
  waveRoom: { value: false },
  fountains: { value: false },
  clock: { value: 0 },
  services: { value: null },
  activePlant: { value: false },
  shortState: { value: null },
  impacts: { value: new Float32Array(16) },
  impactCount: { value: 0 },
  exchange: { value: null },
  patchCount: { value: 0 },
  patchOrigin: { value: Array.from({ length: 4 }, () => new T.Vector2()) },
  linked: { value: false },
  moving: { value: false },
  sweptBed: film,
  batherTile: {
    value: new T.DataTexture(
      new Float32Array(side * side * 2),
      side,
      side,
      T.RGFormat,
      T.FloatType,
    ),
  },
  batherOrigin: { value: new T.Vector2() },
  diving: { value: false },
  collar: { value: new T.Vector4() },
  armActive: { value: false },
  armColumns: { value: new Float32Array(128) },
  volume: { value: Array.from({ length: 2 }, () => new T.Vector4()) },
}
const quad = pass(
  u,
  `
varying vec2 st;
uniform sampler2D state,transport,detail,mask;
uniform vec3 extent;
uniform vec2 stepSize;
uniform int count;
#ifdef CONTINUE_WAVE
const bool first=false;
#else
uniform bool first;
#endif
uniform bool waveRoom,moving,fountains;
uniform sampler2D sweptBed,exchange;
uniform int patchCount;
uniform vec2 patchOrigin[4];
vec4 packet(ivec2 c){
 if(patchCount==0)return vec4(texelFetch(exchange,clamp(c,ivec2(0),textureSize(exchange,0)-1),0).rgb,0.);
 vec4 q=vec4(0.);
 for(int j=0;j<patchCount;j++){
   ivec2 p=c-ivec2(patchOrigin[j]);
   if(all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,ivec2(192))))
     q+=texelFetch(exchange,p+ivec2(0,j*192),0);
 }
 return q;
}
uniform bool linked,activePlant;
uniform sampler2D services;
uniform float clock;
uniform bool armActive;
uniform vec4 collar;
uniform bool diving;
uniform sampler2D batherTile;
uniform vec2 batherOrigin;
uniform vec4 armColumns[32];
uniform vec4 sources[${maxSources}],volume[2];
layout(location=1) out vec4 flow;
layout(location=2) out vec4 aux;
const float dt=${fluidStep},g=9.81,D=${(speed * speed) / 9.81};
vec4 wall(ivec2 c){
 if(any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,textureSize(mask,0))))return vec4(1.,0.,0.,0.);
 vec4 m=texelFetch(mask,c,0);
 if(m.g==1.)return vec4(-m.r,0.,0.,(dot(round(m.ba*255.),vec2(256.,1.))-32768.)/8192.);
 return m.r==0.?vec4(0.):vec4(m.r,(round(255.*m.gba)-128.)/vec3(40.,40.,64.));
}
float face(float old,float diff,float spacing,vec2 a,vec2 b){
 float stopped=max(0.,max(a.x,b.x));
 float boundary=a.x>b.x?a.y:b.y;
 float free=old*exp(-.78*dt)-g*dt*diff/spacing;
 return mix(clamp(free,-3.6,3.6),boundary,stopped);
}
float displaced(vec4 shape,vec2 p){
 vec2 d=p-shape.xy;
 return shape.w*exp(-dot(d,d)*shape.z);
}
// Integrate the vertical momentum of the actual fountain outlets
// (halls.py). No random selection of a jet to carry the entire load.
// Use the gravity mode at k=1/r for the impact footprint. A collapsing
// cavity has a compensating rim, with zero net volume on the plane.
float jets(vec2 p,float level){
 float i=step(19.,p.y)+step(33.,p.y);
 vec2 d=p-vec2(sign(p.x)*4.35,i<2.?12.+14.*i:41.);
 if(abs(length(d)-1.74)>.72)return 0.;
 float feed=2.48+.75*mod(i+sign(p.x),3.);
 float speed=sqrt(1.+2.*g*max(0.,feed-level));
 float reach=(speed-1.)/(sqrt(1.+2.*g*feed)-1.);
 const float da=6.28318530718/48.,r=.19;
 float centre=round(atan(d.y,d.x)/da);
 float dv=0.;
 // Only nearby jets intersect the compact footprint of this cell.
 for(int k=-4;k<=4;k++){
   float j=mod(centre+float(k),48.);
   float a=j*da;
   vec2 offset=d-vec2(cos(a),sin(a))*(1.42+(.32+.054*cos(j*3.))*reach);
   float x=dot(offset,offset)/(r*r);
   float radius=.024+.013*(1.-step(.5,mod(j,3.)));
   dv-=dt*speed*radius*radius/(r*r*r)*(1.-x)*exp(-x);
 }
 return dv;
}
// Distributed wave machine. Each chamber displaces and recovers the
// same volume per cycle. Drive continuity by piston travel, independent
// of the bath elevation so reflected and incident waves can coexist.
float paddle(vec2 p,float t){
 float a=mod(t+p.y/8.+4.,8.)-4.;
 return (.5+.28*clamp((p.y-33.)/5.,0.,1.))*smoothstep(3.,6.,p.y)*smoothstep(0.,3.,43.-p.y)*exp(-1.35*a*a);
}
void main(){
 ivec2 c=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=X.yx;
 vec2 p=vec2(extent.x,0.)+st*extent.yz;
 vec4 m=wall(c),r=wall(c+X),l=wall(c-X),t=wall(c+Y),b=wall(c-Y);
 vec4 prev=texelFetch(state,c,0), last=texelFetch(detail,c,0);
 vec2 pixel=stepSize/extent.yz;
 vec2 dx=vec2(pixel.x,0.),dy=vec2(0.,pixel.y);
 vec4 h4=vec4(texture2D(state,st+dx).r,texture2D(state,st-dx).r,
              texture2D(state,st+dy).r,texture2D(state,st-dy).r);
 vec4 solid=abs(vec4(r.x,l.x,t.x,b.x));
 if(m.x>.999){
   // Extend the free surface one cell inside solids for mesh interpolation
   // and wall wetting. No flux crosses these ghost cells.
   vec4 weights=1.-solid;
   float h=dot(weights,h4)/max(.001,dot(weights,vec4(1.)));
   gl_FragColor=vec4(h,0.,0.,max(h,prev.w*exp(-dt*.97)-dt*.012));
   flow=vec4(0.);aux=vec4(0.);return;
 }
 vec4 old=texelFetch(transport,c,0);
 vec2 pos=vec2(face(old.x,h4.x-prev.x,stepSize.x,m.xy,r.xy),
               face(old.y,h4.z-prev.x,stepSize.y,m.xz,t.xz));
 vec2 neg=vec2(face(texture2D(transport,st-dx).x,prev.x-h4.y,stepSize.x,l.xy,m.xy),
               face(texture2D(transport,st-dy).y,prev.x-h4.w,stepSize.y,b.xz,m.xz));
 float intake=0.;
 if(activePlant){
   vec3 force=texture2D(services,st).rgb;
   intake=force.z;
   // Use exactly the same acceleration on either side of a shared
   // face. Impermeable faces receive no pump or air momentum.
   pos+=dt*force.xy*(1.-max(abs(m.xx),abs(vec2(r.x,t.x))));
   neg+=dt*vec2(texture2D(services,st-dx).x,texture2D(services,st-dy).y)*(1.-max(abs(m.xx),abs(vec2(l.x,b.x))));
 }
 // Optional local-domain coupling. Use one shared impulse per face
 // on both sides, including the reconstructed negative faces.
 vec3 delta=vec3(0.);
 if(linked){
   // A downward parcel impulse raises local pressure. Its gradient
   // spreads equal and opposite radial impulses on the face grid.
   vec4 q=packet(c),west=packet(c-ivec2(1,0)),north=packet(c-ivec2(0,1));
   delta=q.rgb;
   vec2 ahead=vec2(packet(c+ivec2(1,0)).a,packet(c+ivec2(0,1)).a);
   // Project vertical impulse onto the resolved gravity mode.
   // tanh(kD)/(kD) at the grid cutoff, k=pi/dx. The remainder
   // stays in the unresolved turbulent impact, not a second launch.
   vec2 projection=tanh(3.14159*D/stepSize)/(3.14159*D);
   pos+=(q.gb+(ahead-q.a)*projection)*(1.-step(.999,vec2(r.x,t.x)));
   neg+=(vec2(west.g,north.b)+(q.a-vec2(west.a,north.a))*projection)*(1.-step(.999,vec2(l.x,b.x)));
 }
 vec2 speed=.5*(pos+neg);
 // In the occupied fraction, the normal flux is prescribed by the
 // moving hull sweep below. Only the open depth transports free water.
 vec2 openP=1.+min(vec2(0.),.5*(min(m.x,0.)+min(vec2(0.),vec2(r.x,t.x))));
 vec2 openN=1.+min(vec2(0.),.5*(min(m.x,0.)+min(vec2(0.),vec2(l.x,b.x))));
 float lift=0.;
 if(diving){
   ivec2 k=c-ivec2(batherOrigin);
   if(all(greaterThan(k,ivec2(0)))&&all(lessThan(k,textureSize(batherTile,0)-1))){
     vec2 q=texelFetch(batherTile,k,0).rg;
     lift=q.r;
     vec2 ahead=vec2(texelFetch(batherTile,k+X,0).g,texelFetch(batherTile,k+Y,0).g);
     vec2 behind=vec2(texelFetch(batherTile,k-X,0).g,texelFetch(batherTile,k-Y,0).g);
     openP*=max(vec2(0.),1.-.5*(q.g+ahead)/D);
     openN*=max(vec2(0.),1.-.5*(q.g+behind)/D);
   }
 }
 float div=dot(openP*pos-openN*neg,1./stepSize);
 float impulse=last.x*exp(-dt*6.);
 if(fountains)impulse+=jets(p,prev.x);
 if(first)for(int i=0;i<count;i++){
   vec4 q=sources[i];
   vec2 d=p-q.xy;float a=dot(d,d)*q.z;
   if(a<8.)impulse+=q.w*(1.-a)*exp(-a);
 }
 float swept=lift+displaced(volume[0],p)-displaced(volume[1],p);
 if(armActive && distance(p,armColumns[0].xy)<12.){
    for(int i=0;i<16;i++)swept+=displaced(armColumns[i],p)-displaced(armColumns[i+16],p);
 }
 float bed=moving?texelFetch(sweptBed,c,0).r:0.;
 float v=-D*div+impulse+(m.x<=0.?m.w:m.x*m.w)+bed+intake;
 if(waveRoom){
   float t=clock-(first?dt:0.);
   v+=(paddle(p,t)-paddle(p,t-dt))/dt;
 }
 float mouth=(1.-smoothstep(1.6,2.,abs(p.x)))*max(0.,1.-min(p.y,extent.z-p.y)*.5);
 float loss=exp(-dt*(.23+32.*mouth*mouth));
 float h=clamp((prev.x+dt*v+.5*swept+delta.x)*loss,-.49,.93);
 v=(h-prev.x-delta.x)/dt;
 vec2 upstream=st-dt*speed/extent.yz;
 flow=vec4(pos*loss,(texture2D(transport,upstream).zw+dt*speed)*exp(-dt*.65));
 // Dynamic contact angle relaxation, limited by water's capillary
 // length sqrt(sigma/rho/g). No deformation in a still, level bath.
 float contact=max(max(solid.x,solid.y),max(solid.z,solid.w));
 float head=contact*max(0.,v+.25*length(speed));
 // Capillary rise follows the moving contact angle. Resolve the
 // wetted perimeter over one cell, just like a partially wet hull.
 if(collar.z>0.){
   float gap=abs(length(p-collar.xy)-collar.z);
   float fraction=1.-smoothstep(0.,max(stepSize.x,stepSize.y),gap);
   head+=fraction*max(0.,collar.w-v);
   contact=max(contact,fraction);
 }
 float climb=mix(last.y,.00271*min(1.,head*3.),1.-exp(-dt*22.));
 // Short gravity-capillary mode driven by vertical acceleration. Advect
 // material height, propagate it at the grid's resolvable wavelength.
 vec4 z=vec4(texture2D(detail,st+dx).z,texture2D(detail,st-dx).z,
             texture2D(detail,st+dy).z,texture2D(detail,st-dy).z);
 float lap=dot((z-last.z)*(1.-solid),1./(stepSize.xxyy*stepSize.xxyy));
 float k=1.57/min(stepSize.x,stepSize.y);
 float az=(last.w+dt*lap*(g/k+.000072*k)+.026*(v-prev.y))*exp(-dt*6.);
 float bump=clamp(texture2D(detail,upstream).z+dt*az,-.004,.004);
 aux=vec4(impulse,climb,bump,az);
 float compression=smoothstep(.55,4.,-div);
 float breaking=smoothstep(.65,2.25,abs(v))*(compression+.14*contact);
 float impact=smoothstep(1.4,6.,abs(impulse));
 float foam=texture2D(state,upstream).z*exp(-dt*(3.45+max(0.,-intake)/.015));
 foam+=dt*(1.-foam)*(4.*breaking+3.*impact);
 float wet=max(h+climb+bump,max(0.,prev.w*exp(-dt*.97)-dt*.012));
 gl_FragColor=vec4(h,v,foam,wet);
}`,
)

// The second half of a fixed step never reads the impulse list.
// Strip its dynamic loop and uniform array before linking on Metal.
const continuation = pass(u, quad.material.fragmentShader)
continuation.material.defines = { CONTINUE_WAVE: 1 }
const targets = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, count: 3, depthBuffer: false }),
)
const fine = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }),
)
const detailPass = pass(u, shortWave)
// Compose once, so lighting, water, spray, buoyancy and swimming
// consume one surface. Keep the modal states separate for integration.
const resolved = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, count: 2, depthBuffer: false }),
)
const resolve = pass(
  u,
  `
varying vec2 st;
uniform sampler2D state,transport,surge,discharge,shell,prior,previousFlow,sweptBed;
uniform float elapsed;
uniform vec2 inset;
uniform vec3 extent;
layout(location=1) out vec4 current;
void main(){
 vec2 p=mix(inset,1.-inset,st);
 vec4 local=texture2D(state,st),a=texture2D(surge,p),q=texture2D(discharge,p);
 vec2 block=texture2D(shell,p).rg;
 vec4 ph=texture2D(prior,st);
 float bed=texture2D(sweptBed,st).b;
 float gap=max(0.,min(block.x,a.r)-bed);
 float depth=${L}*tanh(gap/${L});
 vec2 flow=q.xy/max(.22,depth);
 float level=a.r+local.r;
 if(block.y<5.){
   level=min(level,block.x);
   // Below the mesh's vertical tolerance, resolve rinse water on the
   // tile itself. Pulling the ocean mesh up through a slab for a 3 mm
   // film would produce a discontinuous normal at the wetting front.
   if(a.y>.007){
     level=block.y+a.y;
     flow=q.zw/max(.025,a.y);
   }
 }
 // At a drying front the remaining water is the film on the hide.
 if(bed>-.6 && level-bed<.022)level=min(level,bed-.004);
 float v=(level-ph.x)/elapsed;
 // Wetting a deck switches the visible interface from below the slab
 // to above it. Only sheet growth is vertical water velocity.
 if(block.y<5.)v=(max(0.,level-block.y)-max(0.,ph.x-block.y))/elapsed;
 float foam=local.z;
 // A translating flood carries bubbles but only the front and
 // overturning shoulders entrain fresh air. Use cross-crest velocity.
 vec2 slope=vec2(dFdx(level),dFdy(level))*vec2(textureSize(state,0))/extent.yz;
 float launch=abs(dot(flow,slope));
 float breaking=smoothstep(.16,1.1,launch)*smoothstep(.18,1.,abs(v));
 vec2 total=texture2D(transport,st).xy+flow;
 float trail=texture2D(prior,st-total*elapsed/extent.yz).z;
 foam=max(foam,trail*exp(-elapsed*3.1)+(1.-trail)*breaking*elapsed*3.);
 float wet=max(level,ph.w*exp(-elapsed*.18)-elapsed*.004);
 if(block.y<5. && a.y>.0001){
   wet=max(wet,block.y-.04*(1.-smoothstep(.0001,.003,a.y)));
 }
 gl_FragColor=vec4(level,v,foam,wet);
 // Backtrace on the combined long and short flow. Limit deformation
 // memory to a few bubble lifetimes so sheets do not stretch indefinitely.
 vec2 back=st-total*elapsed/extent.yz;
 vec2 drift=texture2D(previousFlow,back).zw;
 current=vec4(texture2D(transport,st).xy+clamp(flow,vec2(-4.),vec2(4.)),
              (drift+elapsed*total)*exp(-elapsed*.65));
}`,
)
let output = targets[0]
const eye = new T.Camera()
export let surfaceRevision = 0
export const field = {
  film,
  ripples: { value: null },
  heights: { value: null },
  currents: { value: null },
  capillary: { value: null },
  extent: u.extent,
  stepSize: u.stepSize,
}
export const sampleField = `
 uniform sampler2D heights, capillary,ripples;
 uniform vec3 extent;
 uniform vec2 stepSize;
 vec2 basinUV(vec3 p){return (vec2(p.x,-p.z)-vec2(extent.x,0.))/extent.yz;}
 float longLevel(vec2 uv){
   vec2 cap=texture2D(capillary,uv).yz;
   return texture2D(heights,uv).r+cap.x+cap.y;
 }
 float shortLevel(vec2 uv){vec4 h=texture2D(ripples,uv);return h.r+h.a;}
 float elevation(vec2 uv){return longLevel(uv)+shortLevel(uv);}
 // The atlas uses both slope and curvature. Other consumers compile
 // out the unused centre tap, with the same four-neighbour stencil.
 vec2 longSlope(vec2 st,out float lap){
   vec2 d=stepSize/extent.yz;
   vec2 u=vec2(d.x,0.),v=vec2(0.,d.y);
   vec4 h=vec4(texture2D(heights,st+u).r,texture2D(heights,st-u).r,
               texture2D(heights,st+v).r,texture2D(heights,st-v).r);
   lap=h.x+h.y+h.z+h.w-4.*texture2D(heights,st).r;
   vec2 a=texture2D(capillary,st+u).yz,b=texture2D(capillary,st-u).yz;
   vec2 c=texture2D(capillary,st+v).yz,e=texture2D(capillary,st-v).yz;
   vec2 large=vec2((h.y+b.x+b.y)-(h.x+a.x+a.y),
                   (h.z+c.x+c.y)-(h.w+e.x+e.y))/(2.*stepSize);
   return large;
 }
 vec2 shortSlope(vec2 st){
   vec2 texel=1./vec2(textureSize(ripples,0));
   vec2 X=vec2(texel.x,0.),Y=vec2(0.,texel.y);
   return vec2(shortLevel(st-X)-shortLevel(st+X),
                 shortLevel(st+Y)-shortLevel(st-Y))/(2.*texel*extent.yz);
 }
 vec2 slope(vec2 st,out float lap){
   return longSlope(st,lap)+shortSlope(st);
 }
 vec2 slope(vec2 st){float lap;return slope(st,lap);}
`

// One small readback per rendered frame. Rigs and the swimmer consume
// filtered GPU samples, never a second water solve. Preserve peak impact
// speed and boundary direction separately from the hull averages.
const samples = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
const gather = pass(
  u,
  `
varying vec2 st;
uniform sampler2D state,mask,transport,sweptBed;
uniform bool moving;
uniform vec2 spacing;
void main(){
 vec2 point=vec2(st.x,fract(st.y*2.));
 if(st.y>.5){
   vec2 flow=texture2D(transport,point-.5/vec2(textureSize(state,0))).xy;
   gl_FragColor=vec4(flow,moving?texture2D(sweptBed,point).b:-300.,texture2D(state,point).w);return;
 }
 vec2 sum=vec2(0.);
 vec2 unit=1./vec2(textureSize(state,0));
 float peak=0.,angle=0.;
 for(int j=0;j<4;j++)for(int i=0;i<4;i++){
   vec2 uv=point+(vec2(i,j)-1.5)*spacing*.25;
   vec4 q=texture2D(state,uv);
   sum+=q.xy;
   if(q.y>max(.34,peak)){
     vec2 d=unit*1.75;
     vec2 normal=vec2(texture2D(mask,uv-vec2(d.x,0.)).r-texture2D(mask,uv+vec2(d.x,0.)).r,
                    texture2D(mask,uv-vec2(0.,d.y)).r-texture2D(mask,uv+vec2(0.,d.y)).r);
     normal+=step(uv,d)-step(1.-uv,d);
     // A rising tide by itself does not launch a sheet. Require
     // aeration, or incoming flux striking the wet face of a barrier.
     vec2 dir=normal/max(.001,length(normal));
     vec2 approach=texture2D(transport,uv+dir*d).xy;
     float into=-dot(approach,dir);
     if((length(normal)>.18 && into>.42 && q.y*into>.34)||q.z>.26){
       peak=q.y;angle=length(normal)>.18?atan(normal.y,normal.x):5.;
     }
   }
 }
 gl_FragColor=vec4(sum/16.,peak,angle);
}`,
)
u.spacing = { value: new T.Vector2() }
let current, resolution, raster, buffer, nativeHalf
function feedback(renderer, sea) {
  u.state.value = output.texture
  u.transport.value = output.textures[1]
  renderer.setRenderTarget(samples)
  renderer.render(gather, eye)
  if (nativeHalf === undefined) {
    // A floating attachment guarantees RGBA/FLOAT reads. Use the smaller
    // native pair only where ANGLE actually advertises it.
    const gl = renderer.getContext()
    nativeHalf =
      gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) === gl.HALF_FLOAT &&
      gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT) === gl.RGBA
  }
  if (!nativeHalf && buffer instanceof Uint16Array) buffer = new Float32Array(buffer.length)
  copySurface(renderer, sea.nx, sea.ns * 2, buffer, sea, applyFeedback)
}
const identity = (x) => x
function applyFeedback(data, sea) {
  if (sea !== current || data !== buffer) return
  const half = nativeHalf ? T.DataUtils.fromHalfFloat : identity
  for (let i = 0; i < sea.h.length; i++) {
    sea.h[i] = half(buffer[4 * i])
    sea.wet[i] = half(buffer[4 * (sea.h.length + i) + 3])
    sea.bed[i] = half(buffer[4 * (sea.h.length + i) + 2])
    sea.u[i] = half(buffer[4 * (sea.h.length + i)])
    sea.w[i] = half(buffer[4 * (sea.h.length + i) + 1])
    sea.v[i] = half(buffer[4 * i + 1])
    const peak = half(buffer[4 * i + 2])
    if (peak > 0.42) {
      const x = sea.d.left + ((i % sea.nx) + 0.5) * sea.dx,
        s = (Math.floor(i / sea.nx) + 0.5) * sea.ds,
        a = half(buffer[4 * i + 3])
      sea.splash(
        x,
        s,
        sea.h[i] + 0.014,
        Math.min(3.3, peak),
        a > 4 ? 0 : Math.cos(a),
        a > 4 ? 0 : Math.sin(a),
      )
    }
  }
}
// The mask is nearest-filtered RGBA8 without mips. Write rectangular
// subregions straight from the row-strided raster without packing a copy.
function updateMask(renderer, mask) {
  const handle = renderer.properties.get(mask).__webglTexture
  if (!handle) {
    mask.needsUpdate = true
    renderer.initTexture(mask)
    return
  }
  const gl = renderer.getContext()
  const width = mask.image.width
  renderer.state.bindTexture(gl.TEXTURE_2D, handle)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, width)
  try {
    for (const { left, right, top, bottom } of raster.patches) {
      if (right <= left) continue
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        left,
        top,
        right - left,
        bottom - top,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        raster.data,
        4 * (top * width + left),
      )
    }
  } finally {
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
    renderer.state.unbindTexture()
  }
}

export function surface(renderer, sea, tier, p) {
  if (current !== sea || resolution !== tier.grid) {
    const { left, right, length } = sea.d
    surfaceRevision++
    current = sea
    resolution = tier.grid
    const size = grid(sea.d, resolution)
    const { nx, ns, dx, ds } = size
    raster = section(sea, size)
    u.services.value?.dispose()
    u.services.value = sea.services ? serviceTexture(sea, speed ** 2 / 9.81) : null
    const cell = tier.grid > 400 ? 0.019 : tier.grid > 200 ? 0.026 : 0.038
    for (const rt of fine)
      rt.setSize(
        sea.services ? Math.ceil((right - left) / cell) : 1,
        sea.services ? Math.min(3000, Math.ceil(length / cell)) : 1,
      )
    u.mask.value?.dispose()
    u.mask.value = new T.DataTexture(raster.data, nx, ns)
    raster.prime()
    u.mask.value.needsUpdate = true
    renderer.initTexture(u.mask.value)
    u.extent.value.set(left, right - left, length)
    u.stepSize.value.set(dx, ds)
    u.spacing.value.set(1 / sea.nx, 1 / sea.ns)
    samples.setSize(sea.nx, sea.ns * 2)
    buffer = new Uint16Array(sea.h.length * 8)
    renderer.setRenderTarget(null)
    for (const rt of [...targets, ...resolved]) rt.setSize(nx, ns)
    const color = renderer.getClearColor(new T.Color()),
      alpha = renderer.getClearAlpha()
    if (startup.loading && sea.captureTop) {
      for (const rt of [...fine, ...targets, ...resolved, samples]) renderer.initRenderTarget(rt)
      prepareFilm(renderer, nx, ns)
      prepareSwell(renderer, sea, tier)
      if (u.services.value) renderer.initTexture(u.services.value)
    }
    renderer.setClearColor(0, 0)
    renderer.setRenderTarget(fine[0])
    renderer.clear()
    renderer.setRenderTarget(resolved[0])
    renderer.clear()
    renderer.setRenderTarget(targets[0])
    renderer.clear()
    output = targets[0]
    renderer.setClearColor(color, alpha)
  }
  if (sea.frames.length) {
    u.fountains.value = sea.n === 3 && !sea.isolated
    u.waveRoom.value = sea.n === 10 && sea.waveMachine !== false
    mark('Thin film')
    if (!omit('Thin film + swell')) sweep(renderer, sea, output, u.stepSize.value)
    mark('Swell')
    if (!omit('Thin film + swell')) advanceSwell(renderer, sea, tier)
    mark('Water + foam')
    // An ablation holds the last valid water textures. Still invalidate
    // dependent lighting on schedule or its entire cost leaks into this row.
    surfaceRevision++
    const block = experiment?.sample()
    if (block) {
      block.ticks += sea.frames.length
      block.maxTicks = Math.max(block.maxTicks, sea.frames.length)
    }
    if (!omit('Water + foam')) {
      u.moving.value = !!film.value
      u.activePlant.value = !!sea.services && !sea.isolated
      if (raster.update(sea.frames.length)) {
        if (block) block.uploads++
        updateMask(renderer, u.mask.value)
      }
      for (const frame of sea.frames) {
        mark('Water + foam')
        const dive = frame.dive
        u.diving.value = !!dive
        if (dive) {
          const { width: nx, height: ns } = output
          const { tile, i0, j0 } = sweepBather(dive, {
            nx,
            ns,
            dx: u.stepSize.value.x,
            ds: u.stepSize.value.y,
            left: sea.d.left,
          })
          u.batherOrigin.value.set(i0 - 2, j0 - 2)
          u.batherTile.value.image.data = tile
          u.batherTile.value.needsUpdate = true
          const {
            body: { x, s },
            vy,
            radius,
          } = dive
          u.collar.value.set(x, s, radius, vy)
        } else u.collar.value.setScalar(0)
        u.armActive.value = !!frame.arm
        if (frame.arm) u.armColumns.value = frame.arm
        u.clock.value = frame.time
        u.count.value = frame.inputs.length / 4
        if (block) block.impulses += u.count.value
        if (u.count.value) u.sources.value.set(frame.inputs)
        for (let i = 0; i < 2; i++) u.volume.value[i].fromArray(frame.volumes, i * 4)
        for (let sub = 0; sub < 2; sub++) {
          const first = sub === 0
          u.first.value = first
          u.state.value = targets[0].texture
          u.transport.value = targets[0].textures[1]
          u.detail.value = targets[0].textures[2]
          // A zone consumes the previous immutable height and staggered
          // velocities. Return an aligned, zero-padded texture of integrated
          // [volume/area, east du, south du] in metres and m/s for this step.
          // Consume each completed GPU transfer on exactly one fluid tick.
          u.patchCount.value = 0
          u.exchange.value =
            sea.exchange?.({
              height: u.state.value,
              faces: u.transport.value,
              mask: u.mask.value,
              bed: film.value,
              dt: fluidStep,
              time: frame.time - (first ? fluidStep : 0),
              domain: sea.d,
              spacing: u.stepSize.value,
              depth: speed ** 2 / 9.81,
            }) ?? receive(sea, u,renderer)
          u.linked.value = !!u.exchange.value
          renderer.setRenderTarget(targets[1])
          // Only the paddle clock and impulse loop distinguish a first step.
          renderer.render(first && (u.waveRoom.value || u.count.value) ? quad : continuation, eye)
          targets.reverse()
        }
        mark('Capillaries')
        if (u.activePlant.value) {
          u.shortState.value = fine[0].texture
          u.transport.value = targets[0].textures[1]
          u.impactCount.value = Math.min(4, frame.impacts.length)
          const entries = u.impacts.value
          for (let i = 0; i < u.impactCount.value; i++) {
            const { x, s, vy, r } = frame.impacts[i]
            entries[i * 4] = x
            entries[i * 4 + 1] = s
            entries[i * 4 + 2] = (vy * vy * 4 * Math.PI * r * r * r) / 3
          }
          renderer.setRenderTarget(fine[1])
          renderer.render(detailPass, eye)
          fine.reverse()
        }
      }
      mark('Water + foam')
      output = targets[0]
      if (longMode.active.value) {
        u.previousFlow.value = resolved[0].textures[1]
        u.prior.value = resolved[0].texture
        u.elapsed.value = sea.frames.length / 60
        u.state.value = output.texture
        u.transport.value = output.textures[1]
        renderer.setRenderTarget(resolved[1])
        renderer.render(resolve, eye)
        resolved.reverse()
        output = resolved[0]
      }
    }
    mark('Feedback')
    if (!omit('Feedback + gaze')) feedback(renderer, sea)
    mark('MPM transfer')
    dispatch(renderer, sea, p, tier, output, film.value, {
      nx: output.width,
      ns: output.height,
      dx: u.stepSize.value.x,
      ds: u.stepSize.value.y,
      left: sea.d.left,
      mask: raster.data,
      texture: u.mask.value,
    })
    sea.frames.length = 0
  }
  field.ripples.value = fine[0].texture
  field.heights.value = output.texture
  field.currents.value = output.textures[1]
  field.capillary.value = targets[0].textures[2]
  renderer.setRenderTarget(null)
}

export const waterPasses = { quad, continuation, resolve, gather, detailPass }
