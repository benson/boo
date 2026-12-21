import { experiment, omit } from './ablate.js'
import { aperture, restrictPlanar } from './planar.js'
import { watchPipelines, replay } from './pipelines.js'
import { reserveCells } from './cells.js'
import { collect, prelinkProbe, textures, upload, warmBatch } from './warm.js'
import { progress, nextFrame } from './startup.js'
import { filmPasses } from './displacement.js'
import { horizontal, swellPasses } from './swell.js'
import { tiers } from './quality.js'
import { reconstruction } from './reconstruct.js'
import { retireDepth, waterIndices, waterRows, clipBands, sourceRect } from './tiles.js'
import { boundaryStrip, boundaryBridge } from './boundary-bridge.js'
import { setBoundaryCopy } from './readback.js'
import { feedbackBridge } from './feedback-bridge.js'
import { channel, sealCopies, transfers, setFeedbackBridge } from './readback.js'
import { updateHall } from './hall-block.js'
import { initPerf, mark, finish } from './perf.js'
import { humidify, reflection } from './glazing.js'
import { limbPasses, showArm } from './arm.js'
import { showPeeker } from './peekers.js'
import { bubbles, entrain, beads, wetLens } from './entrainment.js'
import { prepareFluid, drawFluid, particlePasses } from './particle-view.js'
import { prepareMPM, computeDevice, mpmReady, boundaryPass } from './mpm.js'
import {
  setCluster,
  mask,
  shafts,
  fixed,
  interfaceLight,
  derivatives,
  microSlope,
  illuminate,
  lighting,
  incident,
} from './lighting.js'
import { waterPasses, surface, sampleField, field } from './surface.js'
import { advection, dust, advectSediment, sediment } from './sediment.js'
import { transport, columnLight } from './optics.js'
import { Basin } from './waves.js'
import { installSpray } from './spray.js'
import * as T from 'three'
import {
  hideDepth,
  oceanPasses,
  prepareOcean,
  drawBreach,
  renderOcean,
  mirrorOcean,
  reflectBelow,
  returnRay,
  returnView,
  submerged,
  smoothSampling,
} from './ocean.js'
import { deckCamera, deckReflection, poolMaterial, puddles, uniforms } from './turnstiles.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { panelPasses, reflectPanel } from './panels.js'
import { clamp, gazeRate } from './game.js'

export const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' })
watchPipelines(renderer, new URLSearchParams(location.search).has('perf') && !experiment)
initPerf(renderer)
let feedback
mpmReady.then(() => {
  const device = computeDevice()
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const metal = info && /Apple|Metal/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  if (metal || new URLSearchParams(location.search).has('asyncFeedback')) {
    feedback = feedbackBridge(device, transfers)
    if (device) {
      setBoundaryCopy(boundaryBridge(device, transfers))
      device.lost.then(() => setBoundaryCopy(null))
    }
  }
})
document.body.prepend(renderer.domElement)
export const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(74, 1, 0.035, 350)
scene.background = new T.Color(0x092839)
scene.fog = new T.FogExp2(0xf4ebd0, 0.027)

const time = { value: 0 }
const sprayPasses = []
const spray = installSpray(sprayPasses)
const titleSurface = new Basin(1, 32)
const hdr = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  samples: 4,
  resolveDepthBuffer: false,
})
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
water.getRenderTarget().stencilBuffer = true
const reflectedRenderer = Object.create(renderer)
reflectedRenderer.render = (world, eye) =>
  restrictPlanar(renderer, world, eye, uniforms.poolLength.value)
const planar = water.getRenderTarget().texture
planar.generateMipmaps = true
planar.minFilter = T.LinearMipmapLinearFilter
water.rotation.x = -Math.PI / 2
const mirror = water.onBeforeRender
// Run the obliquely clipped planar view before binding the opaque
// framebuffer. Nested rendering here forces a tile store and reload.
water.onBeforeRender = () => {}
water.renderOrder = 1
const deckMin = new T.Vector3(),
  deckMax = new T.Vector3(26, 0.547, 26)
const clip = new T.Matrix4(),
  paneBounds = new T.Box3(),
  frustum = new T.Frustum()
scene.onAfterRender = (r) => {
  // Puddle and planar reflectors have no subsequent depth consumers.
  const rt = r.getRenderTarget()
  if (rt === deckReflection || rt === water.getRenderTarget()) retireDepth(r)
}
function planarView(eye) {
  if (!reflect.value || omit('Planar')) return
  mark('Planar')
  water.updateMatrixWorld()
  water.camera.cellKey = eye.planarKey ??= {}
  mirror.call(water, reflectedRenderer, scene, eye)
}
const mat = water.material
Object.assign(mat.uniforms, {
  size,
  reflectOn: reflect,
  reconstruct: { value: false },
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
// Look straight up through the real opening without recursing into
// water reflections. One wide capture covers the whole escape cone.
const above = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })
const zenith = new T.PerspectiveCamera(155, 1, 0.025, 150)
zenith.rotation.x = Math.PI / 2
const airProject = new T.Matrix4()
// Constant spiral offsets. Keep the tap positions and order identical
// without per-fragment trigonometry or dynamic iteration on Metal.
const halo = Array.from({ length: 8 }, (_, i) => {
  const angle = Math.fround(i * Math.fround(2.4))
  const radius = Math.fround(2 + Math.fround(i * Math.fround(1.8)))
  const x = Math.fround(Math.cos(angle)) * radius,
    y = Math.fround(Math.sin(angle)) * radius
  return `col+=clamp(texture2D(frame,uv+vec2(${x.toFixed(9)},${y.toFixed(9)})/size).rgb-1.05,0.,4.)*.024;`
}).join('\n')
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
      hideDepth,
      shadowSteps: uniforms.shadowSteps,
      submerged,
      toneMappingExposure: { value: 0.46 },
      beads,
      wetLens,
      returnRay,
      returnView,
      skyView: { value: above.texture },
      airProject: { value: airProject },
      airBox: { value: null },
      probePosition: uniforms.probePosition,
      ceiling: uniforms.ceiling,
      breathStress: { value: 0 },
      immersion: { value: 2 },
      sediment,
      roomDepth: { value: refract.depthTexture },
      size,
      white: { value: 0 },
      fade: { value: 0 },
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform sampler2D frame,submerged,sediment,roomDepth;
    uniform float immersion,ceiling,breathStress;
    uniform vec3 probePosition;
    uniform bool wetLens;
    uniform sampler2D beads;
    uniform samplerCube airBox;
    uniform sampler2D skyView,returnRay;
    uniform mat4 airProject,returnView;
    uniform float time,fade,white;
    uniform mat4 cameraWorld,unproject;
    ${incident}
    ${sampleField}
    uniform vec2 size;
    ${smoothSampling}
    ${transport}
    uniform int shadowSteps;
    ${columnLight}
    void main(){
      vec2 p=gl_FragCoord.xy/size-.5;
      float d=dot(p,p);
      vec2 uv=.5+p*(.989+.023*d);
      vec4 bead=wetLens?texture2D(beads,uv):vec4(0.);
      uv+=bead.xy;
      vec3 col=texture2D(frame,uv).rgb;
      col.r=texture2D(frame,uv+p*d*.005).r;
      col.b=texture2D(frame,uv-p*d*.005).b;
      ${halo}
      #ifdef WET_VIEW
      // At the stroke trough the near plane can straddle the surface.
      // Keep the same world-space shafts, particles and first opaque hit
      // below the moving interface. Retain ladders through the dip.
      if(immersion<.22){
        vec3 local=normalize((unproject*vec4(uv*2.-1.,1.,1.)).xyz);
        vec3 dir=mat3(cameraWorld)*local;
        vec3 origin=cameraWorld[3].xyz;
        vec3 lens=origin+.13*dir;
        float level=elevation(basinUV(lens));
        float edge=level-lens.y;
        if(edge>-.018){
          vec4 hit=textureLod(submerged,uv,0.);
          float solid=.035/(1.-texture2D(roomDepth,uv).r*.9999)/max(.01,-local.z);
          float path=min(solid,600.-hit.a);
          vec3 radiance=solid<600.-hit.a?texture2D(frame,uv).rgb:hit.rgb;
          float reach=max(.0,edge)/max(.001,dir.y);
          if(dir.y>.001 && reach<22.){
            // Correct the plane intersection against the current field.
            for(int i=0;i<3;i++){
              vec3 q=lens+dir*reach;
              reach=max(0.,reach+(elevation(basinUV(q))-q.y)/dir.y*.78);
            }
            if(reach+.13<path){
              vec3 point=lens+dir*reach;
              vec2 n=slope(basinUV(point));
              vec3 normal=normalize(vec3(n.x,1.,n.y));
              float ci=clamp(dot(dir,normal),.001,1.);
              float k=1.-seaIOR*seaIOR*(1.-ci*ci);
              vec3 bounce=reflect(dir,normal);
              vec4 clip=returnView*vec4(point+6.*bounce,1.);
              vec2 st=.5+.5*clip.xy/max(.001,clip.w);
              vec4 echo=texture2D(returnRay,clamp(st,.001,.999));
              float distanceBack=max(.0,600.-echo.a-reach-.13);
              vec3 reflected=throughWater(echo.rgb,distanceBack)+scatter(point,bounce,distanceBack,point.y);
              radiance=reflected;
              if(k>0.){
                float ct=sqrt(k);
                vec3 refracted=refract(dir,-normal,seaIOR);
                float rs=(seaIOR*ci-ct)/(seaIOR*ci+ct);
                float rp=(ci-seaIOR*ct)/(ci+seaIOR*ct);
                vec3 end=mix(vec3(extent.x,0.,-extent.z),vec3(extent.x+extent.y,ceiling,0.),step(vec3(0.),refracted));
                vec3 span=(end-point)/(refracted+1.e-6);
                vec3 roof=point+refracted*max(.01,min(span.y,min(span.x,span.z)));
                vec4 pr=airProject*vec4(roof,1.);
                vec2 a=.5+.5*pr.xy/max(.001,pr.w);
                float inside=smoothstep(.0,.08,min(min(a.x,1.-a.x),min(a.y,1.-a.y)));
                vec3 air=mix(textureCube(airBox,roof-probePosition).rgb,texture2D(skyView,a).rgb,inside);
                radiance=mix(air,reflected,.5*(rs*rs+rp*rp));
              }
              path=reach+.13;
            }
          }
          vec3 sea=throughWater(radiance,path)+scatter(origin,dir,path,level);
          sea+=texture2D(sediment,uv).rgb;
          // Adapt to the darker medium as the head sinks. Compress
          // direct beams first so the escape cone retains detail.
          float adapt=smoothstep(.03,1.8,-immersion);
          sea*=mix(1.,7.,adapt)/(1.+adapt*max(sea.g,sea.b)*1.55);
          col=mix(col,sea,smoothstep(-.018,.018,edge));
        }
      }
      #endif
      col=col*(1.-bead.a)+vec3(.58,.89,.98)*bead.z;
      // Roll off broad pools of light, retaining detail in the toe.
      // Retain a linear toe for dark reflected tile and grout. Apply
      // the same display response to the room and its reflection.
      vec3 mapped=ACESFilmicToneMapping(col/(1.+.19*col));
      col=max(min(.20*col,vec3(.035)),mapped);
      col*=1.-d*.52;
      col*=1.-breathStress*smoothstep(.035,.33,d)*.86;
      col+=.002*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+time)*43758.54)-.5);
      gl_FragColor=vec4(mix(mix(col,vec3(.001,.008,.014),fade),vec3(1.),white),1.);
      #ifdef RECONSTRUCT
        gl_FragColor=sRGBTransferOETF(gl_FragColor);
      #else
        #include <colorspace_fragment>
      #endif
    }`,
  }),
)
quad.frustumCulled = false
const dryPost = quad.material
const submergedPost = new T.ShaderMaterial({
  defines: { WET_VIEW: 1 },
  uniforms: dryPost.uniforms,
  vertexShader: dryPost.vertexShader,
  fragmentShader: dryPost.fragmentShader,
})
const upscale = reconstruction(quad.geometry)
// Keep compositing and presentation active when measuring reconstruction.
// Skipping the backbuffer completely can cap Chrome at a background cadence.
const present =
  experiment &&
  new T.Mesh(
    quad.geometry,
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: upscale.pass.material.uniforms,
      vertexShader: upscale.pass.material.vertexShader,
      fragmentShader:
        'uniform sampler2D source;varying vec2 st;void main(){gl_FragColor=texture2D(source,st);}',
    }),
  )
if (present) present.frustumCulled = false
let quality
// Separate, resident programs for all four lens/output combinations.
// Changing Auto or surfacing never changes a material's defines.
const post = [dryPost, submergedPost]
for (const pass of [dryPost, submergedPost]) {
  post.push(
    new T.ShaderMaterial({
      defines: { ...pass.defines, RECONSTRUCT: 1 },
      uniforms: pass.uniforms,
      vertexShader: pass.vertexShader,
      fragmentShader: pass.fragmentShader,
    }),
  )
}
// Single-sample HDR can provide both the main room and the opaque
// refraction source. Keep the original normalized colour/depth formats
// on the sampling side. Neither texture is attached while being read.
const opaqueDepth = new T.DepthTexture(1, 1)
// The pre-#65 reference, compiled only for the explicit blit comparison.
const snapshot =
  experiment?.feature === 'blit' &&
  new T.Mesh(
    quad.geometry,
    new T.ShaderMaterial({
      depthFunc: T.AlwaysDepth,
      uniforms: { image: { value: hdr.texture }, z: { value: opaqueDepth } },
      vertexShader: quad.material.vertexShader,
      fragmentShader: `uniform sampler2D image,z;
  void main(){
    ivec2 i=ivec2(gl_FragCoord.xy);
    gl_FragColor=texelFetch(image,i,0);
    gl_FragDepth=texelFetch(z,i,0).r;
  }`,
    }),
  )
if (snapshot) snapshot.frustumCulled = false
// Both single-sample depth attachments use DEPTH_COMPONENT24. Blit
// directly to normalized colour and depth without a fragment-depth
// export or binding the two opaque textures for sampling.
function copyOpaque(rect) {
  if (snapshot && experiment.alternate) {
    refract.scissor.copy(rect)
    refract.scissorTest = rect.z < refract.width || rect.w < refract.height
    renderer.setRenderTarget(refract)
    renderer.render(snapshot, camera)
    return
  }
  renderer.setRenderTarget(refract)
  const gl = renderer.getContext()
  const { x, y, z: w, w: h } = rect
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, renderer.properties.get(hdr).__webglFramebuffer)
  gl.blitFramebuffer(
    x,
    y,
    x + w,
    y + h,
    x,
    y,
    x + w,
    y + h,
    gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
    gl.NEAREST,
  )
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, renderer.properties.get(refract).__webglFramebuffer)
}
const sourceRegion = new T.Vector4()

water.layers.enable(3)
const readyRooms = new Set()
let placeholder
export async function prepareView(room, sea) {
  const n = room.n
  updateHall(renderer, uniforms)
  camera.updateMatrixWorld()
  const animal = oceanPasses(n)
  const fluid = particlePasses(camera, water.material)
  const hall = [...collect(scene), ...limbPasses, ...panelPasses(quality.samples)]
  const views = [camera, (camera.planarKey ??= {}), deckCamera, zenith]
  for (const item of hall) item.warmIndices = reserveCells(item.geometry, views)
  for (const item of animal.list) item.warmIndices = reserveCells(item.geometry, animal.views)
  const grid = water.geometry
  hall.find((item) => item.material === water.material).warmIndices.push(grid.userData.compact)
  const maps = textures([...hall, ...animal.list, ...animal.warm.flatMap(([, items]) => items)])
  progress(0.2, 'Preparing textures')
  const images = upload(renderer, maps, (f) => progress(0.2 + 0.18 * f, 'Uploading textures'))
  await images
  progress(0.38, 'Preparing particle fluid')
  const particle = await mpmReady
  renderer.initRenderTarget(probeTarget)
  renderer.initRenderTarget(sight)
  if (sea) feedback?.prepare(sea)
  prepareMPM(sea, quality, renderer)
  if (n !== 13) {
    const grid = quality.grid * 3
    above.setSize(grid, grid)
    const under = returnRay.value.renderTarget
    under.setSize(Math.ceil(size.value.x * 0.5), Math.ceil(size.value.y * 0.5))
    const drops = beads.value.renderTarget
    drops.setSize(Math.floor(size.value.x * 0.66), Math.floor(size.value.y * 0.66))
    for (const target of [above, under, drops]) renderer.initRenderTarget(target)
  }
  if (readyRooms.has(n)) {
    if (particle && n !== 13) prepareFluid(renderer, sea, size.value)
    progress(0.96, 'Preparing first frame')
    return
  }
  const { quad: wave, continuation, resolve, gather, detailPass } = waterPasses
  const common = [
    ...animal.warm,
    ['16/3/0/none', [wave, continuation]],
    ['16/2/0/none', [resolve]],
    [
      '16',
      [
        aperture,
        gather,
        detailPass,
        ...filmPasses(),
        dust,
        bubbles,
        shafts,
        fixed,
        interfaceLight,
        derivatives,
      ],
    ],
    ['red16', [mask, ...animal.shadow]],
    ['red32', animal.top],
    ['32/1/0/none', [...swellPasses, advection]],
    ['rg32/1/0/none', [horizontal]],
    ['rg16/1/0/none', [microSlope]],
    ['16', animal.list],
    [
      '16/1/0/none',
      [gather, detailPass, ...filmPasses(), dust, shafts, fixed, interfaceLight, derivatives],
    ],
    ['red16/1/0/none', [mask]],
    ['16', sprayPasses],
    [
      '8',
      [
        visibility,
        probe,
        ...(snapshot ? [snapshot] : []),
        ...(experiment?.probe ? [experiment.probe.mesh] : []),
      ],
    ],
    [
      'display',
      [
        ...(feedback ? [feedback.strip, boundaryStrip] : []),
        quadWith(post[0]),
        quadWith(post[1]),
        upscale.pass,
        ...(present ? [present] : []),
      ],
    ],
    ['8/1/0/none', [visibility, probe]],
    ['8', [quadWith(post[2]), quadWith(post[3])]],
  ]
  if (particle)
    common.push(
      ['32/1/0/none', [boundaryPass]],
      ['16', [fluid.depth, fluid.composite]],
      ['16/1/0/none', [fluid.blur]],
      ['red16/1/0/none', [fluid.sum]],
    )
  await warmBatch(renderer, camera, common, 0.38, 0.62)
  const original = scene.environment
  if (!placeholder) {
    const cube = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType })
    placeholder = await prelinkProbe(renderer, cube.texture)
    cube.dispose()
  }
  // Three injects a texture background at draw time, outside scene traversal.
  // Include the same program in compile/poll before entering the Dry Room,
  // including a direct level-select jump without a previous ocean view.
  if (n === 13) {
    const shader = T.ShaderLib.background
    const material = new T.ShaderMaterial({
      name: 'BackgroundMaterial',
      uniforms: T.UniformsUtils.clone(shader.uniforms),
      vertexShader: shader.vertexShader,
      fragmentShader: shader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    })
    material.map = material.uniforms.t2D.value = submerged.value
    hall.push(new T.Mesh(new T.PlaneGeometry(2, 2).deleteAttribute('normal'), material))
  }
  // Snapshot the light lists before queueing. One asynchronous completion
  // barrier lets the driver overlap all four hall variants.
  const groups = []
  const roomPasses = hall.filter((o) => o.material !== water.material)
  for (const tier of [tiers.high, tiers.low]) {
    setCluster(scene, tier)
    const world = {
      children: scene.children.filter((o) => o.isLight),
      fog: scene.fog,
      environment: null,
    }
    const lit = { ...world, environment: placeholder.texture }
    groups.push(
      ['16', roomPasses, world],
      ['8', roomPasses, lit],
      ['16', hall, lit],
      ['16/1/0/stencil', [...roomPasses, aperture], lit],
    )
    if (tier.samples)
      groups.push(['16/1/4', hall, lit], ['16/1/4', animal.list], ['16/1/4', sprayPasses])
    if (particle && tier.samples) groups.push(['16/1/4', [fluid.composite]])
  }
  await warmBatch(renderer, camera, groups, 0.66, 0.94)
  setCluster(scene, quality)
  scene.environment = original
  progress(0.95, 'Warming pipeline states')
  if (particle && n !== 13) prepareFluid(renderer, sea, size.value)
  await replay(renderer)
  readyRooms.add(n)
  progress(0.96, 'Preparing first frame')
  await nextFrame()
}
function quadWith(m) {
  return new T.Mesh(quad.geometry, m)
}
export function resize(half, reflections, tier) {
  quality = tier
  if (water.geometry.userData.grid !== quality.grid) {
    water.geometry.dispose()
    water.geometry = new T.PlaneGeometry(18, 110, quality.grid, quality.grid * 2)
    const grid = water.geometry
    grid.userData.grid = quality.grid
    waterIndices(grid)
    grid.userData.compact = grid.index.clone().setUsage(T.DynamicDrawUsage)
  }
  const scale = half ? 0.5 : tier.scale
  const w = Math.max(1, Math.round(innerWidth * scale)),
    h = Math.max(1, Math.round(innerHeight * scale))
  if (hdr.samples !== tier.samples) {
    hdr.dispose()
    hdr.samples = tier.samples
    // Only the comparison shader samples HDR depth. The normal blit
    // accepts Three's DEPTH_COMPONENT24 renderbuffer, retired after spray.
    hdr.depthTexture = !tier.samples && snapshot ? opaqueDepth : null
  }
  uniforms.shadowSteps.value = tier.shadows
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(tier.upscale ? innerWidth : w, tier.upscale ? innerHeight : h, false)
  water.material.uniforms.reconstruct.value = !!tier.upscale
  if (tier.upscale) upscale.image.setSize(w, h)
  else upscale.image.dispose()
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
const gazeCopy = channel(true),
  siteCopy = channel(true)
let recent,
  owner,
  valid = 0
function exposure(watching, p) {
  if (owner !== p) {
    owner = p
    recent = 0
    valid++
  }
  renderer.setRenderTarget(probeTarget)
  renderer.render(probe, camera)
  gazeCopy(renderer, 5, 5, samples, valid, (data, token) => {
    if (token === valid) recent = gazeRate(data, watching)
  })
  return recent
}

// Test the actual room depth, after the moving trays have been drawn.
// A tiny readback only on a potential spawn keeps occluded sightings
// from consuming the entire room cooldown.
const sight = new T.WebGLRenderTarget(3, 3, { depthBuffer: false })
const sightBytes = new Uint8Array(36)
const visibility = new T.Mesh(
  quad.geometry,
  new T.ShaderMaterial({
    uniforms: {
      depth: { value: refract.depthTexture },
      site: { value: new T.Vector3() },
      spread: { value: new T.Vector2() },
    },
    vertexShader: quad.material.vertexShader,
    fragmentShader: `
 uniform sampler2D depth;
 uniform vec3 site;
 uniform vec2 spread;
 void main(){
   vec2 uv=.5+.5*site.xy+(gl_FragCoord.xy-1.5)*spread;
   float z=.035/(1.-texture2D(depth,uv).r*.9999);
   gl_FragColor=vec4(step(site.z-.055,z));
 }`,
  }),
)
visibility.frustumCulled = false
function clearSite(site) {
  const { point, hand, handPoint } = site
  const result = site.depthCheck
  if (result && result.hand === hand && visibilityFrame - result.frame <= 4) {
    if (!result.ready) return null
    site.depthCheck = null
    return result.clear
  }
  const u = visibility.material.uniforms
  const q = u.site.value.copy(hand ? handPoint : point)
  const z = -q.applyMatrix4(camera.matrixWorldInverse).z
  q.applyMatrix4(camera.projectionMatrix)
  q.z = z
  u.spread.value
    .set(camera.projectionMatrix.elements[0], camera.projectionMatrix.elements[5])
    .multiplyScalar(0.035 / z)
  renderer.setRenderTarget(sight)
  renderer.render(visibility, camera)
  const check = (site.depthCheck = { frame: visibilityFrame, hand })
  if (
    !siteCopy(renderer, 3, 3, sightBytes, check, (bytes, t) => {
      let seen = 0
      for (let i = 0; i < 36; i += 4) if (bytes[i]) seen++
      t.clear = seen >= 5
      t.ready = true
    })
  )
    site.depthCheck = null
  return null
}

let visibilityFrame = 0
export function draw(p, room, hall) {
  visibilityFrame++
  time.value = p.time + p.death
  const watching = prepareOcean(camera, p, room, uniforms.clock, quality)
  const sea = p.sea ?? titleSurface
  mark('Water setup')
  setFeedbackBridge(feedback)
  surface(renderer, sea, quality, p)
  const end = p.grab?.end ?? 10
  quad.material.uniforms.fade.value = T.MathUtils.smoothstep(p.death, end - 0.52, end)
  const immersion = p.swimming || p.escape || p.death ? camera.position.y - sea.sample(p.x, p.s) : 2
  quad.material.uniforms.immersion.value = immersion
  quad.material.uniforms.breathStress.value = T.MathUtils.smoothstep(1 - (p.air ?? 1), 0.74, 1)
  const deep = room === 4 && p.ride && p.s > 41
  const descent = room === 4 && p.ride ? T.MathUtils.smoothstep(p.s, 36, 48) : 0
  uniforms.roomTime.value = p.time
  uniforms.doorLight.value = T.MathUtils.smoothstep(p.door || 0, 0, 1.45)
  quad.material.uniforms.white.value = T.MathUtils.smoothstep(p.fade || 0, 0, 2)
  const dry = room === 13,
    deepEnd = room >= 9 && !dry
  const plant = room >= 5 && room <= 8
  mark('Light atlas')
  if (!omit('Light atlas')) illuminate(renderer, scene, camera, quality, time.value)
  scene.fog.color
    .copy(plant ? plantAir : air)
    .multiplyScalar(0.51)
    .lerp(scene.background, descent)
  scene.fog.density = room === 2 ? 0.014 : 0.021 + 0.042 * descent
  if (deepEnd) {
    scene.fog.color.setHex(0x567982)
    scene.fog.density = room === 12 ? 0.027 : 0.022
  }
  const { r, g, b } = scene.fog.color
  uniforms.airFog.value.set(r, g, b, scene.fog.density)
  showArm(scene, p.grab)
  updateHall(renderer, uniforms)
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
  uniforms.reflectedRoom.value = scene.environment
  water.material.uniforms.enclosure.value = scene.environment
  quad.material.uniforms.airBox.value = scene.environment
  mark('Condensation')
  humidify(hall, camera, p, room)
  const live = reflect.value && immersion > 0
  camera.updateMatrixWorld()
  frustum.setFromProjectionMatrix(
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  // A wired pane only needs its reflected water while the actual rectangle
  // intersects the camera frustum. Its bounding sphere spans most of a hall.
  const panels =
    room === 7 ||
    room === 8 ||
    (hall?.glass && frustum.intersectsBox(paneBounds.setFromObject(hall.glass)))
  // Side windows, mirrors and the slide use independent cameras. Preserve
  // the complete grid for them and for any interaction with the interface.
  const shared = dry || panels || room === 4 || immersion < 0.22
  const height = p.stare || p.tide || p.death || p.grab ? 8 : 1.8
  const visible =
    (shared || waterRows(frustum.planes, length, 11, height, water.geometry)) &&
    clipBands(
      frustum.planes,
      length,
      11,
      height,
      water.geometry,
      shared,
      height === 1.8 && !p.swimming ? camera : null,
      size.value.y,
    )
  if (!visible) advectSediment(renderer, camera, time.value, room)
  else
    renderOcean(
      renderer,
      camera,
      size.value,
      p,
      room,
      quality,
      panels
        ? () => {
            uniforms.wetEnabled.value = false
            const drawReflection = (eye, target) => {
              mark('Mirror')
              mirrorOcean(renderer, eye, time.value, room)
              const lens = water.material.uniforms.lens
              lens.value = eye.projectionMatrix
              renderer.setRenderTarget(refract)
              renderer.render(scene, eye)
              water.visible = true
              planarView(eye)
              mark('Mirror')
              renderer.setRenderTarget(target)
              renderer.render(scene, eye)
              drawBreach(renderer, eye)
              drawFluid(renderer, eye, target, sea, water.material)
              eye.layers.enable(1)
              spray(renderer, eye, target, sea)
              retireDepth(renderer)
              water.visible = false
              lens.value = camera.projectionMatrix
            }
            if (hall?.glass)
              reflection(hall.glass, camera, size.value, drawReflection, refract.texture)
            else reflectPanel(camera, size.value, live ? quality : { mirrors: 0 }, drawReflection)
          }
        : null,
    )
  // The wet shader samples the escape cone only for upward rays.
  // Include the lens distortion and keep both captures if drops can bend it.
  const axes = camera.matrixWorld.elements,
    proj = camera.projectionMatrix.elements
  const upRay = -axes[9] + 1.01 * (Math.abs(axes[1] / proj[0]) + Math.abs(axes[5] / proj[5]))
  mark('Bubbles')
  entrain(renderer, camera, p, immersion, size.value)
  if (immersion < 0.22 && !dry && (upRay > 0 || wetLens.value)) {
    const level = sea.sample(p.x, p.s)
    mark('Underwater')
    reflectBelow(renderer, camera, level, size.value)
    const px = quality.grid * 3
    above.setSize(px, px)
    zenith.position.set(p.x, level + 0.025, -p.s)
    zenith.updateMatrixWorld()
    airProject.multiplyMatrices(zenith.projectionMatrix, zenith.matrixWorldInverse)
    renderer.setRenderTarget(above)
    renderer.render(scene, zenith)
    retireDepth(renderer)
  }
  mark('Puddles')
  if (!omit('Puddles'))
    puddles(
      renderer,
      scene,
      camera,
      size.value,
      !dry &&
        quality.puddles &&
        reflect.value &&
        !deep &&
        p.y < 3.5 &&
        (shared ||
          frustum.intersectsBox(paneBounds.set(deckMin.set(-26, 0.453, -length - 26), deckMax))),
      room === 1 && !p.grab && !p.door && !p.stare && !p.death && !p.swimming ? p : null,
    )
  mark('Refraction')
  // High needs a distinct sample at the pixel centre. The fountains
  // have transparent jets interleaved with water in the main pass.
  const reuse = !hdr.samples && !dry && !deep && visible && room !== 3
  if (!dry && !deep && visible) {
    const { width: w, height: h } = refract
    // A detached particle sheet can leave the heightfield bounds.
    const rect =
      shared || sea.zones?.visible
        ? sourceRegion.set(0, 0, w, h)
        : sourceRect(sourceRegion, clip, length, height, camera.near, w, h)
    const old = lighting.indirectOnly.value
    if (!reuse) {
      refract.scissor.copy(rect)
      refract.scissorTest = rect.z < w || rect.w < h
      // Only in the separate transmission capture. Keep the bake, wet
      // response, volumetric light and caustics. The room, planar, wet
      // lens and shared Balanced draw always retain the analytic lamps.
      if (!shared) lighting.indirectOnly.value = true
    }
    renderer.setRenderTarget(reuse ? hdr : refract)
    if (!omit('Room + refraction')) {
      renderer.render(scene, camera)
      if (reuse) copyOpaque(rect)
    }
    lighting.indirectOnly.value = old
    refract.scissorTest = false
    water.visible = immersion > 0
  }
  mark('Peeker depth')
  if (hall?.figures && !p.title)
    showPeeker(
      hall,
      camera,
      p,
      dry || !visible || sourceRegion.z < refract.width || sourceRegion.w < refract.height
        ? (site) => {
            // A site can be outside the water crop. Refresh on a spawn attempt only.
            renderer.setRenderTarget(refract)
            renderer.render(scene, camera)
            return clearSite(site)
          }
        : clearSite,
    )
  // Keep the same animal visible through the plunge after an attack.
  const skyColor = scene.background
  if (dry) scene.background = submerged.value
  if (water.visible) planarView(camera)
  mark('Room + surface')
  renderer.setRenderTarget(hdr)
  camera.layers.enable(2)
  camera.layers.enable(1) // Peripheral figures, main view only
  if (reuse) {
    // Retain opaque colour and depth. Draw the three foreground layers once.
    camera.layers.disable(0)
    camera.layers.enable(3)
    scene.background = null
    renderer.autoClear = false
    if (!omit('Room + refraction')) renderer.render(scene, camera)
    renderer.autoClear = true
    camera.layers.disable(3)
    camera.layers.enable(0)
  } else if (!omit('Room + refraction')) renderer.render(scene, camera)
  mark('Breach')
  if (!dry && !deep && immersion > 0) drawBreach(renderer, camera)
  mark('Particle fluid')
  if (!dry && !deep && immersion > 0) drawFluid(renderer, camera, hdr, sea, water.material)
  mark('Spray')
  if (!dry && !deep) spray(renderer, camera, hdr, sea)
  retireDepth(renderer)
  camera.layers.disable(2)
  camera.layers.disable(1)
  scene.background = skyColor
  mark('Gaze')
  const testing =
    !omit('Feedback + gaze') &&
    visible &&
    !dry &&
    !p.title &&
    !p.ride &&
    !p.death &&
    !p.swimming &&
    !p.escape &&
    camera.matrixWorld.elements[9] > 0.18
  const rate = testing ? exposure(watching, p) : 0
  if (!testing && owner) {
    valid++
    owner = null
  }
  quad.material = post[(quality.upscale ? 2 : 0) + (immersion < 0.22 ? 1 : 0)]
  feedback?.flush(renderer, camera)
  setFeedbackBridge(null)
  mark('Post')
  renderer.setRenderTarget(quality.upscale ? upscale.image : null)
  if (!omit('Post')) renderer.render(quad, camera)
  else if (!quality.upscale) renderer.clear()
  if (quality.upscale) {
    mark('Upscale')
    renderer.setRenderTarget(null)
    renderer.render(omit('Upscale') ? present : upscale.pass, camera)
  }
  if (placeholder?.dispose && scene.environment) {
    // The real probe now owns the PMREM programs and filtered texture.
    placeholder.dispose()
    placeholder = { texture: scene.environment }
  }
  sealCopies()
  finish(field.heights.value, size.value)
  return rate
}
