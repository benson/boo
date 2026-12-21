import { brow, runoff } from './brow.js'
import { surfacePose } from './trim.js'
import { partition } from './cells.js'
import { omit } from './ablate.js'
import { retireDepth } from './tiles.js'
import { mark } from './perf.js'
import { clearance, planSize, deckContact } from './displacement.js'
import { offshore } from './offshore.js'
import { horizonMesh } from './horizon.js'
import { field } from './surface.js'
import { renderSediment } from './sediment.js'
import { lighting } from './lighting.js'
import { asset, model } from './assets.js'
import * as T from 'three'
import { hideShader } from './hide.js'

// Metres. The halls sit alongside one another in a single ocean coordinate
// system. Move the camera between their local origins, never tile the animal.
const origins = [
  null,
  [-36, 0],
  [-124, 18],
  [96, 0],
  [-92, 49],
  [-72, -26],
  [12, -15],
  [55, -18],
  [79, -45],
  [-31, -82],
  [-9, -82],
  [9, -82],
  [27, -82],
  [0, 0],
]
const ocean = new T.Scene()
const clear = new T.Color()
const sea = new T.Color(0.002, 0.023, 0.047)
const eye = new T.PerspectiveCamera()
const offset = new T.Matrix4()
const target = new T.Vector3()
const pupil = new T.Quaternion()
const resting = new T.Vector3(0, 0, 1)
const direction = new T.Vector3()
const gaze = new T.Quaternion()
const identity = new T.Quaternion()
export const toSculpt = { value: new T.Matrix4() }
const smooth = T.MathUtils.smoothstep

// A weighted sweep of the upper lid, a pause, then a slower release.
export function lidAt(seconds) {
  const t = seconds % 26
  return smooth(t, 8, 10.6) * (1 - smooth(t, 11, 14.6))
}
export function dart(seconds) {
  const t = (seconds / 2.55) % 17
  const flick = (start, duration) => smooth(t, start, start + duration)
  return (
    0.11 * (flick(1, 0.37) - flick(1.44, 0.63)) -
    0.24 * (flick(5.1, 0.64) - flick(7.3, 0.52)) +
    0.029 * (flick(5.75, 0.4) - flick(7.82, 0.46)) +
    0.23 * (flick(14.25, 0.48) - flick(15.48, 0.67)) +
    0.002 * sinTremor(seconds)
  )
}
function sinTremor(t) {
  return Math.sin(8.3 * t) + 0.45 * Math.sin(14.6 * t)
}
// Suppress idle blinks as the eye resolves. The recognition blink has
// its own clock, independent of the room's ambient animation phase.
export function expression(time, stare, age) {
  const attention = smooth(stare, 1.5, 3)
  const closing = smooth(age, 0.04, 1.73) * (1 - smooth(age, 1.96, 3.93))
  // Give the player one anticipatory fixation while the cornea is
  // still below the surface, before the much larger post-blink dart.
  const fixation = smooth(stare, 2.53, 2.79) - smooth(stare, 2.87, 3.24)
  const glance = smooth(age, 3.15, 4.04) - smooth(age, 4.25, 5.42)
  return {
    lid: Math.max(closing, lidAt(time) * (1 - attention)),
    shift:
      (1 - attention) * dart(time) +
      attention * (0.205 * glance - 0.125 * fixation + 0.002 * sinTremor(time)),
    dilation: smooth(stare, 1, 3.8) * (0.3 + 0.7 * smooth(age, 2.98, 4.75)),
  }
}
export function follow(
  model,
  viewer,
  dt = Infinity,
  time = 0,
  { shift, lid } = expression(time, 0, 0),
) {
  toSculpt.value.copy(model.matrixWorld).invert()
  direction.copy(viewer).applyMatrix4(toSculpt.value).normalize()
  const angle = resting.angleTo(direction)
  direction.x += shift
  direction.y += 0.017 * Math.sin(0.8 * time) - 0.38 * shift
  gaze.setFromUnitVectors(resting, direction.normalize())
  const swing = identity.angleTo(gaze)
  if (swing > 0.65) gaze.slerp(identity, 1 - 0.65 / swing)
  pupil.slerp(gaze, 1 - Math.exp(-dt * 3.4))
  return angle < 0.7 && Math.abs(shift) < 0.16 && lid < 0.86
}
const hit = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
})
// Orthographic light-space depth of the moving hide. The field covers
// the hall plus the spread of the fixture beams below it, in hall metres.
const overhead = new T.OrthographicCamera(-192, 192, 192, -192, 1, 601)
overhead.up.set(0, 0, -1)
overhead.rotation.x = -Math.PI / 2
const shadow = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  format: T.RedFormat,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
})
export const hideDepth = { value: shadow.texture }
const localTop = new T.OrthographicCamera(-1, 1, 1, 0, 0.1, 340)
localTop.rotation.x = -Math.PI / 2
const openTop = localTop.clone()
// Orthographic x,s coordinates coincide with the staggered fluid grid.
// Use the same vertex program (including lid morphs) as the colour pass.
function captureTop(renderer, rt, domain) {
  const { left, right, length } = domain
  const plan = domain.bottom < 0 ? openTop : localTop
  Object.assign(plan, { left, right, top: length, bottom: domain.bottom ?? 0 })
  plan.position.copy(lighting.oceanOrigin.value)
  plan.position.y = daylight.value ? 110 : 40
  plan.updateProjectionMatrix()
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(0, 0)
  renderer.setRenderTarget(rt)
  if (daylight.value) horizon.visible = false
  mark(plan === openTop ? 'Swell capture' : 'Film capture')
  drawAnimal(renderer, plan, 'top')
  mark(plan === openTop ? 'Swell' : 'Thin film')
  if (daylight.value) horizon.visible = true
  renderer.setClearColor(clear, alpha)
  // In the pool rig +Z is vertical. The highest vertex is the sliding
  // lid (12.28 m cap) plus breathing and bank. At -15.5 m the whole
  // skin is below the -0.75 m runoff stencil, including the open eye.
  return !daylight.value && body.position.y < -15.5
}
export const submerged = { value: hit.texture }
export const smoothSampling = `
// Cubic B-spline sampling of one mip level in four bilinear taps. Plain
// bilinear reads of the coarse levels show as square texels on the distant
// animal; this keeps every level smooth so blur never reads as resolution.
vec4 cubicW(float v){
  vec4 n=vec4(1.,2.,3.,4.)-v;
  vec4 s=n*n*n;
  float x=s.x, y=s.y-4.*s.x, z=s.z-4.*s.y+6.*s.x;
  return vec4(x,y,z,6.-x-y-z)*(1./6.);
}
vec4 bicubicLevel(sampler2D t,vec2 uv,int level){
  vec2 size=vec2(textureSize(t,level));
  uv=uv*size-.5;
  vec2 f=fract(uv);
  uv-=f;
  vec4 xc=cubicW(f.x), yc=cubicW(f.y);
  vec4 c=uv.xxyy+vec2(-.5,1.5).xyxy;
  vec4 s=vec4(xc.xz+xc.yw,yc.xz+yc.yw);
  vec4 o=(c+vec4(xc.yw,yc.yw)/s)/size.xxyy;
  float sx=s.x/(s.x+s.y), sy=s.z/(s.z+s.w);
  float l=float(level);
  vec4 a=textureLod(t,o.xz,l), b=textureLod(t,o.yz,l), c2=textureLod(t,o.xw,l), d=textureLod(t,o.yw,l);
  return mix(mix(d,c2,sx),mix(b,a,sx),sy);
}
vec4 smoothLod(sampler2D t,vec2 uv,float lod){
  float l=floor(lod), f=lod-l;
  vec4 a=bicubicLevel(t,uv,int(l));
  if(f<.002) return a;
  return mix(a,bicubicLevel(t,uv,int(l)+1),f);
}
`
const side = new T.WebGLRenderTarget(768, 432, {
  type: T.HalfFloatType,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
})
export const aperture = { value: side.texture }
const glazing = { value: 0 }
const portBasis = { value: new T.Matrix3() }
const portOrigin = { value: new T.Vector3() }
const reveal = { value: 0 },
  blink = { value: 0 }
// In the last doorway the very same ocean is seen from above, in daylight.
const daylight = { value: false }
const reflectionEye = new T.PerspectiveCamera()
const reflectedView = { value: new T.Matrix4() }
const overcast = new T.Color(1.48, 1.58, 1.5)
let reach, horizon, faceFilm
function prepareReach() {
  if (reach) return
  reach = offshore()
  horizon = horizonMesh(reach.fields, reflectedView, aperture, field.heights)
  faceFilm = brow()
  ocean.add(horizon, faceFilm.drips, faceFilm.parcels)
}
const sideEye = new T.PerspectiveCamera()
const sleeve = new T.Quaternion().setFromEuler(new T.Euler(Math.atan(0.45), 0, 0))
const across = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2)
// The observation ports fold space. Rigidly map the camera baseline and
// rotation together so the eye stays put behind the glass as we move.
export function windowView(out, camera, model, shaft, time) {
  out.copy(camera)
  if (shaft) {
    out.position.sub(target.set(1.8 + 1.6 * Math.sin(0.12 * time), 6.9, -31))
    out.position.z += 13.45
  } else {
    // The flume drops 45 cm per metre. Rotate into its axis, then
    // turn the track across the socket just clear of the cornea.
    out.position
      .sub(target.set(0, 14.15 - 0.45 * 36, -56))
      .applyQuaternion(sleeve)
      .applyQuaternion(across)
    out.position.z += 14.3
    out.quaternion.premultiply(sleeve).premultiply(across)
  }
  out.position.applyMatrix4(model.matrixWorld)
  out.quaternion.premultiply(model.quaternion)
  out.far = 2400
  out.updateProjectionMatrix()
  out.updateMatrixWorld()
}
let body,
  elapsed = 0,
  previous = 0

// Keep the same geometry throughout an approach. The streamed shelf
// changes tessellation only at load or quality change. The globe and
// lids have identical topology in both assets.
const levels = []
let hasClose = false,
  useDetail = false
function drawAnimal(renderer, camera, pass = 'skin') {
  // The soft occlusion query reads mip 1 (86 cm per sample on High)
  // with a further 80 cm penumbra. The distance rig retains the moving
  // eye and lids. Never substitute it for either fluid capture.
  const detail = useDetail && pass !== 'shadow'
  for (const level of levels) {
    level.mesh.visible = level.high === detail
    level.mesh.material = level[pass]
  }
  renderer.render(ocean, camera)
  if (pass !== 'breach') retireDepth(renderer)
  if (pass !== 'skin') for (const level of levels) level.mesh.material = level.skin
}
export async function loadCreature(loader, clock) {
  const textures =
    typeof createImageBitmap === 'function'
      ? new T.ImageBitmapLoader().setOptions({
          imageOrientation: 'flipY',
          premultiplyAlpha: 'none',
        })
      : null
  async function image(name) {
    if (!textures) return new T.TextureLoader().loadAsync(asset(name))
    const tex = new T.Texture(await textures.loadAsync(asset(name)))
    tex.flipY = false
    tex.needsUpdate = true
    return tex
  }
  const [far, skin] = await Promise.all([model(loader, 'leviathan.glb'), image('dermis-far.png')])
  body = new T.Group()
  body.scale.setScalar(metresPerUnit)
  const dermis = hideTexture
  dermis.value = skin
  function addLevel(scene, high) {
    body.add(scene)
    scene.traverse((o) => {
      if (!o.isMesh) return
      const name = o.material.name
      // In mesh-local glTF coordinates Z is up. Include breathing,
      // clearance deflection and the full sweep of the deep folds.
      if (high && (name === 'Strata' || name === 'Vault'))
        partition(
          o,
          name === 'Vault' ? new T.Vector3(28, 16, 5.5) : new T.Vector3(3.2, 0.1, 5.5),
          48,
          0.012,
        )
      o.material = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {
          clock,
          ...lighting,
          glazing,
          portBasis,
          portOrigin,
          clearance,
          planSize,
          bathSize: field.extent,
          filmMap: field.film,
          runoff,
          freeSurface: field.heights,
          blink,
          lid: { value: name === 'Lid' },
          vault: { value: name === 'Vault' },
          reveal,
          daylight,
          pupil: { value: pupil },
          ocular: { value: name === 'Eye' },
          dermis,
        },
        vertexShader: `
      uniform vec3 planSize,oceanOrigin;
      uniform sampler2D clearance;
      uniform float clock,blink;
      uniform bool ocular,lid,vault,daylight;
      uniform vec4 pupil;
      attribute float _rim;
      varying float seam;
      varying vec3 world,N,objectPoint,localView;
      void main(){
        vec3 p=position;
        seam=_rim;
        vec3 axis=normal;
        localView=vec3(0.);
        if(ocular){
          p+=2.*cross(pupil.xyz,cross(pupil.xyz,p)+pupil.w*p);
          axis=normalize(p);
          // Bring the incident ray into the rotating globe's rest frame.
          vec3 observer=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix);
          localView=observer+2.*cross(pupil.xyz,cross(pupil.xyz,observer)-pupil.w*observer)-position;
        }else if(lid){
          // Slide over the wet sphere, meeting along a shallow curved seam.
          // Only the supple inner margin slides. Moving the entire socket
          // opens a multi-metre cavity behind it on each blink.
          float band=1.-smoothstep(.0,.32,_rim);
          float envelope=1.-smoothstep(.73,1.,_rim);
          float closed=-.96+.011*p.x*p.x;
          float old=sqrt(max(.25,144.-dot(p.xy,p.xy))+3.);
          p.y=mix(p.y,closed,blink*band);
          float shell=sqrt(max(.25,144.-dot(p.xy,p.xy))+3.);
          float tissue=p.z-old;
          p.z+=envelope*(shell-old)-blink*band*(tissue-.065);
          p.z=min(p.z,12.28);
        }else{
          float r=length(p.xy);
          // Metres of travelling flex, pinned at the socket. A longer
          // propagation delay down the hanging folds carries the turn.
          float lag=.238*clock-.034*r-.013*p.y;
          float flex=smoothstep(9.,48.,r);
          p.z+=flex*(1.86*sin(lag)+.71*sin(lag*.66+p.x*.034));
          if(daylight){
            float pulse=mod(clock-r*.056,21.);
            float twitch=exp(-pow(abs(pulse-5.),2.)*.9);
            p.z+=smoothstep(9.,18.,r)*(1.36*sin(.61*clock-.04*r)+twitch*.62*sin(2.3*pulse));
            p.x+=flex*3.*sin(.28*clock-.052*r);
          }
          if(vault){
            float drop=max(0.,-p.z);
            p.xy+=smoothstep(30.,260.,drop)*vec2(24.*sin(.083*clock-.013*drop),15.*cos(.072*clock+p.x*.013-.008*drop));
          }
        }
        // A travelling thoracic expansion moves the actual submerged
        // envelope. The same swept-volume pass transports its pressure.
        float breath=.47*sin(.37*clock-.036*length(p.xy));
        p.z+=breath*smoothstep(16.,42.,-modelMatrix[3].y);
        objectPoint=position;
        N=normalize(mat3(modelMatrix)*axis);
        world=(modelMatrix*vec4(p,1.)).xyz;
        if(!daylight && world.y>-.9 && modelMatrix[3].y<0. && planSize.y>0.){
          vec2 st=((world.xz-oceanOrigin.xz)*vec2(1.,-1.)-vec2(planSize.x,0.))/planSize.yz;
          if(all(greaterThanEqual(st,vec2(0.)))&&all(lessThanEqual(st,vec2(1.)))){
             float stop=texture2D(clearance,st).r;
             float strain=max(0.,.32-abs(stop-world.y));
             world.y=min(world.y,stop)-strain*strain/1.28;
          }
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
        fragmentShader: hideShader,
      })
      // Preserve deformation, clearance and LOD exactly. Don't compile the
      // discard, transmission and dermis samplers into visibility passes.
      const skin = o.material
      const variant = (fragmentShader, defines = {}) =>
        new T.ShaderMaterial({
          side: skin.side,
          uniforms: skin.uniforms,
          vertexShader: skin.vertexShader,
          fragmentShader,
          defines,
        })
      const section = (height) =>
        variant(`varying vec3 world;
        void main(){gl_FragColor=vec4(${height},0.,0.,1.);}`)
      levels.push({
        mesh: o,
        high,
        skin,
        chart: variant('varying vec3 world;void main(){gl_FragColor=vec4(world,1.);}'),
        top: variant(
          'uniform bool daylight; varying vec3 world; void main(){gl_FragColor=vec4(world.y+(daylight?299.5:300.),0.,0.,1.);}',
        ),
        shadow: section('-world.y/600.'),
        breach: variant(hideShader, { BREACH: 1 }),
      })
    })
  }
  skin.wrapS = skin.wrapT = T.RepeatWrapping
  addLevel(far.scene, false)
  ocean.add(body)
  // Keep the complete distance rig live if a refinement can't be loaded.
  return async () => {
    const [close, detail] = await Promise.all([
      model(loader, 'leviathan-near.glb', 'low'),
      image('dermis.png'),
    ])
    detail.wrapS = detail.wrapT = T.RepeatWrapping
    addLevel(close.scene, true)
    dermis.value = detail
    hasClose = true
    skin.dispose()
  }
}

export const hideTexture = { value: null }
export const metresPerUnit = 1
export const turnPeriod = 540
export function rise(stare) {
  const u = smooth(stare, 0.45, 6)
  return 1 - (1 - u) ** 1.42
}
// Every camera and the pressure solver share the same rigid transform.
// The final metre of lift breaches the free surface. Local +Z is vertical.
function anchor(model, stare, phase, x, s, depth) {
  // Match a horizontal tangent at rest to a constant terminal speed.
  // Blend out the distant patrol completely before the last two metres.
  const y = T.MathUtils.lerp(-depth, 1.35 + 0.99 * (stare - 6), smooth(stare, 0.45, 3.15))
  model.rotation.set(-Math.PI / 2, 0, 0.16 + (phase * 2 * Math.PI) / turnPeriod, 'YXZ')
  model.position.set(x, -12 + y, -s)
}
// Never snap away the inertial lag, even at contact.
function approach(p) {
  return p.tide ?? p.stare
}
export function passUnder(model, n, p) {
  const [x, z] = origins[n]
  const travel = Math.max(0, p.crossing - (p.driftDelay ?? 0))
  const t = travel - 1.8 * (1 - Math.exp(-travel / 1.8))
  const u = (t - (n === 2 ? 11.2 : n === 6 ? 5.2 : 2.7)) / (n === 2 ? 31 : 19)
  const stare = approach(p)
  const free = 1 - rise(stare)
  const lift = 1 - smooth(u < 0 ? -u * 2.45 : u, 0.19, 1.45)
  const lane = n === 2 ? 37 : n === 6 ? 21 : 28
  const drift = Math.tanh(u)
  const offset = (n === 6 ? -1 : 1) * (4 + 8 * drift)
  // Keep the actual cornea near the optical range of Type III.
  // The sim sees this same, shallower patrol before terminal ascent.
  anchor(model, stare, t, x + offset, lane - z + 6 * drift, 4.15 + 7.6 * (1 - lift))
  return lift * free
}
export function swim(model, n, p) {
  if (p.title) {
    const t = p.time
    anchor(model, 0, t, 9 + 9 * Math.sin(t * 0.077), 23, 5.7 + 1.1 * Math.cos(0.17 * t))
    return 0
  }
  if (n === 13) {
    surfacePose(model, p)
    return 0
  }
  const pass = patrol(model, n, p)
  const a = p.keel
  if (a) {
    model.position.x += a.x
    model.position.z -= a.s
    model.rotation.z += a.yaw
    model.rotateX(a.pitch)
    model.rotateY(a.roll)
  }
  // Retract with the catch. Both the bed raster and the rendered eye
  // descend, leaving clearance for the swimmer above the cornea.
  if (p.death) model.position.y -= 6.15 * smooth(p.death, 0.06, 3.68)
  // A splash gives the animal a target. The chase is independent of
  // view orientation and both the solver and renderer see this transform.
  if (p.hunt) {
    const [x, z] = origins[n],
      h = p.hunt
    const u = smooth(h.weight, 0, 1)
    model.position.x += (x + h.x - model.position.x) * u
    model.position.z += (z - h.s - model.position.z) * u
  }
  return pass
}
function patrol(model, n, p) {
  if (n === 2 || n === 6 || n === 12) return passUnder(model, n, p)
  const [x, z] = origins[n]
  const t = p.time + p.death
  const patrol = t - (p.driftDelay ?? 0)
  const phase = (p.phase ?? 0) + patrol
  const deep = n >= 9 && n <= 11
  // Independent world track. The maximum horizontal derivative is
  // hypot(.37, .22 + .14) m/s, even before the patrol slows down.
  // Keep the crossing in the lit water beside the route. A ten-metre
  // excursion put the cornea beyond the side wall in the narrower halls.
  const offset = deep
    ? 4 * Math.sin(patrol * 0.06)
    : (n === 8 ? 9 : 4.4) * Math.sin(0.037 * phase + n)
  const lane =
    n === 8 ? 16 : 15 + 19 * Math.tanh((0.22 * patrol) / 19) + 5 * Math.sin(0.028 * phase)
  const depth = deep
    ? 5.65 + 1.35 * Math.cos((patrol * 2 * Math.PI) / (n === 10 ? 45 : 80))
    : 5.4 + 1.25 * Math.sin(0.14 * phase)
  anchor(model, approach(p), (p.phase ?? 0) + t, x + offset, lane - z, depth)
  return 0
}

const sampleBody = new T.Object3D()
export function waterSource(p, n, out) {
  const [x, z] = origins[n]
  swim(sampleBody, n, p)
  out.x = sampleBody.position.x - x
  out.s = z - sampleBody.position.z
  out.y = sampleBody.position.y + 12
  out.depth = Math.max(0, -out.y)
  return out
}
export function prepareOcean(camera, p, room, clock, quality) {
  // Room clocks restart at each entrance. Keep the swimming phase continuous.
  const time = p.time + p.death
  const delta = Math.max(0, time - previous)
  elapsed += delta
  previous = time
  clock.value = elapsed
  eye.copy(camera)
  eye.far = 2400
  // Below this depth a surface ray has traversed over twice the
  // scattering integral. Keep the horizon and dry ports unrestricted.
  eye.cellFloor =
    room === 13 || room === 8 || room === 4 ? null : Math.min(0, camera.position.y) - 45
  eye.near = 0.25
  lighting.oceanOrigin.value.set(origins[room][0], 0, origins[room][1])
  eye.position.x += origins[room][0]
  eye.position.z += origins[room][1]
  eye.updateProjectionMatrix()
  p.phase ??= elapsed - time
  useDetail = hasClose && quality.grid > 192
  const pass = swim(body, room, p)
  // Leave the eye open for the few seconds the slide passes the socket.
  const eyeTime =
    room === 4 && p.ride ? p.ride + 14 : room === 13 ? p.door + 14 : room === 8 ? time + 12 : time
  const motion = expression(eyeTime, p.stare, p.blinkAt == null ? 0 : time - p.blinkAt)
  blink.value = motion.lid
  reveal.value = Math.max(pass * 0.42, motion.dilation)
  daylight.value = room === 13
  if (horizon) horizon.visible = daylight.value
  body.updateMatrixWorld()
  if (p.grab) {
    const at = (p.grab.eye ??= {})
    at.x = body.position.x - origins[room][0]
    at.s = origins[room][1] - body.position.z
  }
  const tunnel = room === 4 && p.ride && p.s >= 39
  portBasis.value.setFromMatrix4(body.matrixWorld).transpose()
  portOrigin.value.copy(body.position)
  if (tunnel) windowView(eye, camera, body, false, time)
  if (room === 8) windowView(sideEye, camera, body, true, time)
  const byGlass = room === 8 && p.s > 23 && p.y > 3 && p.stare < 1
  const watching = follow(body, byGlass ? sideEye.position : eye.position, delta, eyeTime, motion)
  // The water shader uses the local hall coordinate system.
  toSculpt.value.multiply(offset.makeTranslation(origins[room][0], 0, origins[room][1]))
  if (!daylight.value) deckContact(p.sea)
  else planSize.value.setScalar(0)
  if (p.sea) {
    p.sea.captureTop = !daylight.value || p.door > 1 ? captureTop : null
    if (daylight.value) p.sea.confined = false
  }
  return watching
}
// The underside reflects rays back into the ocean. Mirror the eye about
// the local tangent plane, then perturb the reflected ray per wave normal.
const underside = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })
export const returnRay = { value: underside.texture }
export const returnView = { value: new T.Matrix4() }
export function reflectBelow(renderer, camera, level, size) {
  reflectionEye.copy(camera)
  reflectionEye.position.y = 2 * level - camera.position.y
  const direction = camera.getWorldDirection(target)
  direction.y *= -1
  reflectionEye.up.set(0, 1, 0).applyQuaternion(camera.quaternion)
  reflectionEye.up.y *= -1
  reflectionEye.lookAt(direction.add(reflectionEye.position))
  reflectionEye.updateMatrixWorld()
  returnView.value.multiplyMatrices(
    reflectionEye.projectionMatrix,
    reflectionEye.matrixWorldInverse,
  )
  reflectionEye.position.add(lighting.oceanOrigin.value)
  reflectionEye.far = 2400
  reflectionEye.updateProjectionMatrix()
  underside.setSize(Math.ceil(size.x * 0.5), Math.ceil(size.y * 0.5))
  renderer.setRenderTarget(underside)
  renderer.render(ocean, reflectionEye)
  retireDepth(renderer)
}
// Reuse the main colour buffers before filling them for the player.
// The simulation, creature pose, gaze and shadow are shared by all eyes.
export function mirrorOcean(renderer, camera, time, room) {
  reflectionEye.copy(camera)
  reflectionEye.position.add(lighting.oceanOrigin.value)
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(sea, 1)
  renderer.setRenderTarget(hit)
  reflectionEye.cellKey = camera
  drawAnimal(renderer, reflectionEye)
  reflectionEye.cellKey = null
  renderer.setClearColor(clear, alpha)
  renderSediment(renderer, camera, hit, time, room)
}
// There are no static casters in this texture. Only reuse an identical
// animated pose (paused frames or multiple views of the same instant).
const lastShadow = { matrix: new T.Matrix4(), pupil: new T.Quaternion() }
function shadowChanged(room, res) {
  const c = lastShadow
  if (
    c.room === room &&
    c.elapsed === elapsed &&
    c.lid === blink.value &&
    c.detail === useDetail &&
    shadow.width === res &&
    c.deck === clearance.value &&
    c.matrix.equals(body.matrixWorld) &&
    c.pupil.equals(pupil)
  )
    return false
  c.room = room
  c.elapsed = elapsed
  c.detail = useDetail
  c.lid = blink.value
  c.deck = clearance.value
  c.matrix.copy(body.matrixWorld)
  c.pupil.copy(pupil)
  return true
}
export function renderOcean(renderer, camera, size, p, room, quality, mirrors) {
  const tunnel = room === 4 && p.ride && p.s >= 39
  const time = p.time + p.death
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  if (daylight.value) {
    mark('Ocean')
    // Reuse the observation texture here, with a virtual eye below sea level.
    // Transparent sky keeps the broken reflection local to the surfacing body.
    reach.update(renderer, time)
    side.setSize(size.x, size.y)
    reflectionEye.copy(eye)
    reflectionEye.position.y = 1 - eye.position.y
    eye.getWorldDirection(target)
    target.y *= -1
    reflectionEye.lookAt(target.add(reflectionEye.position))
    reflectionEye.updateMatrixWorld()
    reflectedView.value.multiplyMatrices(
      reflectionEye.projectionMatrix,
      reflectionEye.matrixWorldInverse,
    )
    horizon.visible = false
    renderer.setClearColor(0, 0)
    if (p.door > 0)
      faceFilm.update(renderer, body, time, field.heights.value, p.sea, drawAnimal, p.door)
    renderer.setRenderTarget(side)
    drawAnimal(renderer, reflectionEye)
    horizon.visible = true
  }
  mark('Shadow')
  if (!daylight.value && !omit('Shadow') && shadowChanged(room, quality.grid * 2)) {
    const res = quality.grid * 2
    shadow.setSize(res, res)
    overhead.position.copy(lighting.oceanOrigin.value)
    overhead.position.z -= lighting.bounds.value.z * 0.5
    overhead.position.y = 1
    renderer.setRenderTarget(shadow)
    renderer.setClearColor(0xffffff, 1)
    drawAnimal(renderer, overhead, 'shadow')
  }
  if (omit('Creature + sediment')) {
    renderer.setClearColor(clear, alpha)
    return
  }
  renderer.setClearColor(daylight.value ? overcast : sea, 1)
  hit.setSize(Math.ceil(size.x * quality.ocean), Math.ceil(size.y * quality.ocean))
  mark('Mirror')
  if (mirrors) {
    renderer.setClearColor(clear, alpha)
    mirrors()
    renderer.getClearColor(clear)
    renderer.setClearColor(sea, 1)
  }
  mark(daylight.value ? 'Ocean' : 'Creature')
  renderer.setRenderTarget(hit)
  if (tunnel) reveal.value = 1
  glazing.value = tunnel ? -1.573 : 0
  drawAnimal(renderer, eye)
  if (daylight.value) faceFilm.drips.visible = faceFilm.parcels.visible = false
  glazing.value = 0
  mark('Sediment')
  if (!tunnel && !daylight.value) renderSediment(renderer, camera, hit, time, room)
  if (room === 8) {
    mark('Window')
    side.setSize(size.x, size.y)
    renderer.setRenderTarget(side)
    glazing.value = 1
    drawAnimal(renderer, sideEye)
    glazing.value = 0
  }
  renderer.setClearColor(clear, alpha)
}
// Depth test the emergent skin against the decks and free surface in
// the main HDR target. Underwater refraction ends at this contact.
// Reflections can draw the breach between prepareOcean and the main
// submerged pass. They must never replace the player's underwater camera.
const breachEye = new T.PerspectiveCamera()
export function drawBreach(renderer, camera) {
  if (body.position.y < -14 || !field.film.value) return
  breachEye.copy(camera)
  breachEye.position.add(lighting.oceanOrigin.value)
  const auto = renderer.autoClear
  renderer.autoClear = false
  drawAnimal(renderer, breachEye, 'breach')
  renderer.autoClear = auto
}

export function oceanPasses(n) {
  if (n === 13) prepareReach()
  const list = n === 13 ? [horizon] : []
  for (const level of levels) {
    for (const m of [level.skin, level.breach]) list.push(new T.Mesh(level.mesh.geometry, m))
  }
  const depth = (key) => levels.map((l) => new T.Mesh(l.mesh.geometry, l[key]))
  return {
    list,
    views: [eye, localTop, openTop, breachEye, reflectionEye],
    warm:
      n === 13
        ? [
            ...reach.warm,
            ['32', depth('chart')],
            ['16/2', [faceFilm.step]],
            ['16', [faceFilm.drips, faceFilm.parcels]],
          ]
        : [],
    top: depth('top'),
    shadow: depth('shadow'),
  }
}
