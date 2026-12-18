import { mountLadders } from './ladders.js'
import { fixtures } from './lighting.js'
import { suspended } from './buoyancy.js'
import { model } from './assets.js'
import { dress, figures, screens } from './afterhours.js'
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
let details
function furnish(room) {
  if (!details) return
  for (const screen of screens(room.n))
    room.blocks.push(platform(screen, screen.x, screen.s, room.n))
  const hall = room.hall
  if (!hall.userData.figures) {
    dress(hall, room.n, details)
    hall.userData.figures = figures(details)
    hall.add(...Object.values(hall.userData.figures))
  }
  room.figures = hall.userData.figures
  for (const figure of Object.values(room.figures)) figure.visible = false
}
function load(n, priority) {
  if (!cache.has(n)) {
    const request = model(loader, 'room' + n + '.glb', priority).then(prepareBath)
    cache.set(n, request)
    request.catch(() => cache.delete(n))
  }
  return cache.get(n)
}
let refinements, dressing
export function stream(n) {
  // Bound lookahead to one room. A failed speculative request is
  // retried in the foreground at the threshold.
  if (n < levels.length) load(n + 1, 'low').catch(() => {})
  dressing ??= model(loader, 'afterhours.glb', 'low')
    .then(({ scene }) => {
      details = scene
      furnish(current)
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
  mountPanels(hall)
  scene.add(hall)
  current = {
    n,
    encounters: encounters(n, Math.random, hall.userData.peekHistory),
    hall,
    length: hall.getObjectByName('room').userData.length,
    blocks: hall.userData.blocks.map((b) => ({ ...b })),
  }
  current.rails = mountLadders(current)
  current.trays = current.blocks.filter((b) => suspended(b, n))
  fixtures(hall, n, current.blocks, current.trays)
  bindTrays(hall, current.trays)
  // Use the existing board pivot and locker stop audio hooks. Only the
  // sound adapter sees these events, never the collision list.
  const sounds = current.trays.flatMap((b) =>
    ['board', 'bank'].map((type) => ({
      type,
      get x() {
        return b.x
      },
      get y() {
        return b.y
      },
      get s() {
        return b.s
      },
      get roll() {
        return type === 'board' ? (b.rig?.creak ?? 0) : (b.rig?.stress ?? 0)
      },
    })),
  )
  current.audio = { ...current, blocks: [...current.blocks, ...sounds] }
  furnish(current)
  hall.userData.peekHistory = current.encounters.history
  current.trim = fitLandings(hall, n, current.blocks)
  for (const b of current.blocks) if (b.type === 'pad') machinery(b, { time: 0, stare: 0 }, 0)
  return current
}

function bindTrays(hall, trays) {
  if (hall.userData.bound) return
  hall.userData.bound = true
  hall.traverse((o) => {
    if (!o.isMesh || !o.material.userData.bath) return
    const pos = o.geometry.attributes.position
    const rig = new Float32Array(pos.count * 4)
    // Existing tiles, fasteners and rods share the baked batches. The
    // upper ends stay pinned. No additional draw per cable or tile.
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        s = -pos.getZ(i),
        y = pos.getY(i)
      for (let j = 0; j < trays.length; j++) {
        const b = trays[j],
          dx = x - b.x0,
          ds = s - b.s0
        const w = b.type === 'beam' ? 0.68 : b.w
        if (Math.abs(dx) > w / 2 + 0.17 || Math.abs(ds) > b.l / 2 + 0.08 || y < b.top - 0.95)
          continue
        if (
          y > b.top + 0.32 &&
          (Math.abs(dx) < w / 2 || Math.abs(Math.abs(ds) - b.l * 0.31) > 0.14)
        )
          continue
        rig.set([dx, ds, Math.max(0, y - b.top), j + 1], 4 * i)
        break
      }
    }
    o.geometry.setAttribute('rig', new T.BufferAttribute(rig, 4))
  })
}
const transform = new T.Object3D()
export function pose(room, p) {
  const { hall } = room
  if (room.n === 13) hall.userData.leaf.rotation.y = 1.66 * T.MathUtils.smoothstep(p.door, 0, 1.45)
  let index = 0
  room.trays.forEach((b, i) => {
    uniforms.shift.value[i + 1].set(b.x - b.x0, b.y - b.top, b.s0 - b.s)
    uniforms.lean.value[i + 1].set(b.roll, b.tilt, 1 / (uniforms.ceiling.value - b.top))
  })
  uniforms.toyCount.value = 0
  for (const b of room.blocks) {
    if (b.type === 'rope') {
      uniforms.lines.value[index / 8] = b.x
      for (let i = 0; i < 8; i++) {
        const s = b.s - 3.5 + i
        const sag = b.drop * clamp(1 - Math.abs(s - p.s) / 3, 0, 1)
        transform.position.set(b.x, b.y + b.drop - 0.18 - sag - b.tilt * (s - b.s), -s)
        transform.rotation.x = (clamp(s - p.s, -1, 1) * b.drop) / 3
        transform.updateMatrix()
        for (const m of hall.userData.ropes) m.setMatrixAt(index, transform.matrix)
        index++
      }
    } else if (b.model && !b.floating) {
      if (b.type === 'pad') {
        for (const side of [-1, 1])
          uniforms.toys.value[uniforms.toyCount.value++].set(b.x + side * 0.514, -b.s, 0.2, 0.52)
      }
      b.model.position.set(b.x, b.y, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    } else if (b.model) {
      if (b.drop < 0.25)
        uniforms.toys.value[uniforms.toyCount.value++].set(
          b.x,
          -b.s,
          b.type === 'ring' ? -1 : b.w * 0.48,
          b.l * 0.48,
        )
      const h = { ring: 0.62, raft: 0.36, noodle: 0.12 }[b.type]
      b.model.position.set(b.x, b.y - h, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    }
  }
  for (const m of hall.userData.ropes) {
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }
  room.trim()
  room.rails()
  camera.position.set(
    p.x,
    T.MathUtils.lerp(p.y + 1.65, -1.35, clamp((p.death - 0.16) * 2.3, 0, 1)),
    -p.s,
  )
  camera.rotation.set(p.pitch, p.yaw, (-p.sway * Math.PI) / 15, 'YXZ')
  if (p.swimming) camera.rotateX(0.022 * Math.sin(2 * Math.PI * p.stroke))
  if (p.sea && p.stare > 5.1) {
    const t = p.sea
    const motion = clamp(t.sample(p.x, p.s, t.v), -2, 2) * (p.stare - 5.1)
    camera.position.y += 0.018 * motion
    camera.rotation.z += 0.009 * motion
  }
  camera.updateMatrixWorld()
  if (room.figures && !p.title) showPeeker(room, camera, p)
  for (const wheel of hall.userData.wheels) wheel.rotation.z = pumpClock(p.time) * 0.72
  hall.updateMatrixWorld()
}
