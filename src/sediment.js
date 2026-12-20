import { transport } from './optics.js'
import * as T from 'three'
import { field, sampleField } from './surface.js'
import { lighting, incident } from './lighting.js'

// A spectral light buffer, sampled through the same bent ray as
// the animal. Room-space seeds never recycle at a frustum boundary.
const light = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
export const sediment = { value: light.texture }
const geometry = new T.BufferGeometry()
let seed = 817
const data = Float32Array.from({ length: 36000 * 3 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
})
geometry.setAttribute('position', new T.BufferAttribute(data, 3))
// Integrate world positions in a fixed atlas. Recycle only at depth.
const drift = [0, 1].map(
  () =>
    new T.WebGLRenderTarget(200, 180, {
      type: T.FloatType,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
      depthBuffer: false,
    }),
)
const seconds = { value: 0 }
const advection = new T.Points(
  geometry,
  new T.ShaderMaterial({
    uniforms: { ...field, ...lighting, seconds, elapsed: { value: 0 }, last: { value: null } },
    depthTest: false,
    depthWrite: false,
    vertexShader:
      sampleField +
      `
 uniform vec3 bounds;
 uniform sampler2D currents,last;
 uniform float seconds,elapsed;
 varying vec3 nextPoint;
 void main(){
  ivec2 c=ivec2(gl_VertexID%200,gl_VertexID/200);
  vec2 origin=vec2(bounds.x+.5*bounds.y,-.5*bounds.z)+(position.xz-.5)*(bounds.yz+4.);
  float rate=.003+.014*fract(position.x*711.);
  float depth=.14+mod(12.*position.y+rate*seconds,12.);
  vec3 old=texelFetch(last,c,0).xyz;
  vec2 p=elapsed<=0.||-old.y>depth?origin:old.xz;
  vec2 st=basinUV(vec3(p.x,0.,p.y));
  if(all(greaterThan(st,vec2(0.)))&&all(lessThan(st,vec2(1.))))
    p+=elapsed*textureLod(currents,st,0.).xy*vec2(1.,-1.)*exp(-.37*depth);
  // Integrate unresolved horizontal dispersion in parcel space. Use
  // two independent increments with variance 2 D dt per axis. Motion
  // stops with the sim, and eddy diffusivity increases with current.
  vec2 flow=textureLod(currents,st,0.).xy;
  float diffusivity=.000006+.00022*length(flow)*exp(-.37*depth);
  uvec2 h=uvec2(gl_VertexID,uint(round(seconds*60.)));
  h=h*1664525u+1013904223u;
  h.x+=h.y*747796405u;
  h.y+=h.x*2891336453u;
  h=(h^(h>>16u))*2246822519u;
  h=(h^(h>>13u))*3266489917u;
  p+=sqrt(24.*diffusivity*elapsed)*(vec2(h)/4294967295.-.5);
  nextPoint=vec3(p.x,-depth,p.y);
  gl_Position=vec4((vec2(c)+.5)/vec2(200.,180.)*2.-1.,0.,1.);
  gl_PointSize=1.;
 }`,
    fragmentShader: 'varying vec3 nextPoint; void main(){gl_FragColor=vec4(nextPoint,1.);}',
  }),
)
advection.frustumCulled = false
const material = new T.ShaderMaterial({
  uniforms: {
    ...field,
    ...lighting,
    submerged: { value: null },
    parcels: { value: null },
    pixels: { value: 0 },
  },
  transparent: true,
  blending: T.AdditiveBlending,
  depthTest: false,
  depthWrite: false,
  vertexShader:
    sampleField +
    incident +
    transport +
    `
    uniform sampler2D parcels,submerged;
    uniform float pixels;
    varying vec3 energy;
    varying vec4 footprint;
    void main(){
      vec3 p=texelFetch(parcels,ivec2(gl_VertexID%200,gl_VertexID/200),0).xyz;
      float depth=-p.y;
      float phase=dot(position,vec3(73.,151.,91.));
      // Vertical excursions follow the local surface and decay with depth.
      vec2 st=basinUV(p);

      vec4 wave=textureLod(heights,st,0.);
      float coupling=exp(-.37*depth);

      p.y+=coupling*(wave.x+.035*wave.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      vec2 uv=.5+.5*gl_Position.xy/max(.01,gl_Position.w);
      float path=length(cameraPosition-p);
      float end=600.-textureLod(submerged,uv,0.).a;
      vec4 flux=incidentAt(p);
      float beam=flux.a;
      float wet=path*clamp((wave.x-p.y)/max(.01,cameraPosition.y-p.y),0.,1.);
      float size=fract(phase*1.73);
      // Keep a consistent *angular* footprint as a mote crosses the
      // lens. Stretch the sprite off axis and filter subpixel points
      // over several samples, conserving their integrated brightness.
      float diameter=clamp((.004+.009*size)*pixels/path,1.25,5.5);
      float filterWidth=max(3.6,diameter);
      vec3 dir=normalize(mat3(viewMatrix)*(p-cameraPosition));
      float axial=max(.35,-dir.z);
      gl_PointSize=filterWidth/(axial*axial)+1.;
      footprint=vec4(dir,gl_PointSize*axial/filterWidth);
      float area=diameter/filterWidth;
      energy=area*area*(.2+size*size)*beam/(beam+.31)
        *transmission(wet+max(0.,wave.x-p.y)/toEmitter(flux).y)
        *smoothstep(.1,.54,depth)*smoothstep(0.,.4,end-path);
    }`,
  fragmentShader: `
    varying vec3 energy;
    varying vec4 footprint;
    void main(){
      vec3 offset=vec3((gl_PointCoord-.5)*vec2(1.,-1.),0.);
      float r=length(offset-footprint.xyz*dot(offset,footprint.xyz))*footprint.w;
      gl_FragColor=vec4(energy*(1.-smoothstep(.055,.5,r)),1.);
    }`,
})
const dust = new T.Points(geometry, material)
dust.frustumCulled = false
const clear = new T.Color()
let basin
export function advectSediment(renderer, camera, time, room) {
  const u = material.uniforms
  const { y: w, z: l } = lighting.bounds.value
  geometry.setDrawRange(0, Math.min(data.length / 3, Math.round((w + 6) * (l + 6) * 5)))
  if (room !== basin || seconds.value !== time || !u.parcels.value) {
    const a = advection.material.uniforms
    a.elapsed.value = room === basin ? Math.max(0, Math.min(0.08, time - seconds.value)) : 0
    basin = room
    seconds.value = time
    a.last.value = drift[0].texture
    renderer.setRenderTarget(drift[1])
    renderer.render(advection, camera)
    drift.reverse()
    u.parcels.value = drift[0].texture
  }
}

export function renderSediment(renderer, camera, hit, time, room) {
  advectSediment(renderer, camera, time, room)
  const u = material.uniforms
  u.pixels.value = hit.height
  u.submerged.value = hit.texture
  light.setSize(hit.width, hit.height)
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(0, 0)
  renderer.setRenderTarget(light)
  renderer.render(dust, camera)
  renderer.setClearColor(clear, alpha)
}

export { advection, dust }
