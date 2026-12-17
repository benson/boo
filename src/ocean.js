import * as T from 'three'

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
const socket = new T.Vector3(5.43, 1.086, 2)
const resting = new T.Vector3(0.9, 0.06, 0.44).normalize()
const pupil = new T.Quaternion()
const direction = new T.Vector3()
export const toSculpt = { value: new T.Matrix4() }
export function follow(model, viewer) {
  toSculpt.value.copy(model.matrixWorld).invert()
  direction.copy(viewer).applyMatrix4(toSculpt.value).sub(socket).normalize()
  pupil.setFromUnitVectors(resting, direction)
  const angle = pupil.angleTo(identity)
  if (angle > 0.4) pupil.slerp(identity, 1 - 0.4 / angle)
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
export const submerged = { value: hit.texture }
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

export async function loadCreature(loader, focus, clock, swell) {
  const asset = (name) =>
    import.meta.env.BASE_URL + 'assets/' + name + '?v=' + __ASSET_VERSIONS__[name]
  const [g, skin] = await Promise.all([
    loader.loadAsync(asset('leviathan.glb')),
    new T.TextureLoader().loadAsync(asset('dermis.png')),
  ])
  skin.wrapS = skin.wrapT = T.RepeatWrapping
  body = g.scene
  body.scale.setScalar(metresPerUnit)
  body.traverse((o) => {
    if (!o.isMesh) return
    const { color, name } = o.material
    o.material = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        clock,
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
        dermis: { value: skin },
        albedo: { value: color },
        wet: { value: name === 'Eye' || name === 'Iris' ? 1 : 0 },
      },
      vertexShader: `
      uniform float clock,bend,blink;
      uniform bool lid;
      uniform vec4 pupil;
      uniform vec3 socket;
      uniform bool ocular;
      vec3 track(vec3 v){return v+2.*cross(pupil.xyz,cross(pupil.xyz,v)+pupil.w*v);}
      varying vec3 objectPoint, world, N;
      void main(){
        vec3 p=position;
        vec3 axis=normal;
        if(lid && p.x>0. && blink>0.){
          vec3 delta=p-socket;
          float weight=blink*(1.-smoothstep(.72,1.25,length(delta)));
          vec3 up=normalize(vec3(-.45,.53,.89));
          p-=weight*.73*dot(delta,up)*up;
          p+=weight*.18*vec3(.9,.06,.44);
        }
        if(ocular && p.x>0.){
          p=socket+track(p-socket);
          axis=track(axis);
        }
        // The pressure wave reaches the mantle and arms after the head.
        // Evaluate in bind space so crust, creases and suckers stay attached.
        float along=max(0.,-p.z);
        float breath=sin(clock*.419-.23*along);
        p.xy*=1.+.014*breath*smoothstep(0.,4.,6.52-p.z);
        float arms=smoothstep(11.,49.,along);
        float phase=clock*.218-.149*along+.11*p.x;
        p.x+=along*.034*sin(.097*clock-.081*along)+2.1*arms*sin(phase);
        p.y+=along*.022*cos(.11*clock-.09*along)+1.46*arms*cos(phase*.93);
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
      fragmentShader: `
      uniform mat4 modelMatrix;
      uniform bool rakingLight, daylight,panorama;
      uniform float reveal;
      uniform vec3 albedo;
      uniform float clock,wet;
      uniform sampler2D dermis,focus;
      varying vec3 objectPoint, world,N;
      void main(){
        vec3 v=normalize(cameraPosition-world);
        vec3 normal=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 p=objectPoint;
        vec2 uv=vec2(p.x+.61*p.z,p.y+.34*p.z)*.52;
        vec3 relief=texture2D(dermis,uv).xyz*2.-1.;
        vec3 n=normalize(normal+mix(.24,.011,wet)*relief.xyy);
        float d=length(cameraPosition-world);
        // This pass records the first obstruction. Only diffuse light from
        // the water column grazes the hide, with a tiny wet eye catchlight.
        vec3 sun=normalize(vec3(.34,1.,-.21));
        vec2 q=world.xz-world.y*sun.xz;
        float lens=texture2D(focus,q*.009+clock*.0017).r;
        float diffuse=max(0.,dot(n,sun));
        float gloss=pow(max(dot(n,normalize(sun+v)),0.),52.);
        vec3 attenuation=exp(-d*vec3(.021,.009,.006));
        float mottling=.8+.24*sin(p.z*7.+p.x*5.+4.*relief.x);
        vec3 film=albedo*(.23+1.08*lens)*diffuse*mottling+wet*.13*gloss;
        vec3 dusk=vec3(.002,.023,.047);
        // Side light describes the folds at grazing incidence. The eye
        // reflects the overhead strip, but contains no emissive material.
        float rim=pow(1.-clamp(dot(n,v),0.,1.),2.);
        if(panorama){
          vec3 key=normalize(mat3(modelMatrix)*vec3(.2,rakingLight?-.75:1.,.46));
          float edge=max(0.,dot(key,n));
          vec3 lit=albedo*(.45+3.1*edge)*mottling+vec3(.058,.34,.39)*(.12+1.4*lens)*(rim+edge*.65);
          gl_FragColor=vec4(lit+vec3(.002,.027,.054),2.);
          return;
        }
        float closeLight=max(.48*(1.-smoothstep(85.,235.,d)),reveal);
        vec3 rake=normalize(vec3(-.71,.52,-.35));
        float incidence=max(0.,dot(n,rake));
        float bars=.5+.5*cos(dot(q,vec2(.071,.036))+.16*clock+relief.y*.35);
        film+=closeLight*(1.-wet)*(
          vec3(.055,.31,.39)*(.26+1.32*lens)*(.24+.76*bars)*(rim+1.3*incidence)+
          albedo*(.88+2.14*incidence)*mottling);
        film*=1.-.37*smoothstep(.12,.32,albedo.r)*(1.-wet);
        if(wet>.5){
          vec3 reflection=reflect(-v,n);
          float strip=exp(-abs(reflection.z+.28)*56.)*smoothstep(.6,1.,reflection.y);
          film+=closeLight*(albedo*4.+vec3(.45,.87,1.)*(1.03*gloss+.47*strip+.21*rim));
        }
        if(daylight){
          if(world.y<.5)discard;
          float key=max(0.,dot(n,normalize(vec3(.62,.64,.44))));
          vec3 skin=albedo*(1.1+key*mottling*2.)+vec3(.12,.22,.24)*key+.21*gloss;
          skin+=vec3(.29,.42,.45)*exp(-abs(world.y-.5)*.36);
          skin+=rim*vec3(.22,.34,.36);
          gl_FragColor=vec4(mix(skin,vec3(1.48,1.58,1.5),smoothstep(198.,1240.,d)),1.);
          return;
        }
        if(rakingLight){
          film+=vec3(.055,.28,.27)*(.24+1.8*lens)*(rim+.76*max(0.,dot(n,normalize(vec3(.48,1.,-.2)))));
        }
        gl_FragColor=vec4(mix(film*attenuation,dusk,smoothstep(70.,520.,d)),max(1.,600.-d));
      }`,
    })
  })
  horizon.material.uniforms.swell = swell
  ocean.add(body)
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
  const t = p.crossing
  const peak = lap ? 13 : pump ? 7 : 4.5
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

export function renderOcean(renderer, camera, size, p, room, clock) {
  // Room clocks restart at each entrance. Keep the swimming phase continuous.
  const time = p.time + p.death
  elapsed += Math.max(0, time - previous)
  previous = time
  clock.value = elapsed
  eye.copy(camera)
  eye.far = 2400
  eye.near = 0.25
  eye.position.x += origins[room][0]
  eye.position.z += origins[room][1]
  eye.updateProjectionMatrix()
  bend.value = swim(body, eye.position, p.stare, elapsed)
  // A flank lifts past the shaft aperture. Keep this
  // independent of the player's exposure and yield to the actual approach.
  const surge =
    room === 8 ? T.MathUtils.smoothstep(p.s, 19, 26) * T.MathUtils.smoothstep(p.y, 3, 6) : 0
  body.position.y += surge * 92 * (1 - T.MathUtils.smoothstep(p.stare, 2.4, 6))
  if (room >= 9 && room <= 11) {
    const free = 1 - T.MathUtils.smoothstep(p.stare, 2.4, 6)
    const cycle = (time * 2 * Math.PI) / (room === 10 ? 8 : 18)
    // A tighter pass under these parallel lanes keeps the head in reach
    // of the light banks even when the earlier zones took several minutes.
    body.position.x *= 1 - 0.7 * free
    body.position.z -= 60 * free
    body.rotation.z += free * (room === 10 ? 0.22 : 0.06) * Math.sin(cycle)
    body.position.y += free * (26 + 6 * Math.cos(cycle))
  }
  blink.value = 0
  reveal.value = T.MathUtils.smoothstep(p.stare, 1.1, 4.6)
  if (room === 2 || room === 6 || room === 12) {
    reveal.value = Math.max(reveal.value, passUnder(body, room, p))
    if (room === 2) blink.value = 1 - T.MathUtils.smoothstep(p.crossing, 7, 12)
  }
  daylight.value = horizon.visible = room === 13
  if (daylight.value) {
    horizon.material.uniforms.clock.value = time
    body.rotation.set(-0.18, -1.32 + 1.32 * T.MathUtils.smoothstep(p.door, 9, 24), 0.61, 'YXZ')
    body.position.set(-28, -208 + 151 * T.MathUtils.smoothstep(p.door, 2, 11), -463)
  }
  body.updateMatrixWorld()
  const watching = follow(body, eye.position)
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
    renderer.render(ocean, reflectionEye)
    horizon.visible = true
  }
  renderer.setClearColor(daylight.value ? overcast : sea, 1)
  hit.setSize(Math.ceil(size.x * 0.75), Math.ceil(size.y * 0.75))
  renderer.setRenderTarget(hit)
  if (room === 4 && p.ride && p.s >= 39) {
    // The curved glass of the slide looks broadside across the whole animal.
    // Keep the view on the moving mesh for the length of the flooded tunnel.
    const travel = T.MathUtils.smoothstep(p.s, 39, 72)
    eye.up.set(0, 1, 0).applyQuaternion(body.quaternion)
    eye.position.set(27 - 5 * travel, 7, 3 - 13 * travel).applyMatrix4(body.matrixWorld)
    eye.lookAt(target.set(0, -7, -9 - 7 * travel).applyMatrix4(body.matrixWorld))
    panorama.value = true
    reveal.value = 1
  }
  renderer.render(ocean, eye)
  panorama.value = false
  if (room === 8 || room === 9) {
    side.setSize(room === 8 ? 1280 : 768, room === 8 ? 720 : 432)
    if (room === 9) {
      // Only the reflected water sees the crown of the head this close.
      sideEye.up.set(-1, 0, 0).applyQuaternion(body.quaternion)
      sideEye.position.set(7.3, 7, 5.2 + Math.sin(elapsed * 0.13)).applyMatrix4(body.matrixWorld)
      sideEye.lookAt(target.set(2.8, 1.4, 0).applyMatrix4(body.matrixWorld))
    } else {
      // Bubbles and shafts pass between the window and the underside
      // of the arm crown. Track the mantle, leaving the arm tips free.
      sideEye.up.set(0, 0, 1).applyQuaternion(body.quaternion)
      const sweep = 3 * Math.sin(time * 0.13)
      sideEye.position.set(-1.5 + sweep, -24 + 4 * surge, -24).applyMatrix4(body.matrixWorld)
      sideEye.lookAt(target.set(-3.4 + sweep, -7, -25).applyMatrix4(body.matrixWorld))
    }
    renderer.setRenderTarget(side)
    panorama.value = room === 8
    rakingLight.value = true
    renderer.render(ocean, sideEye)
    rakingLight.value = false
    panorama.value = false
  }
  renderer.setClearColor(clear, alpha)
  return watching
}
