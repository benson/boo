import { partition, seesCoping } from './cells.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { mark } from './perf.js'
import { mountGlass } from './glazing.js'
import { swing, supports } from './sway.js'
import { mobileDeck, wetDeck, resolveDeck } from './prints.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mountServices, showDrops } from './services.js'
import { mountLadders } from './ladders.js'
import { fixtures } from './lighting.js'
import { suspended } from './buoyancy.js'
import { model, prefetch } from './assets.js'
import { buildCorners, figures } from './corners.js'
import { dress, screens } from './afterhours.js'
import * as T from 'three'
import { loadCreature } from './ocean.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { prepareBath, activateBath, uniforms } from './turnstiles.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { camera, scene } from './view.js'
import { encounters } from './peekers.js'
import { platform, clamp, pumpClock, machinery } from './game.js'
import { mountPanels } from './panels.js'
import { fitLandings } from './landings.js'
import { levels } from './levels.js'

const cache = new Map(),
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const animal = loadCreature(loader, uniforms.clock)
let details, cornerKit
function furnish(room) {
  if (!details) return
  for (const screen of screens(room.n))
    room.blocks.push(platform(screen, screen.x, screen.s, room.n))
  const hall = room.hall
  buildCorners(room, cornerKit)
  if (!hall.userData.figures) {
    dress(hall, room.n, details)
    hall.userData.figures = figures(cornerKit, details)
    hall.add(...Object.values(hall.userData.figures))
  }
  room.figures = hall.userData.figures
  for (const figure of Object.values(room.figures)) figure.visible = false
}
function load(n, priority) {
  if (!cache.has(n)) {
    const request = model(loader, 'room' + n + '.glb', priority).then((data) =>
      prepareBath(data, n),
    )
    cache.set(n, request)
    request.catch(() => cache.delete(n))
  }
  return cache.get(n)
}
let refinements, dressing
function extras() {
  dressing ??= Promise.all([model(loader, 'afterhours.glb'), model(loader, 'corners.glb')]).then(
    ([{ scene }, corners]) => {
      cornerKit = corners.scene
      details = scene
    },
  )
  refinements ??= animal.then((start) => start()).catch(console.warn)
  return Promise.all([dressing, refinements])
}
export function stream(n) {
  // Only one contiguous room ahead. Never make a GPU upload in a
  // speculative callback. Failed requests are retried on entry.
  prefetch(n < levels.length && !cache.has(n + 1) ? 'room' + (n + 1) + '.glb' : null)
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

// The exported metre contains six identical bobbins in two colourways.
// Extract one per material once. Keep five instanced draws for 1,440 floats.
function makeRopes(source, hall, count) {
  const meshes = []
  if (!count) return meshes
  source.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.clone(),
      pos = g.attributes.position
    const wire = o.material.name === 'Petrol'
    const side = pos.getZ(0) > 0 ? 1 : -1
    if (!wire) {
      const indices = Array.from(g.index?.array ?? Array.from({ length: pos.count }, (_, i) => i))
      g.setIndex(indices.filter((i) => side * pos.getZ(i) > 1 / 3))
      g.translate(0, 0, (-side * 5) / 12)
    }
    const m = new T.InstancedMesh(g, o.material, count * (wire ? 49 : 24))
    if (!wire) {
      // One stable service history per bobbin, shared by shell and collar.
      // Colour is uploaded once. Moving the cable never changes the wear.
      const tint = new T.Color()
      for (let i = 0; i < m.count; i++) {
        const id = i * 2 + Number(side > 0)
        const salt = ((Math.imul(id + 9, 2654435761) >>> 0) % 997) / 997
        tint.setScalar(0.74 + 0.26 * salt)
        if (id % 91 === 4) tint.setRGB(0.42, 0.66, 0.77)
        if (id % 37 === 6) tint.setRGB(1.08, 1.74, 1.53)
        m.setColorAt(i, tint)
      }
    }
    m.userData.side = wire ? 0 : side
    m.count = 0
    m.frustumCulled = false
    hall.add(m)
    meshes.push(m)
  })
  return meshes
}

// The lit end of a transfer corridor is a backlit glass-brick screen.
// The baked emitter stays behind the blocks. Model both the grout bed
// and rolled shoulders so they have real depth in oblique reflections.
function transferScreen(hall, n) {
  if (n === 8) {
    const bulb = new T.MeshBasicMaterial({ color: new T.Color(1.2, 1.77, 2.05) })
    const housing = new T.MeshStandardMaterial({ color: 0x182a2c, roughness: 0.36 })
    for (const a of [-Math.PI / 10, 0, Math.PI / 10])
      for (const y of [3.85, 9.84]) {
        const strip = new T.Mesh(new T.BoxGeometry(3.72, 0.092, 0.06), bulb)
        strip.position.set(-14.8 * Math.sin(a), y, -16 - 14.8 * Math.cos(a))
        strip.rotation.y = a
        const shade = new T.Mesh(new T.BoxGeometry(3.88, 0.15, 0.064), housing)
        shade.position.z = 0.055
        strip.add(shade)
        hall.add(strip)
      }
  }
  if ([4, 8, 12, 13].includes(n)) return
  const length = hall.getObjectByName('room').userData.length
  const height = n >= 9 ? 3.1 : 3
  const depth = -length - 5.81
  // Leave the central opening clear to the original illuminated return.
  const grout = new T.MeshStandardMaterial({ color: 0x70847e, emissive: 0x493e31, roughness: 0.77 })
  const frame = new T.MeshStandardMaterial({ color: 0x375655, metalness: 0.43, roughness: 0.36 })
  const parts = new Map([
    [grout, []],
    [frame, []],
  ])
  const box = (x, y, z, w, h, d, m) =>
    parts.get(m).push(new T.BoxGeometry(w, h, d).translate(x, y, z))
  for (const side of [-1, 1]) {
    box(side * 1.5, 0.5 + height / 2, depth, 1, height, 0.026, grout)
    box(side * 1.01, 0.5 + height / 2, depth + 0.058, 0.095, height, 0.15, frame)
    box(side * 1.51, 0.58, depth + 0.052, 0.98, 0.16, 0.1, frame)
    box(side * 1.51, 1.55, depth + 0.09, 0.98, 0.084, 0.09, frame)
  }
  box(0, 0.5 + height * 0.91, depth, 2, height * 0.18, 0.026, grout)
  box(0, 0.5 + (height * 10) / 12, depth + 0.058, 2, 0.11, 0.15, frame)
  for (const [finish, pieces] of parts) hall.add(new T.Mesh(mergeGeometries(pieces), finish))
  const width = 0.25,
    h = height / 12
  const glass = new T.InstancedMesh(
    new RoundedBoxGeometry(width - 0.009, h - 0.009, 0.1, 1, 0.019),
    new T.MeshPhysicalMaterial({
      color: 0x748e8b,
      roughness: 0.33,
      clearcoat: 0.7,
      clearcoatRoughness: 0.17,
      emissive: 0xffedcf,
      emissiveIntensity: 1.12,
    }),
    112,
  )
  const matrix = new T.Matrix4()
  let index = 0
  for (let i = 0; i < 192; i++) {
    const x = ((i % 16) - 7.5) * width,
      y = (Math.floor(i / 16) + 0.5) * h
    if (Math.abs(x) < 1 && y < (height * 10) / 12) continue
    glass.setMatrixAt(index++, matrix.makeTranslation(x, y + 0.5, depth - 0.004))
  }
  // Diffusion through the thick perimeter and the shadow of the reveal.
  glass.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 brick;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nbrick=position;',
      )
    shader.fragmentShader =
      'varying vec3 brick;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
      #include <emissivemap_fragment>
      vec2 q=abs(brick.xy)*8.;
      float shoulder=smoothstep(.76,.96,max(q.x,q.y));
      totalEmissiveRadiance*= (.96-.41*shoulder)*(.46+.54*smoothstep(.03,.05,brick.z));
    `,
      )
  }
  hall.add(glass)
}

let current
export async function enter(n, deaths, notify) {
  const tasks = [load(n, 'high'), animal, extras()]
  let completed = 0
  const [hall] = await Promise.all(
    tasks.map((task) =>
      task.then((value) => {
        notify?.(++completed / tasks.length)
        return value
      }),
    ),
  )
  const { templates } = activateBath(hall, n)
  if (current) scene.remove(current.hall)
  if (!hall.userData.ready) {
    hall.userData.ready = true
    transferScreen(hall, n)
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
        mobileDeck(b)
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
    glass: mountGlass(hall, n),
    structure: supports(hall, hall.getObjectByName('room').userData.length),
    deck: wetDeck(n, hall),
    encounters: encounters(n, Math.random, hall.userData.peekHistory),
    hall,
    length: hall.getObjectByName('room').userData.length,
    blocks: hall.userData.blocks.map((b) => ({ ...b })),
  }
  current.rails = mountLadders(current)
  mountServices(current, uniforms.ceiling.value)
  current.trays = current.blocks
    .filter((b) => b.waterplane || suspended(b, n))
    .sort((a, b) => (a.dock ?? 0) - (b.dock ?? 0))
  fixtures(hall, n, current.blocks, current.trays, current.access?.ladders ?? [])
  bindTrays(hall, current.trays, n)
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

function bindTrays(hall, trays, n) {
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
      if (n <= 4) {
        // Blender tags each rigid island before batching by material. A
        // bridle's contribution tapers from the fairlead to the wall cleat.
        const tag = -o.geometry.attributes._dock?.getX(i)
        if (!tag) continue
        const slot = tag % 100
        const [cx, cs, width] = trays[slot - 1].waterplane
        let u = x - cx,
          pin = 0
        if (tag > 100) {
          const sign = tag < 200 ? -1 : 1
          const end = sign < 0 ? (trays[slot - 1].portCleat ?? -8.76) : 8.76
          u = (sign * width) / 2
          pin = clamp((x - cx - u) / (end - cx - u), 0, 1)
        }
        rig.set([u, s - cs, pin, slot], 4 * i)
        continue
      }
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
    // The room batches already combine props by finish. Allow for cable
    // swing and tray travel, excluding separately transformed templates.
    if (/^(Detail|Caps)/.test(o.name)) partition(o, new T.Vector3(1, 1, 1), 128)
    if (/^Caps/.test(o.name)) {
      // The six floating trays have inset tiles. From below their mortar
      // beds and perimeter coping hide them. Use the same shear as the
      // vertex shader, including in the two reflected views.
      const slots = new Set()
      for (let i = 3; i < rig.length; i += 4) slots.add(rig[i])
      if (!slots.has(0)) {
        const beds = Array.from(slots, (slot) => ({
          slot,
          x: trays[slot - 1].x0,
          z: -trays[slot - 1].s0,
          y: trays[slot - 1].top,
        }))
        const visibleCells = o.onBeforeRender
        o.onBeforeRender = function (renderer, scene, eye) {
          for (const b of beds) {
            if (
              seesCoping(eye.position, b, uniforms.shift.value[b.slot], uniforms.lean.value[b.slot])
            ) {
              o.geometry.setDrawRange(0, Infinity)
              return visibleCells.call(this, renderer, scene, eye)
            }
          }
          o.geometry.setDrawRange(0, 0)
        }
      }
    }
  })
}
const transform = new T.Object3D()
export function pose(room, p, from = null, fraction = 1) {
  swing(room, p)
  mark('Wet footprints')
  resolveDeck(room.deck, p.time)
  mark('Pose')
  const { hall } = room
  if (room.n === 13) hall.userData.leaf.rotation.y = 1.66 * T.MathUtils.smoothstep(p.door, 0, 1.45)
  for (const m of hall.userData.ropes) m.count = 0
  room.trays.forEach((b, i) => {
    if (b.dock) {
      const r = b.rig
      uniforms.shift.value[i + 1].set(r?.dx ?? 0, r?.dz ?? 0, -(r?.ds ?? 0))
      uniforms.lean.value[i + 1].set(b.roll, b.tilt, 1)
      return
    }
    uniforms.shift.value[i + 1].set(b.x - b.x0, b.y - b.top, b.s0 - b.s)
    uniforms.lean.value[i + 1].set(b.roll, b.tilt, 1 / (uniforms.ceiling.value - b.top))
  })
  for (const b of room.blocks) {
    if (b.type === 'rope') {
      if (!b.floats) continue
      let a = b.ends[0]
      for (let i = 0; i <= b.floats.length; i++) {
        const f = b.floats[i] ?? b.ends[1]
        const x = f.x - a.x,
          y = f.y - a.y,
          s = f.s - a.s
        transform.position.set(a.x + x / 2, a.y + y / 2, -a.s - s / 2)
        transform.rotation.set(Math.atan2(y, Math.hypot(x, s)), -Math.atan2(x, s), 0, 'YXZ')
        transform.scale.z = Math.hypot(x, y, s)
        transform.updateMatrix()
        for (const m of hall.userData.ropes)
          if (!m.userData.side) m.setMatrixAt(m.count++, transform.matrix)
        a = f
        if (i === b.floats.length) break
        transform.scale.z = 1
        transform.position.set(f.x, f.y, -f.s)
        transform.rotation.set(f.tilt, f.yaw, 0, 'YXZ')
        transform.updateMatrix()
        for (const m of hall.userData.ropes)
          if (m.userData.side === (i % 6 < 3 ? 1 : -1)) m.setMatrixAt(m.count++, transform.matrix)
      }
    } else if (b.model && !b.floating) {
      b.model.position.set(b.x, b.y, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    } else if (b.model) {
      const h = { ring: 0.62, raft: 0.36, noodle: 0.12 }[b.type]
      b.model.position.set(b.x, b.y - h, -b.s)
      b.model.rotation.set(-b.tilt, 0, b.roll)
    }
  }
  for (const m of hall.userData.ropes) {
    m.instanceMatrix.needsUpdate = true
    // These span the full room and are never frustum culled.
  }
  showDrops(room, p.sea)
  room.trim()
  room.rails(p, 0.5 * camera.projectionMatrix.elements[5] * uniforms.resolution.value.y)
  camera.position.set(p.x, p.y + 1.65, -p.s)
  if (from) {
    const t = 1 - fraction
    camera.position.x += t * (from.x - p.x)
    camera.position.y += t * (from.y - p.y)
    camera.position.z -= t * (from.s - p.s)
  }
  camera.rotation.set(p.pitch, p.yaw, (-p.sway * Math.PI) / 15, 'YXZ')
  if (p.swimming) camera.rotateX(0.022 * Math.sin(2 * Math.PI * p.stroke))
  if (p.sea && p.stare > 5.1) {
    const t = p.sea
    const motion = clamp(t.sample(p.x, p.s, t.v), -2, 2) * (p.stare - 5.1)
    camera.position.y += 0.018 * motion
    camera.rotation.z += 0.009 * motion
  }
  camera.updateMatrixWorld()
  for (const wheel of hall.userData.wheels) wheel.rotation.z = pumpClock(p.time) * 0.72
  hall.updateMatrixWorld()
}
