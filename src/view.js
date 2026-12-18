import { drawFluid } from './particle-view.js'
import { illuminate, lighting, incident } from './lighting.js'
import { surface, sampleField, field } from './surface.js'
import { sediment } from './sediment.js'
import { transport } from './hide.js'
import { Basin } from './waves.js'
import { installSpray } from './spray.js'
import * as T from 'three'
import { prepareOcean, drawBreach, renderOcean, submerged, smoothSampling } from './ocean.js'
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

const time = { value: 0 }
const spray = installSpray()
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
const planar = water.getRenderTarget().texture
planar.generateMipmaps = true
planar.minFilter = T.LinearMipmapLinearFilter
water.rotation.x = -Math.PI / 2
const mirror = water.onBeforeRender
water.onBeforeRender = function (...args) {
  if (reflect.value) mirror.apply(this, args)
}
const mat = water.material
Object.assign(mat.uniforms, {
  size,
  reflectOn: reflect,
  enclosure: { value: null },
  lens: { value: camera.projectionMatrix },
  viewTex: { value: refract.texture },
  depthTex: { value: refract.depthTexture },
})
mat.vertexShader =
  sampleField +
  `
uniform float roomTime;
uniform int hallId;
varying vec3 wp;
void main(){
  wp=(modelMatrix*vec4(position,1.)).xyz;
  wp.y+=elevation(basinUV(wp));
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
water.material = poolMaterial(mat)
scene.add(water)
const quad = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: {
      time,
      ...lighting,
      ...field,
      cameraWorld: { value: camera.matrixWorld },
      unproject: { value: camera.projectionMatrixInverse },
      frame: { value: hdr.texture },
      submerged,
      toneMappingExposure: { value: 0.46 },
      immersion: { value: 2 },
      sediment,
      roomDepth: { value: refract.depthTexture },
      size,
      white: { value: 0 },
      fade: { value: 0 },
      sub: { value: 0 },
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform sampler2D frame,submerged,sediment,roomDepth;
    uniform float immersion;
    uniform float time,fade,sub,white;
    uniform mat4 cameraWorld,unproject;
    ${incident}
    ${sampleField}
    uniform vec2 size;
    ${smoothSampling}
    ${transport}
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
      // At the stroke trough the near plane can straddle the surface.
      // Keep the same world-space shafts, particles and first opaque hit
      // below the moving interface. Retain ladders through the dip.
      if(immersion<.08){
        vec3 local=normalize((unproject*vec4(uv*2.-1.,1.,1.)).xyz);
        vec3 dir=mat3(cameraWorld)*local;
        vec3 lens=cameraWorld[3].xyz+.074*dir;
        float edge=elevation(basinUV(lens))-lens.y;
        if(edge>-.012){
          vec4 hit=textureLod(submerged,uv,0.);
          float solid=.035/(1.-texture2D(roomDepth,uv).r*.9999)/max(.01,-local.z);
          float path=min(solid,600.-hit.a);
          float sky=smoothstep(.01,.26,dir.y);
          path=min(path,max(0.,-immersion)/max(.0001,dir.y)+.01);
          if(dir.y<=0.)path=min(solid,600.-hit.a);
          vec3 radiance=solid<600.-hit.a?col:hit.rgb;
          vec3 sea=throughWater(radiance,path);
          float lengthWet=min(path,52.);
          float beams=0.;
          for(int i=0;i<16;i++){
            float d=(float(i)+.5)*lengthWet/16.;
            float light=incidentAt(cameraWorld[3].xyz+dir*d).a;
            beams+=exp(-.026*d)*light/(.41+light)*lengthWet/16.;
          }
          sea+=vec3(.001,.006,.008)*beams+vec3(.35,.73,.81)*texture2D(sediment,uv).r;
          sea=mix(sea,col*.59+vec3(.006,.063,.074),sky);
          col=mix(col,sea,smoothstep(-.012,.012,edge));
        }
      }
      // Roll off broad pools of light, retaining detail in the toe.
      // Retain a linear toe for dark reflected tile and grout. Apply
      // the same display response to the room and its reflection.
      vec3 mapped=ACESFilmicToneMapping(col/(1.+.19*col));
      col=max(min(.20*col,vec3(.035)),mapped);
      col*=1.-d*.52;
      // Cover the lens before it passes the underside of the deck. Keep
      // the same moving ocean behind the meniscus all the way down.
      if(sub>0.){
        vec3 ray=normalize(mat3(cameraWorld)*(unproject*vec4(2.*uv-1.,1.,1.)).xyz);
        vec3 atLens=cameraWorld[3].xyz+.15*ray;
        vec2 drift=slope(basinUV(atLens));
        float depth=sub;
        vec4 hit=smoothLod(submerged,uv+.1*drift,2.+2.*depth);
        vec3 below=throughWater(hit.rgb,600.-hit.a);
        vec3 dir=normalize(mat3(cameraWorld)*(unproject*vec4(2.*uv-1.,1.,1.)).xyz);
        float shaft=0.;
        for(int i=0;i<16;i++){
          vec3 at=cameraWorld[3].xyz+dir*(float(i)+.5)*1.35;
          shaft+=incidentAt(at).a*.073;
        }
        vec3 water=vec3(.003,.062,.102)*(.28+shaft)+below*.62;
        col=mix(col,water,sub);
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
  const watching = prepareOcean(camera, p, room, uniforms.clock, quality)
  const sea = p.sea ?? titleSurface
  surface(renderer, sea, quality, p)
  if (water.geometry.userData.grid !== quality.grid) {
    water.geometry.dispose()
    water.geometry = new T.PlaneGeometry(18, 110, quality.grid, quality.grid * 2)
    water.geometry.userData.grid = quality.grid
  }
  const sub = T.MathUtils.smoothstep(p.death, 0.055, 0.35)
  quad.material.uniforms.sub.value = sub
  quad.material.uniforms.fade.value = T.MathUtils.smoothstep(p.death, 0.35, 1.04)
  const immersion = p.swimming || p.escape ? camera.position.y - sea.sample(p.x, p.s) : 2
  quad.material.uniforms.immersion.value = immersion
  const deep = room === 4 && p.ride && p.s > 41
  const descent = room === 4 && p.ride ? T.MathUtils.smoothstep(p.s, 36, 48) : 0
  uniforms.roomTime.value = p.time
  uniforms.doorLight.value = T.MathUtils.smoothstep(p.door || 0, 0, 1.45)
  quad.material.uniforms.white.value = T.MathUtils.smoothstep(p.fade || 0, 0, 2)
  const dry = room === 13,
    deepEnd = room >= 9 && !dry
  const plant = room >= 5 && room <= 8
  illuminate(renderer, scene, camera, quality, time.value)
  scene.fog.color
    .copy(plant ? plantAir : air)
    .multiplyScalar(0.51)
    .lerp(scene.background, descent)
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
  water.material.uniforms.enclosure.value = scene.environment
  renderOcean(renderer, camera, size.value, p, room, quality)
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
    water.visible = immersion > 0
  }
  // Keep the same animal visible through the plunge after an attack.
  const skyColor = scene.background
  if (dry || sub >= 1) scene.background = submerged.value
  renderer.setRenderTarget(hdr)
  camera.layers.enable(1) // Waterline peeker, main view only
  renderer.render(scene, camera)
  if (!dry && !deep && !sub && immersion > 0) drawBreach(renderer, camera)
  if (!dry && !deep && !sub && immersion > 0) drawFluid(renderer, camera, hdr, sea, water.material)
  if (!dry && !deep && sub < 1) spray(renderer, camera, hdr, sea)
  camera.layers.disable(1)
  scene.background = skyColor
  const rate =
    !dry &&
    !p.title &&
    !p.ride &&
    !p.death &&
    !p.swimming &&
    !p.escape &&
    camera.matrixWorld.elements[9] > 0.18
      ? exposure(watching)
      : 0
  renderer.setRenderTarget(null)
  renderer.render(quad, camera)
  return rate
}
