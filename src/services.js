import * as T from 'three'
import { rooms } from './sounds.js'
import { domain, dt } from './waves.js'

// All positions in pool metres (+s is -Z). Supply and return share one
// pump. Resolve its ports against the exported foundation footprints.
export function services(n, length, ceiling, access, blocks, emitters) {
  if (n === 13) return null
  const d = domain(n, length),
    L = d.length
  const vents = [],
    ports = [],
    leaks = []
  const clear = (x, s, r = 0.08) =>
    s > 0 &&
    s < L &&
    x > d.left &&
    x < d.right &&
    (!d.round || Math.hypot(x, s - 16) < 14.8) &&
    !access.masonry.some((b) => Math.abs(x - b.x) < r + b.w / 2 && Math.abs(s - b.s) < r + b.l / 2)
  const drip = (x, s, y, kind) => {
    if (
      !clear(x, s, 0.23) ||
      blocks.some(
        (b) =>
          b.top < y && Math.abs(x - b.x) < 0.18 + b.w / 2 && Math.abs(s - b.s) < 0.18 + b.l / 2,
      )
    )
      return
    leaks.push({ x, s, y, kind })
  }
  const vent = (x, s, y, u, v) => vents.push({ x, s, y, u, v })
  const pair = (x, s, u, v, gap) => {
    const end = { x: x - v * gap, s: s + u * gap, u, v }
    if (![end, { x, s }].every((p) => clear(p.x + 0.36 * u, p.s + 0.36 * v))) return
    ports.push({ x, s, u, v, flow: 0.005 }, { ...end, flow: -0.005 })
  }
  if (n === 1) {
    // Lower lips of the ceiling pipe unions and the six existing
    // louvred returns in scene.py, across from the arcade.
    for (let j = 0; j < 6; j++) {
      const s = ((j + 0.5) * 16) / 3
      drip(5.26, s - 1.73, 3.413, 'pipe')
      drip(-5.5, s + 1.83, 3.413, 'pipe')
      vent(8.5, s, 3.31, 1, 0)
      pair(8.78, s - 0.85, -1, 0, -1.7)
    }
    pair(4.46, 0.18, 0, 1, 1.32)
    pair(-4.46, L - 0.18, 0, -1, 1.32)
  } else if (d.round) {
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5,
        u = Math.cos(a),
        v = Math.sin(a)
      pair(15 * u, 16 + 15 * v, -u, -v, 1)
      vent(9 * u, 16 + 9 * v, ceiling, -u, -v)
    }
  } else {
    const pitch = L / Math.ceil(L / 8)
    for (let s = pitch * 0.5; s < L; s += pitch)
      for (const side of [-1, 1]) {
        const x = side * (d.right - 1.24)
        vent(x, s, ceiling, -side, 0.32 * side)
        // Keep away from buttresses. Try the other side of each bay
        // if the outlet would open into masonry.
        // On service galleries the water stops at the plinth faces,
        // several metres before the room shell.
        const start = ports.length
        for (const offset of [-0.86, 0.86, -1.68, 1.68]) {
          const station = s + offset
          const surface = access.masonry
            .filter((b) => side * b.x > 0 && Math.abs(station - b.s) < b.l * 0.5 - 0.19)
            .sort((a, b) => side * (a.x - b.x) + (b.w - a.w) / 2)[0]
          if (!surface) continue
          const x = surface.x - side * surface.w * 0.5
          const gap = station < surface.s ? -1.11 : 1.11
          if (Math.abs(station - gap - surface.s) + 0.31 > surface.l / 2) continue
          pair(x, station, -side, 0, side * gap)
          if (ports.length > start) break
        }
      }
  }
  if (n >= 5 && n <= 7) {
    const bays = n === 6 ? 6 : 7
    for (let i = 0; i < bays; i++)
      for (const side of [-1, 1])
        drip(side * 3.03, ((i + 0.5) * L) / bays + 0.045, ceiling - 0.75, 'pipe')
  }
  for (let i = 0; i < emitters.length; i += 13) {
    const [x, y, z] = emitters.slice(i, i + 3)
    if (
      y > ceiling - 1.6 &&
      y < ceiling &&
      Math.abs(emitters[i + 4]) + Math.abs(emitters[i + 7]) < 0.1
    )
      drip(x, -z, y, 'fixture')
  }
  for (let s = 2.12; s < L; s += 5.37) drip(s % 2 < 1 ? 1.9 : -2.1, s, ceiling, 'ceiling')
  return { vents, ports, leaks, interval: rooms[n].dripEvery }
}

// Supply diffusers and slotted waterline fittings share their transforms
// with the forcing raster. Batches are built only once per loaded hall.
export function mountServices(room, ceiling) {
  const { hall, n, length, blocks, access } = room
  if (n === 13) return
  const layout = (room.services = services(
    n,
    length,
    ceiling,
    access,
    blocks,
    hall.getObjectByName('room').userData.emitters,
  ))
  if (hall.userData.services) return
  hall.userData.services = true
  const parts = [],
    m = new T.Object3D()
  function box(x, y, s, w, h, l, angle, color) {
    m.position.set(x, y, -s)
    m.scale.set(w, h, l)
    m.rotation.y = angle
    m.updateMatrix()
    parts.push([m.matrix.clone(), new T.Color(color)])
  }
  if (n !== 1)
    for (const { x, s, y, u, v } of layout.vents) {
      const a = Math.atan2(v, u)
      box(x, y - 0.03, s, 0.39, 0.07, 1.51, a, 0x203336)
      for (let k = -3; k <= 3; k++)
        box(
          x + 0.053 * k * Math.cos(a),
          y - 0.084,
          s + 0.053 * k * Math.sin(a),
          0.018,
          0.047,
          1.46,
          a,
          0x939f9b,
        )
    }
  for (const { x, s, u, v, flow } of layout.ports) {
    const a = Math.atan2(v, u),
      h = flow > 0 ? -0.14 : 0.023,
      l = flow > 0 ? 0.21 : 0.54
    box(x + 0.014 * u, h, s + 0.014 * v, 0.044, 0.18, l, a, 0x142129)
    for (const side of [-1, 1])
      box(x + 0.037 * u, h + side * 0.09, s + 0.037 * v, 0.05, 0.018, l + 0.04, a, 0x879291)
    for (let i = 0; i <= Math.round(l / 0.041); i++) {
      const t = l * (i / Math.round(l / 0.041) - 0.5)
      box(x + 0.045 * u - v * t, h, s + 0.045 * v + u * t, 0.024, 0.166, 0.012, a, 0x748784)
    }
  }
  // Maintenance lights over the two end-wall pump bays. The diffuser
  // area and radiance are the same in the light list and the mirror.
  if (n === 1)
    for (const sign of [1, -1]) {
      const x = sign * 5.73,
        s = sign > 0 ? 0.18 : length - 0.18,
        h = 0.68
      box(x, h, s + 0.042 * sign, 0.75, 0.225, 0.095, 0, 0x243033)
      box(x, h + 0.126, s + 0.107 * sign, 0.79, 0.028, 0.22, 0, 0x526362)
      const face = s + 0.168 * sign
      const lens = new T.Mesh(
        new T.BoxGeometry(0.68, 0.16, 0.028),
        new T.MeshBasicMaterial({ color: new T.Color(11.4, 18.2, 19.2) }),
      )
      lens.position.set(x, h, -face)
      hall.add(lens)
      for (let i = -3; i <= 3; i++)
        box(x + i * 0.096, h, s + 0.196 * sign, 0.011, 0.19, 0.023, 0, 0x384247)
      hall
        .getObjectByName('room')
        .userData.emitters.push(
          x,
          h,
          -face - 0.015 * sign,
          0.34,
          0,
          0,
          0,
          0.08 * sign,
          0,
          0.594,
          0.948,
          1,
          30.72,
        )
      // Frosted return lens under the hood throws light down the tile.
      const underside = new T.Mesh(new T.BoxGeometry(0.68, 0.018, 0.128), lens.material)
      underside.position.set(x, h - 0.086, -s - 0.105 * sign)
      hall.add(underside)
      hall
        .getObjectByName('room')
        .userData.emitters.push(
          x,
          h - 0.096,
          -s - 0.105 * sign,
          0.34,
          0,
          0,
          0,
          0,
          -0.064,
          0.594,
          0.948,
          1,
          24.58,
        )
    }
  const fittings = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshStandardMaterial({ roughness: 0.38, metalness: 0.42 }),
    parts.length,
  )
  parts.forEach(([matrix, color], i) => {
    fittings.setMatrixAt(i, matrix)
    fittings.setColorAt(i, color)
  })
  hall.add(fittings)
}

export function installServices(sea, layout) {
  if (!layout || sea.services) return
  let seed = sea.n * 971
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  // A few active condensation sites per room. Independent renewal
  // clocks spread the impacts in time. Don't consume the spray RNG.
  const sites = Array.from(
    { length: Math.min(6, layout.leaks.length) },
    (_, i) =>
      layout.leaks[Math.floor((i * layout.leaks.length) / Math.min(6, layout.leaks.length))],
  )
  const drops = []
  const clocks = sites.map((l, i) => ({
    ...l,
    next: 0.78 + i * layout.interval * 0.69 + rand() * 0.45,
  }))
  sea.services = {
    ...layout,
    drops,
    step() {
      for (const site of clocks)
        if (sea.time >= site.next) {
          site.next += layout.interval * sites.length * (0.48 + 1.04 * rand())
          drops.push({ x: site.x, s: site.s, y: site.y, vy: 0, r: 0.0026 + 0.0016 * rand() })
        }
      for (let i = drops.length - 1; i >= 0; i--) {
        const q = drops[i]
        // Quadratic air drag on a falling droplet.
        q.vy += dt * (-9.81 - (0.00021 * q.vy * Math.abs(q.vy)) / q.r)
        q.y += dt * q.vy
        if (q.y <= sea.sample(q.x, q.s)) {
          const momentum = ((4 * Math.PI) / 3) * q.r ** 3 * -q.vy
          // Spread the impulse over a resolved cell footprint. The short
          // wave solver gets the same impact at its finer resolution.
          sea.impulse(q.x, q.s, 0.084, (-momentum / 0.084 ** 3) * 10)
          if (sea.stream) sea.impacts.push(q)
          sea.lastDrip = { ...q, time: sea.time }
          drops.splice(i, 1)
        }
      }
    },
  }
}
const bead = new T.Object3D()
export function showDrops(room, sea) {
  if (!sea?.services) return
  const { hall } = room
  if (!hall.userData.beads) {
    const beads = new T.InstancedMesh(
      new T.SphereGeometry(1, 10, 8),
      new T.MeshStandardMaterial({ color: 0xc8e7ed, roughness: 0.045, metalness: 0.72 }),
      32,
    )
    beads.frustumCulled = false
    hall.userData.beads = beads
    hall.add(beads)
  }
  const beads = hall.userData.beads
  beads.count = 0
  for (const q of sea.services.drops) {
    bead.position.set(q.x, q.y, -q.s)
    // Finite exposure over a 1/300 s shutter.
    bead.scale.set(q.r, q.r - q.vy / 600, q.r)
    bead.updateMatrix()
    beads.setMatrixAt(beads.count++, bead.matrix)
  }
  beads.instanceMatrix.needsUpdate = true
}
