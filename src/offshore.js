import * as T from 'three'
import { lengths, resolution as n, spectrum } from './sea-state.js'

// Each horizontal strip is a separate periodic ocean. Both axes arrive
// bit-reversed, so each radix-2 stage can write in natural order.
const header = `
 const int N=${n};
 const vec3 span=vec3(${lengths.join(',')});
 const float tau=6.28318530718;
`
const evolve = `
 out vec4 result;
 uniform sampler2D seed;
 uniform float seconds;
 int bin(int a){
   int k=0;
   for(int b=1;b<N;b*=2) k=k*2+int((a&b)!=0);
   return k>=N/2?k-N:k;
 }
 void main(){
   ivec2 p=ivec2(gl_FragCoord.xy);
   vec2 k=vec2(bin(p.x),bin(p.y))*(tau/span[p.y/N]);
   float r=length(k);
   vec4 h=texelFetch(seed,p,0);
   float phase=seconds*sqrt(9.81*r);
   vec2 H=(h.xy+h.zw)*cos(phase)+(h.yx-h.wz)*vec2(1.,-1.)*sin(phase);
   // Pack height + i*Dx, Dz into two complex transforms. Horizontal
   // orbital motion sharpens positive crests and spreads the troughs.
   vec2 dir=1.55*k/max(.0001,r);
   result=vec4((1.-dir.x)*H, dir.y*vec2(-H.y,H.x));
 }`
const transform = `
 out vec4 result;
 uniform sampler2D inputMap;
 uniform int stride;
 uniform bool column;
 void main(){
   ivec2 p=ivec2(gl_FragCoord.xy);
   int i=column?p.y:p.x;
   int j=i%(2*stride);
   ivec2 offset=column?ivec2(0,stride):ivec2(stride,0);
   ivec2 left=j<stride?p:p-offset;
   vec4 a=texelFetch(inputMap,left,0), b=texelFetch(inputMap,left+offset,0);
   float phi=0.5*tau*float(j)/float(stride);
   result=a+cos(phi)*b+sin(phi)*vec4(-1.,1.,-1.,1.)*b.yxwz;
 }`
const displacement = `
 uniform sampler2D waves;
 vec3 sampleD(ivec2 p,int band){
   return texelFetch(waves,(p & ivec2(N-1))+ivec2(0,N*band),0).yxz;
 }`
const resolve =
  displacement +
  `
 uniform sampler2D old0,old1,old2;
 uniform float dt;
 layout(location=0) out vec4 longSea;
 layout(location=1) out vec4 windSea;
 layout(location=2) out vec4 ripples;
 vec4 moments(int band, sampler2D history){
   ivec2 p=ivec2(gl_FragCoord.xy), dx=ivec2(1,0), dz=ivec2(0,1);
   float scale=.5*float(N)/span[band];
   vec3 x=vec3(1.,0.,0.)+scale*(sampleD(p+dx,band)-sampleD(p-dx,band));
   vec3 z=vec3(0.,0.,1.)+scale*(sampleD(p+dz,band)-sampleD(p-dz,band));
   vec3 normal=cross(z,x);
   float jacobian=normal.y;
   vec2 slope=normal.xz/max(.25,jacobian);
   // Retain bubbles in material coordinates. A step back in the room
   // clock clears the previous visit. No foam from static surface noise.
   float compression=1.-smoothstep(.51,.77,jacobian);
   float old=dt<0.?0.:texelFetch(history,p,0).a;
   float source=band==2?0.:compression*4.;
   float rate=source+1.5;
   float foam=mix(old,source/rate,1.-exp(-rate*abs(dt)));
   return vec4(slope,dot(slope,slope),foam);
 }
 void main(){
   longSea=moments(0,old0);
   windSea=moments(1,old1);
   ripples=moments(2,old2);
 }`

function pass(fragmentShader, uniforms) {
  const quad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      glslVersion: T.GLSL3,
      depthWrite: false,
      depthTest: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: header + fragmentShader,
    }),
  )
  quad.frustumCulled = false
  return quad
}

export function offshore() {
  const camera = new T.Camera()
  const seed = new T.DataTexture(spectrum(), n, 3 * n, T.RGBAFormat, T.FloatType)
  seed.needsUpdate = true
  const work = () =>
    new T.WebGLRenderTarget(n, 3 * n, {
      type: T.HalfFloatType,
      depthBuffer: false,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    })
  const maps = () => {
    const target = new T.WebGLRenderTarget(n, n, {
      type: T.HalfFloatType,
      depthBuffer: false,
      count: 3,
    })
    for (const t of target.textures) {
      t.minFilter = T.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 4
    }
    return target
  }
  let src = work(),
    dst = work(),
    history = maps(),
    next = maps()
  let last = Infinity
  const seconds = { value: 0 },
    dt = { value: -1 / 60 }
  const inputMap = { value: null },
    stride = { value: 1 },
    column = { value: false }
  const modes = pass(evolve, { seed: { value: seed }, seconds })
  const fft = pass(transform, { inputMap, stride, column })
  const waves = { value: null }
  const old0 = { value: null },
    old1 = { value: null },
    old2 = { value: null }
  const finish = pass(resolve, { waves, dt, old0, old1, old2 })
  const fields = { waves, low: { value: null }, middle: { value: null }, high: { value: null } }
  return {
    fields,
    warm: [
      ['16', [modes, fft]],
      ['16/3', [finish]],
    ],
    update(renderer, time) {
      if (time === last) return
      dt.value = time < last ? -1 / 60 : time - last
      last = seconds.value = time
      renderer.setRenderTarget(src)
      renderer.render(modes, camera)
      for (let axis = 0; axis < 2; axis++) {
        column.value = axis === 1
        for (let m = 1; m < n; m *= 2) {
          inputMap.value = src.texture
          stride.value = m
          renderer.setRenderTarget(dst)
          renderer.render(fft, camera)
          const swap = dst
          dst = src
          src = swap
        }
      }
      waves.value = src.texture
      old0.value = history.textures[0]
      old1.value = history.textures[1]
      old2.value = history.textures[2]
      renderer.setRenderTarget(next)
      renderer.render(finish, camera)
      fields.low.value = next.textures[0]
      fields.middle.value = next.textures[1]
      fields.high.value = next.textures[2]
      const swap = history
      history = next
      next = swap
    },
  }
}
export const waveSizes = header
export const orbital = displacement
