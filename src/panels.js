import { transport } from './optics.js'
import { incident, lighting } from './lighting.js'
import { field, sampleField } from './surface.js'
import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// Keep a single live planar view. More distant mirrors use the room probe.
// A simple water proxy avoids recursive mirrors and screen-space refraction
// from the wrong eye. Use the real field, fixture atlas and room probe.
const pane = new T.PlaneGeometry(3.14, 1.89)
const live = new Reflector(pane, {
  textureWidth: 768,
  textureHeight: 432,
  multisample: 0,
  color: 0xb9c8c7,
})
const proxy = new T.ShaderMaterial({
  uniforms: { ...field, ...lighting, roomProbe: { value: null } },
  vertexShader:
    sampleField +
    `
 varying vec3 world;
 void main(){
   world=(modelMatrix*vec4(position,1.)).xyz;
   world.y+=elevation(basinUV(world));
   gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }`,
  fragmentShader:
    sampleField +
    incident +
    transport +
    `
 varying vec3 world;
 uniform samplerCube roomProbe;
 void main(){
   vec2 n=slope(basinUV(world));
   vec3 N=normalize(vec3(n.x,1.,n.y)),V=normalize(cameraPosition-world);
   vec3 reflection=textureCube(roomProbe,reflect(-V,N)).rgb;
   float fresnel=.021+.979*pow(1.-clamp(dot(V,N),0.,1.),5.);
   vec3 ray=refract(-V,N,1./seaIOR);
   vec3 deep=vec3(0.);
   for(int i=0;i<6;i++){
     float t=(float(i)+.5)*1.5;
     deep+=1.5*scatterAt(incidentAt(world+t*ray),ray,t,-ray.y*t);
   }
   gl_FragColor=vec4(mix(deep,reflection,fresnel),1.);
 }`,
})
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
  proxy.uniforms.roomProbe.value = scene.environment
  scene.add(pool)
  best.visible = false
  live.onBeforeRender(renderer, scene, camera)
  best.visible = true
  best.material = live.material
  scene.remove(pool)
}
