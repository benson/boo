import { surface, sampleField } from './surface.js'
import { Basin } from './waves.js'
import { installSpray } from './spray.js'
import * as T from 'three'
import { renderOcean, submerged, smoothSampling } from './ocean.js'
import { poolMaterial, puddles, uniforms } from './turnstiles.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { reflectPanel } from './panels.js'
import { clamp, gazeRate } from './game.js'

export const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' })
document.body.prepend(renderer.domElement)
export const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(74, 1, 0.035, 350)
scene.background = new T.Color(0x092839)
scene.fog = new T.FogExp2(0xf4ebd0, 0.027)
const sun = new T.DirectionalLight(0xfff1d1, 0.29)
sun.position.set(4, 9, -3)
const sky = new T.HemisphereLight(0xfff9ec, 0x8adad6, 0.48)
scene.add(sun, sky)
const time = { value: 0 }
const spray = installSpray(scene)
const titleSurface = new Basin(1, 32)
const hdr = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })
const environments = new Map()
const plantAir = new T.Color(0x99b6af)
const air = new T.Color(0xe2efea)
const refract = new T.WebGLRenderTarget(1, 1)
refract.depthTexture = new T.DepthTexture(1, 1)
const size = { value: new T.Vector2() }
const reflect = { value: true }
const water = new Reflector(new T.PlaneGeometry(18, 110, 150, 408), {
  multisample: 0,
  clipBias: 0.001,
})
water.rotation.x = -Math.PI / 2
const mirror = water.onBeforeRender
water.onBeforeRender = function (...args) {
  if (reflect.value) mirror.apply(this, args)
}
const mat = water.material
Object.assign(mat.uniforms, {
  size,
  reflectOn: reflect,
  viewTex: { value: refract.texture },
  depthTex: { value: refract.depthTexture },
})
mat.vertexShader =
  sampleField +
  `
uniform mat4 textureMatrix;
uniform float roomTime;
uniform int hallId;
varying vec4 proj;
varying vec3 wp;
void main(){
  proj=textureMatrix*vec4(position,1.);
  wp=(modelMatrix*vec4(position,1.)).xyz;
  if(hallId==10){
    float s=-wp.z;
    float amp=.5+.28*clamp((s-33.)/5.,0.,1.);
    float envelope=clamp((s-3.)/3.,0.,1.)*clamp((43.-s)/3.,0.,1.);
    wp.y+=amp*envelope*pow(max(0.,cos((roomTime+s/8.)*.78539816)),4.);
  }
  wp.y+=texture2D(heights,basinUV(wp)).r;
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
water.material = poolMaterial(mat)
scene.add(water)
const quad = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: {
      time,
      frame: { value: hdr.texture },
      submerged,
      waves: uniforms.waveA,
      toneMappingExposure: { value: 0.9 },
      size,
      white: { value: 0 },
      pressure: { value: 0 },
      fade: { value: 0 },
      sub: { value: 0 },
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform sampler2D frame,submerged,waves;
    uniform float time,fade,sub,white,pressure;
    uniform vec2 size;
    ${smoothSampling}
    void main(){
      vec2 p=gl_FragCoord.xy/size-.5;
      float d=dot(p,p);
      vec2 uv=.5+p*(.989+.023*d);
      vec3 col=texture2D(frame,uv).rgb;
      col.r=texture2D(frame,uv+p*d*.005).r;
      col.b=texture2D(frame,uv-p*d*.005).b;
      for(int i=0;i<8;i++){
        float a=float(i)*2.4;
        vec3 halo=texture2D(frame,uv+vec2(cos(a),sin(a))*(2.+float(i)*1.8)/size).rgb;
        col+=clamp(halo-1.05,0.,4.)*.024;
      }
      col=ACESFilmicToneMapping(col);
      col*=1.-d*.52;
      // A pair of rising capillary fringes in the outer glass. No overlay
      // at rest, no change to water lighting or to the exposure probe.
      if(pressure>0.){
        float fill=smoothstep(0.,1.,pressure);
        float pulse=.5+.5*sin(time*4.6);
        float h=.5+p.y;
        float edge=.5-abs(p.x);
        float waterline=fill+.009*sin(58.*edge+time*2.)+.004*pulse;
        float line=exp(-abs(h-waterline)*135.);
        float veil=(1.-smoothstep(waterline-.08,waterline+.04,h))*exp(-edge*38.);
        vec3 tint=mix(vec3(.33,.92,.91),vec3(1.,.37,.23),smoothstep(.58,.89,pressure));
        float intensity=veil*(.4+.28*pulse)+line*exp(-edge*19.);
        col=mix(col,tint,clamp(intensity*smoothstep(0.,.09,pressure),0.,.9));
      }
      // Cover the lens before it passes the underside of the deck. Keep
      // the same moving ocean behind the meniscus all the way down.
      if(sub>0.){
        vec2 drift=texture2D(waves,uv*.61-vec2(.04,.31)*time).rg-.5;
        float edge=sub*1.65-.32-uv.y+.1*sin(uv.x*8.+time*4.)+.27*drift.x;
        float depth=clamp(edge,0.,1.);
        vec3 below=smoothLod(submerged,uv+.1*drift,2.+2.*depth).rgb;
        float shaft=texture2D(waves,vec2(uv.x-.12*uv.y,.075*uv.y-time*.04)).g;
        vec3 water=vec3(.003,.062,.102)*(.15+uv.y)*(.32+shaft*1.55)+below*.62;
        water+=vec3(.16,.48,.54)*exp(-24.*abs(edge));
        col=mix(col,water,smoothstep(-.11,.05,edge));
      }
      col+=.002*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+time)*43758.54)-.5);
      gl_FragColor=vec4(mix(mix(col,vec3(.001,.008,.014),fade),vec3(1.),white),1.);
      #include <colorspace_fragment>
    }`,
  }),
)
quad.frustumCulled = false
let quality
export function resize(half, reflections, tier) {
  quality = tier
  const scale = half ? 0.5 : tier.scale
  const w = Math.max(1, Math.round(innerWidth * scale)),
    h = Math.max(1, Math.round(innerHeight * scale))
  if (hdr.samples !== tier.samples) {
    hdr.dispose()
    hdr.samples = tier.samples
  }
  uniforms.shadowSteps.value = tier.shadows
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h, false)
  size.value.set(w, h)
  uniforms.resolution.value.copy(size.value)
  for (const rt of [refract, hdr]) rt.setSize(w, h)
  const factor = reflections ? tier.reflection : 0
  water
    .getRenderTarget()
    .setSize(Math.max(1, Math.ceil(w * factor)), Math.max(1, Math.ceil(h * factor)))
  reflect.value = factor > 0
}

// Reduce the resolved scene to 25 bytes of visible creature coverage.
const probeTarget = new T.WebGLRenderTarget(5, 5, { depthBuffer: false })
const samples = new Uint8Array(100)
const probe = new T.Mesh(
  quad.geometry,
  new T.ShaderMaterial({
    uniforms: { frame: { value: hdr.texture } },
    vertexShader: quad.material.vertexShader,
    fragmentShader: `
 uniform sampler2D frame;
 void main(){
  vec2 uv=.5+(gl_FragCoord.xy-2.5)*.06;
  gl_FragColor=vec4(1.-texture2D(frame,uv).a,0.,0.,1.);
 }`,
  }),
)
probe.frustumCulled = false
function exposure(watching) {
  renderer.setRenderTarget(probeTarget)
  renderer.render(probe, camera)
  renderer.readRenderTargetPixels(probeTarget, 0, 0, 5, 5, samples)
  return gazeRate(samples, watching)
}

export function draw(p, room) {
  time.value = p.time + p.death
  quad.material.uniforms.pressure.value = p.death ? 0 : p.stare / 6
  const sea = p.sea ?? titleSurface
  surface(renderer, sea, quality)
  spray(sea, size.value.y)
  const sub = T.MathUtils.smoothstep(p.death, 0.055, 0.35)
  quad.material.uniforms.sub.value = sub
  quad.material.uniforms.fade.value = T.MathUtils.smoothstep(p.death, 0.35, 1.04)
  const deep = room === 4 && p.s > 41
  const descent = room === 4 ? T.MathUtils.smoothstep(p.s, 36, 48) : 0
  uniforms.roomTime.value = p.time
  uniforms.doorLight.value = T.MathUtils.smoothstep(p.door || 0, 0, 1.45)
  quad.material.uniforms.white.value = T.MathUtils.smoothstep(p.fade || 0, 0, 2)
  const dry = room === 13,
    deepEnd = room >= 9 && !dry
  const plant = room >= 5 && room <= 8
  sky.intensity = deepEnd ? 0.265 : plant ? 0.28 : dry ? 0.29 : 0.37
  sun.intensity = deepEnd ? 0.055 : plant ? 0.15 : dry ? 0.11 : 0.26
  scene.fog.color.copy(plant ? plantAir : air).lerp(scene.background, descent)
  scene.fog.density = room === 2 ? 0.014 : 0.021 + 0.042 * descent
  if (deepEnd) {
    scene.fog.color.setHex(0x567982)
    scene.fog.density = room === 12 ? 0.027 : 0.022
  }
  water.visible = false
  const length = uniforms.poolLength.value
  water.position.z = -length / 2
  water.scale.set((room === 8 ? 34 : 22) / 18, length / 110, 1)
  scene.environment = environments.get(room) ?? null
  scene.environmentIntensity = dry ? 0.72 : plant ? 0.98 : 1.1
  if (!scene.environment) {
    uniforms.wetEnabled.value = false
    const rt = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType })
    const probe = new T.CubeCamera(0.1, 130, rt)
    probe.position.copy(uniforms.probePosition.value)
    probe.update(renderer, scene)
    environments.set(room, rt.texture)
    scene.environment = rt.texture
  }
  const watching = renderOcean(renderer, camera, size.value, p, room, uniforms.clock, quality)
  puddles(
    renderer,
    scene,
    camera,
    size.value,
    !dry && quality.puddles && reflect.value && !deep && p.y < 3.5,
  )
  if (room >= 7 && !dry) reflectPanel(renderer, scene, camera, quality.mirrors && reflect.value)
  if (!dry && !deep && sub < 1) {
    renderer.setRenderTarget(refract)
    renderer.render(scene, camera)
    water.visible = true
  }
  // Keep the same animal visible through the plunge after an attack.
  const skyColor = scene.background
  if (dry || sub >= 1) scene.background = submerged.value
  renderer.setRenderTarget(hdr)
  camera.layers.enable(1) // Waterline peeker, main view only
  renderer.render(scene, camera)
  camera.layers.disable(1)
  scene.background = skyColor
  const rate =
    !dry && !p.title && !p.ride && !p.death && camera.matrixWorld.elements[9] > 0.18
      ? exposure(watching)
      : 0
  renderer.setRenderTarget(null)
  renderer.render(quad, camera)
  return rate
}
