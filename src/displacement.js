import * as T from 'three'
import { dt } from './waves.js'

// Bulk displacement is integrated by the open-ocean mode. This fine
// section handles film exchange on the exposed part of the same mesh.
// Unilateral contact with the shell and constrained decks. Store an
// upper bound on skin height on a coarse metric grid. The quadratic
// shoulder distributes the indentation into neighbouring soft tissue.
export const clearance = { value: null },
  planSize = { value: new T.Vector3() }
let planned
export function deckContact(sea) {
  if (!sea || sea === planned) return
  planned = sea
  const { left, right, length } = sea.d,
    width = right - left
  planSize.value.set(left, width, length)
  const nx = Math.ceil(width * 6),
    ns = Math.ceil(length * 6)
  const data = new Uint16Array(nx * ns).fill(T.DataUtils.toHalfFloat(4))
  const blocks = [
    ...(sea.access?.masonry ?? []),
    ...sea.edges.filter((b) => b.type !== 'rope' && b.type !== 'pad'),
  ]
  for (const b of blocks) {
    const { w, l } = b,
      x = b.x0 ?? b.x,
      s = b.s0 ?? b.s
    const angle = b.angle || 0,
      co = Math.cos(angle),
      si = Math.sin(angle)
    const reach = Math.hypot(w, l) / 2 + 4
    for (
      let j = Math.max(0, Math.floor(((s - reach) * ns) / length));
      j < Math.min(ns, ((s + reach) * ns) / length);
      j++
    )
      for (
        let i = Math.max(0, Math.floor(((x - reach - left) * nx) / width));
        i < Math.min(nx, ((x + reach - left) * nx) / width);
        i++
      ) {
        const X = ((i + 0.5) * width) / nx + left - x,
          Z = ((j + 0.5) * length) / ns - s
        const dx = Math.max(0, Math.abs(X * co + Z * si) - w * 0.5 - 0.23)
        const ds = Math.max(0, Math.abs(Z * co - X * si) - l * 0.5 - 0.23)
        const y =
          (b.top == null ? -0.57 : Math.min(b.top - 0.66, -0.13)) + 0.31 * (dx * dx + ds * ds)
        const index = j * nx + i
        if (y < T.DataUtils.fromHalfFloat(data[index])) data[index] = T.DataUtils.toHalfFloat(y)
      }
  }
  clearance.value?.dispose()
  const texture = new T.DataTexture(data, nx, ns, T.RedFormat, T.HalfFloatType)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  clearance.value = texture
}
const tops = [0, 1].map(
  () =>
    new T.WebGLRenderTarget(1, 1, {
      type: T.FloatType,
      format: T.RedFormat,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    }),
)
const sheets = [0, 1].map(
  () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false }),
)
export const film = { value: null }
const uniforms = {
  topNow: { value: null },
  topThen: { value: null },
  lastSheet: { value: null },
  water: { value: null },
  spacing: { value: new T.Vector2(1, 1) },
  elapsed: { value: 0 },
  init: { value: true },
}
const runoff = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
 uniform sampler2D topNow,topThen,lastSheet,water;
 uniform float elapsed;
 uniform vec2 spacing;
 uniform bool init;

 // Positive flux goes out. Upwind thickness on shared faces conserves
 // film, with a quarter-cell CFL bound for the four outflows.
 float transfer(ivec2 b,float y,float thickness,float dx,float level){
   b=clamp(b,ivec2(0),textureSize(topNow,0)-1);
   float h=texelFetch(topNow,b,0).r-300.;
   // Both faces use the same donor. Only an exposed donor can shed a sheet.
   if((h>y && h<texelFetch(water,b,0).r)||(y>=h && y<level))return 0.;
   float slope=(y-h)/dx;
   // Accelerate down the local gradient over a gravity head set by
   // the drop and available film. Include lid motion at the donor.
   float fall=abs(y-h)+.004*thickness;
   float velocity=sign(slope)*sqrt(2.*9.81*fall)*min(1.,abs(slope)*5.);
   float upstream=velocity>0.?thickness:texelFetch(lastSheet,b,0).g;
   return clamp(velocity*elapsed/dx,-.24,.24)*upstream;
 }
 void main(){
   ivec2 c=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=X.yx;
   float y=texelFetch(topNow,c,0).r-300.;
   float old=init?y:texelFetch(topThen,c,0).r-300.;
   float freeY=texelFetch(water,c,0).r;
   // A submerged donor below the transfer stencil is always saturated.
   // Keep height and velocity for the wave and exchange passes, even offscreen.
   if(y<=-.75 && y<freeY-.003){
     float v=(y-old)/elapsed;
     gl_FragColor=vec4(0.,min(6.,1.+clamp(v,0.,2.)*3.),y,v);
     return;
   }
   // RGBA16F texels are already half precision. Retain the film in
   // that format until it enters the full-precision transport math.
   mediump float thickness=init?0.:texelFetch(lastSheet,c,0).g;
   float q=0.;
   #ifndef BELOW_STENCIL
   if(!init && y>-.75){
     q=transfer(c+X,y,thickness,spacing.x,freeY)+transfer(c-X,y,thickness,spacing.x,freeY)
       +transfer(c+Y,y,thickness,spacing.y,freeY)+transfer(c-Y,y,thickness,spacing.y,freeY);
   }
   #endif
   // Units of 4 mm. Flooded cells supply film to the next exposed
   // surface. Return excess at the lower edge to the wave solver.
   float wet=y<freeY-.003?1.:0.;
   float carried=max(0.,thickness-q);
   float drain=wet*max(0.,-q)*.004/elapsed;
   float speed=(y-old)/elapsed;
   float lift=clamp(speed,0.,2.);
   float sheet=mix(carried*exp(-.31*elapsed),1.+lift*3.,wet);
   gl_FragColor=vec4(drain,min(6.,sheet),y,speed);
 }`,
  }),
)
runoff.frustumCulled = false
// The collision field still needs the resolved height and velocity even
// with the camera facing away. Compile out all four neighbour transfers
// while the entire deformed body is too deep to exchange film.
const contact = runoff.material
const submerged = new T.ShaderMaterial({
  uniforms,
  defines: { BELOW_STENCIL: 1 },
  depthTest: false,
  depthWrite: false,
  vertexShader: contact.vertexShader,
  fragmentShader: contact.fragmentShader,
})
const camera = new T.Camera()
let previous
export function prepareFilm(renderer, width, height) {
  for (const target of [...tops, ...sheets]) {
    target.setSize(width, height)
    renderer.initRenderTarget(target)
  }
  previous = null
}
export function sweep(renderer, sea, state, spacing) {
  if (!sea.captureTop || sea.isolated) {
    previous = null
    film.value = null
    return
  }
  const { width, height } = state
  const reset = previous !== sea || tops[0].width !== width || tops[0].height !== height
  if (reset) for (const target of [...tops, ...sheets]) target.setSize(width, height)
  previous = sea
  runoff.material = sea.captureTop(renderer, tops[1], sea.d) ? submerged : contact
  uniforms.init.value = reset
  uniforms.elapsed.value = dt * sea.frames.length
  uniforms.spacing.value = spacing
  uniforms.topNow.value = tops[1].texture
  uniforms.topThen.value = tops[0].texture
  uniforms.water.value = state.texture
  uniforms.lastSheet.value = sheets[0].texture
  renderer.setRenderTarget(sheets[1])
  renderer.render(runoff, camera)
  tops.reverse()
  sheets.reverse()
  film.value = sheets[0].texture
}

export function filmPasses() {
  return [contact, submerged].map((m) => new T.Mesh(runoff.geometry, m))
}
