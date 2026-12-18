import * as T from 'three'
import { field, sampleField } from './surface.js'
import { lighting, incident } from './lighting.js'

// A single-channel light buffer, sampled through the same bent ray as
// the animal. Room-space seeds never recycle at a frustum boundary.
const light = new T.WebGLRenderTarget(1, 1, { format: T.RedFormat, depthBuffer: false })
export const sediment = { value: light.texture }
const geometry = new T.BufferGeometry()
let seed = 817
const data = Float32Array.from({ length: 36000 * 3 }, () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
})
geometry.setAttribute('position', new T.BufferAttribute(data, 3))
const material = new T.ShaderMaterial({
  uniforms: {
    ...field,
    ...lighting,
    submerged: { value: null },
    seconds: { value: 0 },
    pixels: { value: 0 },
  },
  transparent: true,
  blending: T.AdditiveBlending,
  depthTest: false,
  depthWrite: false,
  vertexShader:
    sampleField +
    incident +
    `
    uniform sampler2D currents,submerged;
    uniform float seconds,pixels;
    varying float energy;
    varying vec4 footprint;
    vec3 jitter(float k){
      return fract(sin(k+vec3(0.,2.,4.))*2134.5)-.5;
    }
    void main(){
      float t=seconds;
      float depth=.52+54.*position.y*position.y;
      vec2 centre=vec2(bounds.x+.5*bounds.y,-.5*bounds.z);
      vec2 rest=centre+(position.xz-.5)*(bounds.yz+6.+1.25*depth);
      vec3 p=vec3(rest.x,-depth,rest.y);
      // Slow eddies, with a shorter independent random walk per flake.
      float phase=dot(position,vec3(73.,151.,91.));
      p.xz+=1.08*sin(rest.yx*.19+vec2(.071,-.088)*t+depth*.23);
      p+=vec3(.23,.14,.19)*sin(phase+p.zxy*.64+vec3(.42,.53,.34)*t);
      float frame=t*4.+phase;
      float k=phase+floor(frame);
      p+=.019*mix(jitter(k),jitter(k+1.),smoothstep(0.,1.,fract(frame)));
      // The solver advects material coordinates with the pressure wave
      // and splash impulses. Orbital motion dies away with depth.
      vec2 st=basinUV(p);
      vec4 flow=textureLod(currents,st,0.);
      vec4 wave=textureLod(heights,st,0.);
      float coupling=exp(-.37*depth);
      p.xz+=flow.zw*vec2(1.,-1.)*coupling;
      p.y+=coupling*(wave.x+.035*wave.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      vec2 uv=.5+.5*gl_Position.xy/max(.01,gl_Position.w);
      float path=length(cameraPosition-p);
      float end=600.-textureLod(submerged,uv,0.).a;
      float beam=incidentAt(p).r;
      float size=fract(phase*1.73);
      // Keep a consistent *angular* footprint as a mote crosses the
      // lens. Stretch the sprite off axis and filter subpixel points
      // over several samples, conserving their integrated brightness.
      float diameter=clamp((.012+.013*size)*pixels/path,1.85,5.);
      float filterWidth=max(3.6,diameter);
      vec3 dir=normalize(mat3(viewMatrix)*(p-cameraPosition));
      float axial=max(.35,-dir.z);
      gl_PointSize=filterWidth/(axial*axial)+1.;
      footprint=vec4(dir,gl_PointSize*axial/filterWidth);
      float area=diameter/filterWidth;
      energy=area*area*(.12+.88*beam/(beam+.62))*(.35+.65*size)*exp(-.038*path)
             *smoothstep(0.,.4,end-path);
    }`,
  fragmentShader: `
    varying float energy;
    varying vec4 footprint;
    void main(){
      vec3 offset=vec3((gl_PointCoord-.5)*vec2(1.,-1.),0.);
      float r=length(offset-footprint.xyz*dot(offset,footprint.xyz))*footprint.w;
      gl_FragColor=vec4(energy*(1.-smoothstep(.055,.5,r)),0.,0.,1.);
    }`,
})
const dust = new T.Points(geometry, material)
dust.frustumCulled = false
const clear = new T.Color()
export function renderSediment(renderer, camera, hit, time) {
  const u = material.uniforms
  u.seconds.value = time
  u.pixels.value = hit.height
  u.submerged.value = hit.texture
  const { y: w, z: l } = lighting.bounds.value
  geometry.setDrawRange(0, Math.min(data.length / 3, Math.round((w + 6) * (l + 6) * 11)))
  light.setSize(hit.width, hit.height)
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(0, 0)
  renderer.setRenderTarget(light)
  renderer.render(dust, camera)
  renderer.setClearColor(clear, alpha)
}
