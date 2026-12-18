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
 uniform sampler2D state;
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
  if(outside(p)){gl_FragColor=vec4(0.);return;}
  vec2 pixel=stepSize/extent.yz;
  vec4 prev=texture2D(state,st);
  vec2 ex=vec2(pixel.x,0.),ey=vec2(0.,pixel.y);
  vec2 pair=vec2(neighbor(st+ex,prev.x)+neighbor(st-ex,prev.x),
                 neighbor(st+ey,prev.x)+neighbor(st-ey,prev.x));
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
  float breaking=smoothstep(.45,3.3,-lap)*smoothstep(.2,1.1,abs(v));
  float foam=max(prev.z*.976,breaking);
  float wet=max(prev.w*.994,max(0.,h+.19*v));
  gl_FragColor=vec4(h,v,foam,wet);
 }`,
})
const quad = new T.Mesh(new T.PlaneGeometry(2, 2), update)
quad.frustumCulled = false
const eye = new T.Camera()
const targets = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }),
)
let current, resolution
export const field = {
  heights: { value: null },
  extent: update.uniforms.extent,
  stepSize: update.uniforms.stepSize,
}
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
    u.count.value = impulses.length / 4
    u.sources.value.set(impulses)
    renderer.setRenderTarget(targets[1])
    renderer.render(quad, eye)
    targets.reverse()
  }
  sea.frames.length = 0
  field.heights.value = targets[0].texture
  renderer.setRenderTarget(null)
}
