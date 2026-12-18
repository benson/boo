import { field, sampleField } from './surface.js'
import * as T from 'three'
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
const proxy = new T.MeshBasicMaterial()
proxy.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, field)
  shader.vertexShader =
    sampleField +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
    vec3 transformed=position;
    transformed.z+=elevation(basinUV((modelMatrix*vec4(position,1.)).xyz));`,
    )
}
const pool = new T.Mesh(new T.PlaneGeometry(34, 56, 160, 264), proxy)
pool.rotation.x = -Math.PI / 2
pool.position.set(0, 0, -19)
const silver = new T.MeshStandardMaterial({ color: 0xb9cece, metalness: 0.93, roughness: 0.13 })
const frame = new T.MeshStandardMaterial({ color: 0x556d72, metalness: 0.65 })
const forward = new T.Vector3(),
  delta = new T.Vector3()
let panels = []

// The ceiling is the baked room shell. Only vertical wall mirrors
// receive a planar pass, with an opaque water proxy.
export function mountPanels(hall) {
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
