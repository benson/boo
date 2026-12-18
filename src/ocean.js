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
// In the bind pose the right eye sits slightly forward of the cheek.
const socket = new T.Vector3(5.3913, 1.0758, 1.9261)
const resting = new T.Vector3(0.902, 0.072, 0.43).normalize()
const pupil = new T.Quaternion()
const gaze = new T.Quaternion()
const direction = new T.Vector3()
export const toSculpt = { value: new T.Matrix4() }
export function follow(model, viewer, dt = Infinity) {
  toSculpt.value.copy(model.matrixWorld).invert()
  direction.copy(viewer).applyMatrix4(toSculpt.value).sub(socket).normalize()
  gaze.setFromUnitVectors(resting, direction)
  const angle = gaze.angleTo(identity)
  if (angle > 0.4) gaze.slerp(identity, 1 - 0.4 / angle)
  pupil.slerp(gaze, 1 - Math.exp(-dt * 1.7))
  const up = direction.clone().applyQuaternion(model.quaternion).y
  return angle < 0.72 && up > 0.55
}
const identity = new T.Quaternion()
const bend = { value: 0 }
// Foremost vertex of the closed lip, in sculpt coordinates.
const lip = new T.Vector3(0.3996, -0.01679, 6.51776)
const surfaceRotation = new T.Euler()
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
const depthOnly = { value: false }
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
const panorama = { value: false }
const reveal = { value: 0 },
  blink = { value: 0 }
const rakingLight = { value: false }
// In the last doorway the very same ocean is seen from above, in daylight.
const daylight = { value: false }
const reflectionEye = new T.PerspectiveCamera()
const reflectedView = { value: new T.Matrix4() }
const overcast = new T.Color(1.48, 1.58, 1.5)
const horizon = new T.Mesh(
  new T.PlaneGeometry(3200, 3200),
  new T.ShaderMaterial({
    uniforms: { clock: { value: 0 }, reflectedView, reflection: aperture },
    vertexShader: `
 varying vec3 world;
 void main(){
   world=(modelMatrix*vec4(position,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
    fragmentShader: `
 varying vec3 world;
 uniform float clock;
 uniform sampler2D swell,reflection;
 uniform mat4 reflectedView;
 void main(){
   float d=length(cameraPosition-world);
   vec2 p=world.xz;
   float t=clock*.32;
   vec2 uv=p*vec2(.15,.76);
   float a=texture2D(swell,uv*.47+vec2(.03,-.04)*t).r;
   float b=texture2D(swell,uv.yx*.96+vec2(.05,.02)*t).r;
   float ripple=(a-b)*1.6+sin(1.4*p.y+3.*a+t)*.065;
   vec3 sea=mix(vec3(.11,.29,.32),vec3(.53,.82,.85),smoothstep(.0,18.,d+ripple*8.));
   float glint=pow(max(0.,ripple),2.)*(1.-smoothstep(4.,100.,d));
   vec4 proj=reflectedView*vec4(world,1.);
   vec2 st=proj.xy/proj.w*.5+.5;
   vec4 mirage=texture2D(reflection,st+vec2(a-.5,ripple)*vec2(.064,.083),1.5);
   sea=mix(sea+glint+vec3(.14,.18,.16)*ripple,vec3(1.48,1.58,1.5),smoothstep(24.,620.,d));
   float fresnel=pow(1.-clamp(1.7/d,0.,1.),5.);
   gl_FragColor=vec4(mix(sea,mirage.rgb,.58*fresnel*mirage.a),1.);
 }`,
  }),
)
horizon.rotation.x = -Math.PI / 2
horizon.position.y = 0.5
ocean.add(horizon)
const sideEye = new T.PerspectiveCamera(58, 16 / 9, 0.25, 2000)
let body,
  elapsed = 0,
  previous = 0

// Select separately per view. The shaft camera can see the near arms
// while the head is half a kilometre away. Distances are in sculpt units.
const headDetail = 1,
  armDetail = 2
const levels = []
let hasClose = false
const localEye = new T.Vector3()
const highByEye = new WeakMap()
export function detailMask(point, last = 0) {
  const { x, y, z } = point
  const head = Math.hypot(x, y, z - T.MathUtils.clamp(z, -12, 1))
  const arms = Math.hypot(x, y + 7, z - T.MathUtils.clamp(z, -45, -18))
  return (
    (head < (last & headDetail ? 15 : 13) ? headDetail : 0) |
    (arms < (last & armDetail ? 19 : 17) ? armDetail : 0)
  )
}
function drawAnimal(renderer, camera, lodEye = camera) {
  localEye.copy(lodEye.position)
  body.worldToLocal(localEye)
  const mask = hasClose ? detailMask(localEye, highByEye.get(lodEye)) : 0
  highByEye.set(lodEye, mask)
  for (const { mesh, region, high } of levels) mesh.visible = Boolean(mask & region) === high
  renderer.render(ocean, camera)
}

export async function loadCreature(loader, focus, clock, swell) {
  const textures = new T.TextureLoader()
  const [far, skin] = await Promise.all([
    model(loader, 'leviathan.glb'),
    textures.loadAsync(asset('dermis-far.png')),
  ])
  body = new T.Group()
  body.scale.setScalar(metresPerUnit)
  const dermis = { value: skin }
  function addLevel(scene, high) {
    body.add(scene)
    scene.traverse((o) => {
      if (!o.isMesh) return
      const { color, name } = o.material
      levels.push({
        mesh: o,
        region: name === 'Arm' || name === 'Sucker' ? armDetail : headDetail,
        high,
      })
      o.material = new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {
          clock,
          ...lighting,
          depthOnly,
          blink,
          lid: { value: name === 'Fold' },
          bend,
          rakingLight,
          panorama,
          reveal,
          daylight,
          pupil: { value: pupil },
          socket: { value: socket },
          ocular: { value: name === 'Eye' || name === 'Iris' },
          focus,
          dermis,
          albedo: { value: color },
          iris: { value: name === 'Iris' },
          cup: { value: !!o.geometry.attributes._cup },
        },
        vertexShader: `
      uniform float clock,bend,blink;
      uniform bool lid;
      uniform vec4 pupil;
      uniform vec3 socket;
      uniform bool ocular;
      vec3 track(vec3 v){return v+2.*cross(pupil.xyz,cross(pupil.xyz,v)+pupil.w*v);}
      attribute vec2 _cup;
      varying vec2 cupUV;
      varying vec3 objectPoint,world,N,bindNormal;
      void main(){
        bindNormal=normal;
        cupUV=_cup;
        vec3 p=position;
        vec3 axis=normal;
        if(lid && p.x>0. && blink>0.){
          vec3 delta=p-socket;
          float weight=blink*(1.-smoothstep(.72,1.25,length(delta)));
          vec3 up=normalize(vec3(-.45,.53,.89));
          p-=weight*.73*dot(delta,up)*up;
          p+=weight*.18*vec3(.902,.072,.43);
        }
        if(ocular && p.x>0.){
          p=socket+track(p-socket);
          axis=track(axis);
        }
        // The pressure wave reaches the mantle and arms after the head.
        // Evaluate in bind space so crust, creases and suckers stay attached.
        float along=max(0.,-p.z);
        float breath=sin(clock*.397-.21*along);
        p.xy*=1.+.012*breath*smoothstep(0.,4.,6.52-p.z);
        float mantle=smoothstep(1.,16.,along);
        float arms=smoothstep(12.,47.,along);
        // Two travelling waves, retarded up to 9 seconds along the arms.
        // Their tangent also moves the normal so light follows the flex.
        float delay=.18*along;
        float stroke=.158*(clock-delay)-.076*along;
        float trail=.185*(clock-delay)-.122*along+.081*p.x;
        float sway=.74*mantle+2.42*arms;
        p.x+=sway*sin(stroke)+arms*1.45*sin(trail);
        p.y+=.43*sway*cos(stroke*.91)+arms*1.25*cos(trail);
        axis.z-=axis.x*(.104*sway*cos(stroke)+.225*arms*cos(trail))
               -axis.y*(.041*sway*sin(stroke*.91)+.194*arms*sin(trail));
        // Counter-rotate each successive section by its propagation delay.
        float pitch=bend*smoothstep(0.,30.,along);
        mat2 lift=mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
        float lag=-along*.008;
        mat2 roll=mat2(cos(lag),sin(lag),-sin(lag),cos(lag));
        p.yz=lift*p.yz;
        axis.yz=lift*axis.yz;
        p.xy=roll*p.xy;
        axis.xy=roll*axis.xy;
        objectPoint=position;
        N=normalize(mat3(modelMatrix)*axis);
        world=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
        fragmentShader: hideShader,
      })
    })
  }
  skin.wrapS = skin.wrapT = T.RepeatWrapping
  addLevel(far.scene, false)
  horizon.material.uniforms.swell = swell
  ocean.add(body)
  // Keep the complete distance rig live if a refinement can't be loaded.
  return async () => {
    const [close, detail] = await Promise.all([
      model(loader, 'leviathan-near.glb', 'low'),
      textures.loadAsync(asset('dermis.png')),
    ])
    detail.wrapS = detail.wrapT = T.RepeatWrapping
    addLevel(close.scene, true)
    dermis.value = detail
    hasClose = true
    skin.dispose()
  }
}

export const metresPerUnit = 24

// The forward lip is 6.518 units from the pivot. Depth changes without
// altering scale. Ease gently into the rise and out again at the surface.
export const turnPeriod = 300
export function swim(model, eyePosition, stare, phase) {
  const t = T.MathUtils.clamp((stare - 2.4) / 3.6, 0, 1)
  const slowStart = t ** 1.36
  const approach = slowStart * slowStart * (3 - 2 * slowStart)
  const tilt = 1.04 + 0.098 * Math.sin(0.049 * phase)
  const yaw = 1.05 + (phase * 2 * Math.PI) / turnPeriod
  const roll = (0.74 + 0.74 * Math.cos(phase * 0.115)) * (1 - approach)
  model.rotation.set(-Math.PI / 2 + tilt * (1 - approach), yaw, roll, 'YXZ')
  model.position.set(
    205 * Math.sin(phase * 0.028),
    -232 + 3 * Math.cos(phase * 0.104),
    -36 + 52 * Math.sin(phase * 0.032),
  )
  surfaceRotation.set(-Math.PI / 2, yaw, 0, 'YXZ')
  target.copy(lip).multiplyScalar(-metresPerUnit).applyEuler(surfaceRotation)
  target.x += eyePosition.x
  target.z += eyePosition.z
  model.position.lerp(target, approach)
  // Keep the trailing arms close to their cruising angle as the head tips up.
  return tilt * approach
}

const glideRotation = new T.Quaternion(),
  strikeRotation = new T.Quaternion()
const glidePoint = new T.Vector3()
// Move the actual eye, not a decal, under the rope transfers and first dive.
// Room-local beats are anchored to the crossing, independent of prior play time.
export function passUnder(model, room, p) {
  const lap = room === 2,
    pump = room === 6
  const [x, z] = origins[room]
  // Integrate an exponential velocity ramp from rest on crossing the trigger.
  const t = p.crossing - 1.2 * (1 - Math.exp(-p.crossing / 1.2))
  const peak = lap ? 11.8 : pump ? 5.8 : 3.3
  const u = (t - peak) / (lap ? 14 : 9)
  const drift = Math.tanh(u)
  const lift = 1 - T.MathUtils.smoothstep(Math.abs(u), 0.13, 1.6)
  const free = 1 - T.MathUtils.smoothstep(p.stare, 2.4, 6)
  const tilt = pump ? -0.32 : -0.46
  const yaw = pump ? -0.97 : lap ? 1.48 : -1.38
  glideRotation.setFromEuler(
    surfaceRotation.set(tilt, yaw, 1.46 + 0.09 * Math.sin(t * 0.23), 'YXZ'),
  )
  glidePoint.copy(socket).multiplyScalar(-metresPerUnit).applyQuaternion(glideRotation)
  glidePoint.x += x + (pump ? 73 : lap ? 55 : -43) * drift + (room === 12 ? -22 : 17)
  glidePoint.z += z - (lap ? 48 : pump ? 36 : 45)
  // Enter the lap pool diagonally. A circular brow centred on the
  // vertical yaw axis presents almost the same outline in every direction.
  // Ease onto the existing eye crossing without changing its timing.
  if (lap) {
    const entry = 1 - T.MathUtils.smoothstep(t, 0, peak)
    glidePoint.x -= 28 * entry
    glidePoint.z -= 92 * entry
    glidePoint.y += 41 * entry
  }
  glidePoint.y -= (pump ? 49 : lap ? 48 : 50) + 142 * (1 - lift)
  // Start from this pass, not the unrelated yaw of the distant cruise.
  // Rotate around the animal's own brow so a stare cannot spin it in place.
  strikeRotation.setFromEuler(surfaceRotation.set(-Math.PI / 2, yaw, 1.46, 'YXZ'))
  target.copy(lip).multiplyScalar(-metresPerUnit).applyQuaternion(strikeRotation)
  target.x += x + p.x
  target.z += z - p.s
  model.position.copy(glidePoint).lerp(target, 1 - free)
  model.quaternion.copy(glideRotation).slerp(strikeRotation, 1 - free)
  return lift * free
}

// The physics tick and every camera use the same rigid head transform.
function place(body, viewer, room, p, phase) {
  const time = p.time + p.death
  const pitch = swim(body, viewer, p.stare, phase)
  // A flank lifts past the shaft aperture. Keep this
  // independent of the player's exposure and yield to the actual approach.
  const surge = room === 8 ? T.MathUtils.smoothstep(time, 2, 14) : 0
  body.position.y += surge * 92 * (1 - T.MathUtils.smoothstep(p.stare, 2.4, 6))
  if (room >= 9 && room <= 11) {
    const free = 1 - T.MathUtils.smoothstep(p.stare, 2.4, 6)
    const cycle = (time * 2 * Math.PI) / (room === 10 ? 24 : 36)
    // A tighter pass under these parallel lanes keeps the head in reach
    // of the light banks even when the earlier zones took several minutes.
    body.position.x *= 1 - 0.7 * free
    body.position.z -= 60 * free
    body.rotation.z += free * (room === 10 ? 0.1 : 0.06) * Math.sin(cycle)
    body.position.y += free * (26 + 6 * Math.cos(cycle))
  }
  return pitch
}

const sampleBody = new T.Object3D(),
  viewer = new T.Vector3()
export function waterSource(p, room, out) {
  const [x, z] = origins[room]
  place(
    sampleBody,
    viewer.set(x + p.x, p.y + 1.65, z - p.s),
    room,
    p,
    (p.phase ?? 0) + p.time + p.death,
  )
  if (room === 2 || room === 6 || room === 12) passUnder(sampleBody, room, p)
  const front = viewer
    .copy(lip)
    .multiplyScalar(metresPerUnit)
    .applyQuaternion(sampleBody.quaternion)
    .add(sampleBody.position)
  out.x = front.x - x
  out.s = z - front.z
  out.depth = Math.max(0, -front.y)
  return out
}

export function renderOcean(renderer, camera, size, p, room, clock, quality) {
  // Room clocks restart at each entrance. Keep the swimming phase continuous.
  const time = p.time + p.death
  const delta = Math.max(0, time - previous)
  elapsed += delta
  previous = time
  clock.value = elapsed
  eye.copy(camera)
  eye.far = 2400
  eye.near = 0.25
  lighting.oceanOrigin.value.set(origins[room][0], 0, origins[room][1])
  eye.position.x += origins[room][0]
  eye.position.z += origins[room][1]
  eye.updateProjectionMatrix()
  p.phase ??= elapsed - time
  bend.value = place(body, eye.position, room, p, p.phase + time)
  blink.value = 0
  reveal.value = T.MathUtils.smoothstep(p.stare, 1.1, 4.6)
  if (room === 2 || room === 6 || room === 12) {
    reveal.value = Math.max(reveal.value, passUnder(body, room, p))
    if (room === 2) blink.value = 1 - T.MathUtils.smoothstep(p.crossing, 7, 12)
  }
  if (p.title) {
    // Look across the brow on the opening drift. No gaze accumulation.
    body.rotation.set(-0.42, 1.12, 1.35 + 0.12 * Math.sin(time * 0.14), 'YXZ')
    body.position.copy(socket).multiplyScalar(-metresPerUnit).applyQuaternion(body.quaternion)
    body.position.add(
      target.set(28 + 38 * Math.sin(time * 0.081), -61 + 9 * Math.cos(time * 0.12), -37),
    )
    reveal.value = 0.78
  }
  daylight.value = horizon.visible = room === 13
  if (daylight.value) {
    horizon.material.uniforms.clock.value = time
    body.rotation.set(-0.18, -1.32 + 1.32 * T.MathUtils.smoothstep(p.door, 9, 24), 0.61, 'YXZ')
    body.position.set(
      -28,
      -208 + 151 * T.MathUtils.smoothstep(p.door, 2, 11) + 2 * Math.sin(0.32 * p.door),
      -463,
    )
  }
  body.updateMatrixWorld()
  const watching = follow(body, eye.position, delta)
  // The water shader uses the local hall coordinate system.
  toSculpt.value.multiply(offset.makeTranslation(origins[room][0], 0, origins[room][1]))
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  if (daylight.value) {
    // Reuse the observation texture here, with a virtual eye below sea level.
    // Transparent sky keeps the broken reflection local to the surfacing body.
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
    renderer.setRenderTarget(side)
    drawAnimal(renderer, reflectionEye)
    horizon.visible = true
  }
  if (!daylight.value) {
    const res = quality.grid * 2
    shadow.setSize(res, res)
    overhead.position.copy(lighting.oceanOrigin.value)
    overhead.position.z -= lighting.bounds.value.z * 0.5
    overhead.position.y = 1
    renderer.setRenderTarget(shadow)
    renderer.setClearColor(0xffffff, 1)
    depthOnly.value = true
    // Same animated vertices and LOD as the subsequent colour pass.
    drawAnimal(renderer, overhead, eye)
    depthOnly.value = false
  }
  renderer.setClearColor(daylight.value ? overcast : sea, 1)
  hit.setSize(Math.ceil(size.x * quality.ocean), Math.ceil(size.y * quality.ocean))
  renderer.setRenderTarget(hit)
  if (room === 4 && p.ride && p.s >= 39) {
    // The curved glass of the slide looks broadside across the whole animal.
    // Keep the view on the moving mesh for the length of the flooded tunnel.
    const travel = T.MathUtils.smoothstep(p.s, 36, 78)
    eye.up.set(0, 1, 0).applyQuaternion(body.quaternion)
    eye.position
      .set(27 - 4.5 * travel, 6 + Math.cos(travel * Math.PI), 2 - 10 * travel)
      .applyMatrix4(body.matrixWorld)
    eye.lookAt(target.set(0, -7, -9 - 7 * travel).applyMatrix4(body.matrixWorld))
    // Preserve the authored broadside at the normal ride heading, but
    // carry any rotation relative to that heading through the glass.
    eye.rotateX(0.35)
    eye.quaternion.multiply(camera.quaternion)
    panorama.value = true
    reveal.value = 1
  }
  drawAnimal(renderer, eye)
  panorama.value = false
  if (room === 8 || (room === 9 && quality.mirrors)) {
    const width = room === 8 ? Math.round(1600 * quality.scale) : 768
    side.setSize(width, Math.round((width * 9) / 16))
    if (room === 9) {
      // Only the reflected water sees the crown of the head this close.
      sideEye.up.set(-1, 0, 0).applyQuaternion(body.quaternion)
      sideEye.position.set(7.3, 7, 5.2 + Math.sin(elapsed * 0.13)).applyMatrix4(body.matrixWorld)
      sideEye.lookAt(target.set(2.8, 1.4, 0).applyMatrix4(body.matrixWorld))
    } else {
      // Bubbles and shafts pass between the window and the underside
      // of the arm crown. Track the mantle, leaving the arm tips free.
      sideEye.up.set(0, 0, 1).applyQuaternion(body.quaternion)
      const sweep = 2.6 * Math.sin(time * 0.106)
      sideEye.position
        .set(-1.5 + sweep, -21 - 0.9 * Math.cos(0.15 * time), -24)
        .applyMatrix4(body.matrixWorld)
      sideEye.lookAt(target.set(-3.4 + sweep, -7, -25).applyMatrix4(body.matrixWorld))
    }
    renderer.setRenderTarget(side)
    panorama.value = room === 8
    rakingLight.value = true
    drawAnimal(renderer, sideEye)
    rakingLight.value = false
    panorama.value = false
  }
  renderer.setClearColor(clear, alpha)
  return watching
}
