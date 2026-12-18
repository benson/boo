import { model } from './assets.js'
import * as T from 'three'
import { loadCreature } from './ocean.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { prepareBath, activateBath, uniforms } from './turnstiles.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { camera, scene } from './view.js'
import { encounters, showPeeker } from './peekers.js'
import { platform, clamp, pumpClock, machinery } from './game.js'
import { mountPanels } from './panels.js'
import { fitLandings } from './landings.js'
import { levels } from './levels.js'

const cache = new Map(),
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const animal = loadCreature(loader, uniforms.focus, uniforms.clock, uniforms.waveA)
function loadSwimmer() {
  return loader
    .loadAsync(import.meta.env.BASE_URL + 'kit/55-late-swimmer.glb')
    .then(({ scene: head }) => {
      // Only the top of the cap breaks the water. Blend it with the actual
      // water behind it and keep it out of the reflection and refraction passes.
      let crown
      head.traverse((o) => {
        if (o.material?.name === 'snow') crown = o
      })
      crown.removeFromParent()
      crown.material = new T.MeshLambertMaterial({
        color: 0x719490,
        transparent: true,
        depthWrite: false,
      })
      crown.scale.setScalar(0.8)
      crown.layers.set(1)
      crown.visible = false
      return crown
    })
}
function load(n, priority) {
  if (!cache.has(n)) {
    const request = model(loader, 'room' + n + '.glb', priority).then(prepareBath)
    cache.set(n, request)
    request.catch(() => cache.delete(n))
  }
  return cache.get(n)
}
let refinements, swimmer
export function stream(n) {
  // Bound lookahead to one room. A failed speculative request is
  // retried in the foreground at the threshold.
  if (n < levels.length) load(n + 1, 'low').catch(() => {})
  swimmer ??= loadSwimmer()
    .then((head) => {
      current.head = head
      current.hall.add(head)
    })
    .catch(console.warn)
  refinements ??= animal.then((start) => start()).catch(console.warn)
  return refinements
}
const chalk = document.createElement('canvas')
chalk.width = 768
chalk.height = 420
const tally = new T.Mesh(
  new T.PlaneGeometry(1.88, 1.13),
  new T.MeshBasicMaterial({
    map: new T.CanvasTexture(chalk),
    transparent: true,
  }),
)
tally.rotation.y = Math.PI / 2
function marks(deaths) {
  const c = chalk.getContext('2d')
  c.clearRect(0, 0, 768, 420)
  c.strokeStyle = '#fffbe2'
  c.lineWidth = 4
  for (let i = 0; i < deaths; i++) {
    const x = 30 + (i % 40) * 17,
      y = 25 + Math.floor(i / 40) * 55
    c.beginPath()
    if (i % 5 === 4) {
      c.moveTo(x - 75, y + 35)
      c.lineTo(x - 8, y + 3)
    } else {
      c.moveTo(x, y)
      c.lineTo(x + 3, y + 36)
    }
    c.stroke()
  }
  tally.material.map.needsUpdate = true
}

function makeRopes(source, hall, count) {
  const meshes = []
  if (!count) return meshes
  source.traverse((o) => {
    if (!o.isMesh) return
    const m = new T.InstancedMesh(o.geometry, o.material, count * 8)
    m.frustumCulled = false
    hall.add(m)
    meshes.push(m)
  })
  return meshes
}

let current
export async function enter(n, deaths) {
  const [hall] = await Promise.all([load(n, 'high'), animal])
  const head = current?.head
  const { templates } = activateBath(hall, n)
  if (current) scene.remove(current.hall)
  if (!hall.userData.ready) {
    hall.userData.ready = true
    const blocks = []
    hall.traverse((o) => {
      if (o.name.includes('_col')) {
        o.visible = false
        o.layers.disableAll()
        blocks.push(platform(o.userData, o.position.x, -o.position.z, n))
      }
    })
    hall.userData.blocks = blocks
    hall.userData.ropes = makeRopes(
      templates.rope,
      hall,
      blocks.filter((b) => b.type === 'rope').length,
    )
    for (const b of blocks)
      if (templates[b.type] && b.type !== 'rope') {
        b.model = templates[b.type].clone()
        hall.add(b.model)
      }
  }
  if (head) {
    head.visible = false
    hall.add(head)
  }
  if (n === 1 || n === 5 || n === 9) {
    tally.position.copy(hall.getObjectByName('chalk').position)
    hall.add(tally)
    marks(deaths)
  }
  if (n === 13 && !hall.userData.leaf) {
    const leaf = templates.leaf.clone()
    leaf.position.copy(hall.getObjectByName('hinge').position)
    hall.add(leaf)
    hall.userData.leaf = leaf
  }
  mountPanels(hall, n)
  scene.add(hall)
  current = {
    n,
    head,
    encounters: encounters(n, Math.random, hall.userData.peekHistory),
    hall,
    length: hall.getObjectByName('room').userData.length,
    blocks: hall.userData.blocks.map((b) => ({ ...b })),
  }
  hall.userData.peekHistory = current.encounters.history
  current.trim = fitLandings(hall, n, current.blocks)
  for (const b of current.blocks) if (b.type === 'pad') machinery(b, { time: 0, stare: 0 }, 0)
  return current
}

const transform = new T.Object3D()
export function pose(room, p) {
  const { hall } = room
  if (room.n === 13) hall.userData.leaf.rotation.y = 1.66 * T.MathUtils.smoothstep(p.door, 0, 1.45)
  let index = 0
  uniforms.toyCount.value = 0
  for (const b of room.blocks) {
    if (b.type === 'rope') {
      for (let i = 0; i < 8; i++) {
        const s = b.s - 3.5 + i
        const sag = b.drop * clamp(1 - Math.abs(s - p.s) / 3, 0, 1)
        transform.position.set(b.x, b.top - 0.15 - sag, -s)
        transform.rotation.x = (clamp(s - p.s, -1, 1) * b.drop) / 3
        transform.updateMatrix()
        for (const m of hall.userData.ropes) m.setMatrixAt(index, transform.matrix)
        index++
      }
    } else if (b.model && !b.floating) {
      b.model.position.set(b.x, b.y, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    } else if (b.model) {
      uniforms.toys.value[uniforms.toyCount.value++].set(
        b.x,
        -b.s,
        b.type === 'ring' ? -1 : b.w * 0.48,
        b.l * 0.48,
      )
      const h = { ring: 0.62, raft: 0.36, noodle: 0.12 }[b.type]
      b.model.scale.y = 1 - b.drop * 0.65
      b.model.position.set(b.x, b.y - h * b.model.scale.y, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    }
  }
  for (const m of hall.userData.ropes) {
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }
  room.trim()
  camera.position.set(
    p.x,
    T.MathUtils.lerp(p.y + 1.65, -1.35, clamp((p.death - 0.16) * 2.3, 0, 1)),
    -p.s,
  )
  camera.rotation.set(p.pitch, p.yaw, (-p.sway * Math.PI) / 15, 'YXZ')
  camera.updateMatrixWorld()
  if (room.head && !p.title) showPeeker(room, camera, p)
  for (const wheel of hall.userData.wheels) wheel.rotation.z = pumpClock(p.time) * 0.72
  hall.updateMatrixWorld()
}
