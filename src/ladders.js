import distant from './rail-lod.json' with { type: 'json' }
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { access, grip } from './swimming.js'
import { platform } from './game.js'

// The Slide Tower has a long basin behind the climb. A maintenance
// return runs along the inside of the existing gallery at the first seat.
function gallery(blocks) {
  for (const side of [-1, 1]) {
    blocks.push(platform({ type: 'service', w: 1.04, l: 40, top: 3.5 }, side * 6.87, 22, 4))
    blocks.push(platform({ type: 'span', w: 5.01, l: 1.05, top: 3.5 }, side * 3.845, 4.6, 4))
  }
}

const steel = new T.MeshStandardMaterial({ metalness: 0.64, roughness: 0.28, vertexColors: true })
const beacon = new T.MeshBasicMaterial({ color: new T.Color(1.45, 0.86, 0.26) })
const axis = new T.Vector3(0, 1, 0)
function returnBend(far) {
  if (!far) return new T.TorusGeometry(0.2, 0.036, 10, 20, Math.PI)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(distant.pos, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(distant.normal, 3))
  geometry.setAttribute(
    'uv',
    new T.BufferAttribute(new Float32Array((distant.pos.length / 3) * 2), 2),
  )
  geometry.setIndex(distant.indices)
  return geometry
}
export function ladderLOD(diameter, far) {
  // At the switch the entire 72 mm handrail is under three pixels.
  return diameter < (far ? 2.8 : 2.4)
}
function ladder(top, far) {
  const metal = [],
    lights = []
  function part(geo, c) {
    const tint = new T.Color(c)
    const rgb = new Float32Array(geo.attributes.position.count * 3)
    for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i)
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3))
    metal.push(geo)
  }
  function tube(a, b, r, c = 0xc8dad7) {
    const delta = b.clone().sub(a)
    const geom = new T.CylinderGeometry(r, r, delta.length(), 12)
    geom.applyQuaternion(new T.Quaternion().setFromUnitVectors(axis, delta.normalize()))
    part(geom.translate(...a.clone().lerp(b, 0.5).toArray()), c)
  }
  const bottom = -top - 0.53
  for (const x of [-0.32, 0.32]) {
    tube(new T.Vector3(x, bottom, 0), new T.Vector3(x, 0.58, 0), 0.036)
    tube(new T.Vector3(x, 0.58, -0.4), new T.Vector3(x, 0, -0.4), 0.036)
    const arc = returnBend(far)
    part(arc.rotateY(-Math.PI / 2).translate(x, 0.58, -0.2), 0xdde6e5)
    part(new T.CylinderGeometry(0.084, 0.097, 0.045, 18).translate(x, 0.024, -0.4), 0x647579)
    tube(new T.Vector3(x, -0.15, 0), new T.Vector3(x, -0.15, -0.27), 0.031, 0x6c8380)
    for (const y of [0.35, 0.54])
      part(new T.CylinderGeometry(0.044, 0.044, 0.038, 12).translate(x, y, 0), 0x253b3b)
    lights.push(new T.CylinderGeometry(0.043, 0.043, 0.16, 12).translate(x, 0.445, 0))
  }
  for (let y = -0.155; y > bottom + 0.06; y -= 0.28) {
    part(new T.BoxGeometry(0.65, 0.046, 0.104).translate(0, y, 0), 0x879a99)
    for (const z of [-0.028, 0, 0.028])
      part(new T.BoxGeometry(0.52, 0.012, 0.014).translate(0, y + 0.025, z), 0x173d41)
    if (y > -0.16) lights.push(new T.BoxGeometry(0.42, 0.024, 0.008).translate(0, y, 0.054))
  }
  const rail = new T.Mesh(mergeGeometries(metal), steel)
  rail.add(new T.Mesh(mergeGeometries(lights), beacon))
  return rail
}

// These colliders also serve the headless fall-and-recovery tests.
export function setupAccess(blocks, n, foundations) {
  if (n === 4) gallery(blocks)
  if (n === 1)
    for (const s of [3.1, 14.2, 26])
      blocks.push(platform({ type: 'rest', w: 1.24, l: 2.12, top: 0.36 }, 8.35, s, n))
  return access(blocks, n, foundations)
}

export function mountLadders(room) {
  const { hall, blocks, n } = room
  if (n === 13) return () => {}
  const rescue = setupAccess(blocks, n, hall.getObjectByName('room').userData.foundations)
  room.access = rescue
  if (!hall.userData.ladders) {
    const batches = new Map()
    const size = rescue.ladders.length
    function instances(geometry, material) {
      const mesh = new T.InstancedMesh(geometry, material, size)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled = false
      hall.add(mesh)
      return mesh
    }
    hall.userData.ladders = rescue.ladders.map(({ b, builtIn }) => {
      const key = builtIn ? 'sleeves' : b.top
      if (!batches.has(key)) {
        if (builtIn) {
          const bands = [-0.32, 0.32].map((x) =>
            new T.CylinderGeometry(0.048, 0.048, 0.16, 12).translate(x, 0.445, 0),
          )
          batches.set(key, { lights: instances(mergeGeometries(bands), beacon) })
        } else {
          const model = ladder(b.top, false)
          batches.set(key, {
            lights: instances(model.children[0].geometry, beacon),
            near: instances(model.geometry, steel),
            far: instances(ladder(b.top, true).geometry, steel),
          })
        }
      }
      return batches.get(key)
    })
    hall.userData.railMeshes = [...batches.values()].flatMap((group) => Object.values(group))
    if (n === 4) {
      const frame = new T.MeshStandardMaterial({ color: 0x69918d, metalness: 0.46 })
      for (const b of blocks.filter((b) => ['service', 'span'].includes(b.type))) {
        const deck = new T.Mesh(new T.BoxGeometry(b.w, 0.18, b.l), frame)
        deck.position.set(b.x, b.top - 0.09, -b.s)
        hall.add(deck)
        if (b.type === 'service')
          for (let s = 3; s < 42; s += 4) {
            const bracket = new T.Mesh(new T.BoxGeometry(2.3, 0.14, 0.12), frame)
            bracket.position.set(Math.sign(b.x) * 7.6, 3.25, -s)
            hall.add(bracket)
          }
      }
    }
  }
  const pose = new T.Object3D()
  const far = new Uint8Array(rescue.ladders.length)
  return (p, focal) => {
    for (const m of hall.userData.railMeshes) m.count = 0
    rescue.ladders.forEach((l, i) => {
      const { x, s, y } = grip(l)
      const group = hall.userData.ladders[i]
      pose.position.set(x, y, -s)
      pose.rotation.set(0, Math.atan2(l.dx, -l.ds), 0)
      pose.updateMatrix()
      group.lights.setMatrixAt(group.lights.count++, pose.matrix)
      if (!group.near) return
      const distance = Math.max(0.01, Math.hypot(x - p.x, s - p.s) - 0.6)
      far[i] = +ladderLOD((0.072 * focal) / distance, far[i])
      const m = far[i] ? group.far : group.near
      m.setMatrixAt(m.count++, pose.matrix)
    })
    for (const m of hall.userData.railMeshes) if (m.count) m.instanceMatrix.needsUpdate = true
  }
}
