import * as T from 'three'
import { aperture } from './ocean.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// Keep a single live planar view. More distant mirrors use the room probe.
// A simple water proxy avoids recursive mirrors and screen-space refraction
// from the wrong eye. One changing-room panel sees a black pool.
const pane = new T.PlaneGeometry(3.14, 1.89)
const live = new Reflector(pane, {
  textureWidth: 768,
  textureHeight: 432,
  multisample: 0,
  color: 0xb9c8c7,
})
const pool = new T.Mesh(new T.PlaneGeometry(34, 56), new T.MeshBasicMaterial())
pool.rotation.x = -Math.PI / 2
pool.position.set(0, 0, -19)
const silver = new T.MeshStandardMaterial({ color: 0xb9cece, metalness: 0.93, roughness: 0.13 })
const frame = new T.MeshStandardMaterial({ color: 0x556d72, metalness: 0.65 })
const forward = new T.Vector3(),
  delta = new T.Vector3()
let panels = []

// Reflect the room once, before the water pass. Only the image in the
// ceiling uses the second, much closer view of the animal, never the gaze probe.
const ceiling = new Reflector(new T.PlaneGeometry(), {
  textureWidth: 960,
  textureHeight: 540,
  multisample: 0,
  color: 0x9ca9af,
})
ceiling.rotation.x = Math.PI / 2
const mirrorPool = new T.Mesh(
  new T.PlaneGeometry(22, 56),
  new T.ShaderMaterial({
    uniforms: { aperture },
    vertexShader: `
 varying vec2 st;
 void main(){
   st=uv;
   gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 }`,
    fragmentShader: `
 uniform sampler2D aperture;
 varying vec2 st;
 void main(){
   vec4 film=texture2D(aperture,vec2(st.y,1.-st.x),1.);
   vec3 surface=vec3(.07,.28,.34);
   gl_FragColor=vec4(mix(surface,film.rgb*2.9+vec3(.01,.045,.068),smoothstep(1.,80.,film.a)),1.);
 }`,
  }),
)
mirrorPool.rotation.x = -Math.PI / 2
mirrorPool.position.z = -22
let roof
export function mountPanels(hall, n) {
  roof = null
  if (n >= 9 && n <= 12) {
    const [width, height] = [
      [18, 6.41],
      [20, 8.16],
      [8.5, 4.81],
      [20, 17.56],
    ][n - 9]
    const length = hall.getObjectByName('room').userData.length
    if (!hall.userData.roof) {
      const glass = new T.Mesh(ceiling.geometry, silver)
      glass.userData.crown = n === 9
      glass.rotation.copy(ceiling.rotation)
      glass.position.set(0, height, -length / 2)
      glass.scale.set(width, length, 1)
      hall.add(glass)
      hall.userData.roof = glass
    }
    roof = hall.userData.roof
    roof.material = silver
    ceiling.position.copy(roof.position)
    ceiling.scale.copy(roof.scale)
    ceiling.updateMatrixWorld()
  }
  if (!hall.userData.panels) {
    const points = hall.children.filter((o) => o.name.startsWith('mirror'))
    hall.userData.panels = points.map((point) => {
      const panel = new T.Mesh(pane, silver)
      panel.position.copy(point.position)
      panel.rotation.set(0.22, point.userData.yaw, 0, 'YXZ')
      panel.userData.dark = point.userData.dark
      const rim = new T.Mesh(new T.BoxGeometry(3.25, 2, 0.075), frame)
      rim.position.z = -0.045
      panel.add(rim)
      hall.add(panel)
      return panel
    })
  }
  panels = hall.userData.panels
}

export function reflectPanel(renderer, scene, camera, enabled) {
  if (roof) {
    roof.material = silver
    if (!enabled) return
    const water = roof.userData.crown ? mirrorPool : pool
    water.position.z = roof.position.z
    pool.material.color.setHex(0x367786)
    roof.visible = false
    scene.add(water)
    ceiling.onBeforeRender(renderer, scene, camera)
    scene.remove(water)
    roof.visible = true
    roof.material = ceiling.material
    return
  }
  pool.position.z = -19
  camera.getWorldDirection(forward)
  let best,
    score = 0
  for (const panel of panels) {
    panel.material = silver
    delta.subVectors(panel.position, camera.position)
    const weight = forward.dot(delta) / delta.lengthSq()
    if (weight > score) {
      best = panel
      score = weight
    }
  }
  if (!enabled || !best) return
  live.position.copy(best.position)
  live.quaternion.copy(best.quaternion)
  live.updateMatrixWorld()
  pool.material.color.setHex(best.userData.dark ? 0x03070c : 0x478c89)
  scene.add(pool)
  best.visible = false
  live.onBeforeRender(renderer, scene, camera)
  best.visible = true
  best.material = live.material
  scene.remove(pool)
}
