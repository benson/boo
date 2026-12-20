import { advanceGrab } from './grab.js'
import { thickness } from './boundaries.js'
import { Basin, dt } from './waves.js'
import { stepCable, rigCable, strike } from './cable.js'

const { min, max, abs, hypot } = Math
const bound = (v, d) => max(-d, min(v, d))
const masses = { noodle: 14, raft: 140, ring: 88, pad: 425 }
const roofs = [0, 3.88, 4.56, 6.24, 16.6, 4.85, 9.4, 5.26, 17, 6.45, 8.2, 4.85, 17.6]
export function suspended(b, n) {
  if (b.dock) return false
  return (
    (b.type === 'tile' && b.l < 5 && n !== 2) ||
    ['wet', 'beam', 'bench', 'partition', 'stage', 'wash', 'refuge', 'marker'].includes(b.type)
  )
}
// Captive guides and cable stops, in metres. The vertical allowance
// includes the maximum tilt at the edge of the player's contact footprint.
export function travelLimit(b, n) {
  if (b.dock && n === 2) return [0.083, 0.28]
  if (b.dock) return n === 4 ? [0.052, 0.094] : [0.083, 0.16]
  if (suspended(b, n)) return [0.092, 0.044]
  // Cable contact is sampled locally. Reserve the entire normal draft
  // through to the swim transition for route planning.
  if (b.type === 'rope') return [0.32, 0.32]
  if (b.floating || b.type === 'pad') return [0.089, 0.11]
  return [0, 0]
}
export function basinFor(p, n, length, blocks) {
  if (!p.sea) {
    const sea = new Basin(n, length)
    Object.defineProperty(p, 'sea', { value: sea })
    sea.bodies = blocks.filter((b) => suspended(b, n) || masses[b.type])
    // The tower's eight standing surfaces share one metacentric frame.
    // The other docks have one passenger deck per pair of floats.
    const boats = blocks
      .filter((b) => b.waterplane)
      .map((deck) => {
        const [x, s, w, l, draft, beam, top] = deck.waterplane
        return {
          dock: deck.dock,
          members: blocks.filter((b) => b.dock === deck.dock),
          type: 'pontoon',
          floating: true,
          beam,
          draft,
          area: 2 * beam * l,
          top,
          x,
          s,
          w,
          l,
          x0: x,
          s0: s,
          y: top,
          roll: 0,
          tilt: 0,
          drop: 0,
        }
      })
    sea.bodies.push(...boats)
    sea.cables = blocks.filter((b) => b.type === 'rope')
    for (const b of sea.cables) rigCable(b, blocks)
    sea.edges = blocks.filter(
      (b) => !b.dock && !b.floats && b.top < 1.55 && b.type !== 'barrier' && b.type !== 'towel',
    )
    sea.edges.push(...boats)
    for (const b of sea.bodies) {
      const mass = b.dock ? 1000 * b.area * b.draft : masses[b.type] || 420
      const [travel, heave] = travelLimit(b, n)
      b.rig = {
        mass,
        travel,
        heave,
        hung: suspended(b, n),
        length: roofs[n] - b.top,
        dx: 0,
        ds: 0,
        dz: 0,
        vx: 0,
        vs: 0,
        vz: 0,
        spin: 0,
        pitch: 0,
        contact: 0,
        stress: 0,
      }
      if (b.dock) {
        b.rig.ix = ((b.w - b.beam) / 2) ** 2
        b.rig.is = b.l ** 2 / 12
        b.rig.cx = b.x
        b.rig.cs = b.s
        for (const m of b.members) m.rig = b.rig
      }
    }
  }
  return p.sea
}
function contacts(sea) {
  const list = sea.bodies
  for (let i = 0; i < list.length; i++) {
    const a = list[i],
      r = a.rig
    const { left, right, length } = sea.d
    r.vx += dt * 90 * (max(0, left - a.x + a.w / 2) - max(0, a.x + a.w / 2 - right))
    r.vs += dt * 90 * (max(0, a.l / 2 - a.s) - max(0, a.s + a.l / 2 - length))
    for (let j = 0; j < i; j++) {
      const b = list[j]
      if (abs(a.y - b.y) > 0.5) continue
      const x = a.x - b.x,
        s = a.s - b.s
      const px = (a.w + b.w) / 2 - abs(x),
        ps = (a.l + b.l) / 2 - abs(s)
      if (min(px, ps) <= 0) continue
      const axis = px < ps ? 'vx' : 'vs',
        sign = (px < ps ? x : s) < 0 ? -1 : 1
      const q = b.rig
      const f =
        (max(0, 110 * min(px, ps) - 8 * sign * (r[axis] - q[axis])) * sign * dt) / (r.mass + q.mass)
      r[axis] += f * q.mass
      q[axis] -= f * r.mass
    }
  }
}

function body(b, p, sea, tide) {
  const r = b.rig,
    on = p.grounded?.rig === r,
    payload = on ? 72 : 0,
    mass = r.mass + payload
  // Sample over each log, never in the open channel between them.
  const w = b.dock ? (b.w - b.beam) / 2 : b.w * 0.39,
    l = b.dock ? b.l / Math.sqrt(12) : b.l * 0.39
  const baseX = b.type === 'pad' ? b.x - r.dx : b.x0,
    baseS = b.type === 'pad' ? b.s - r.ds : b.s0
  let force = 0,
    roll = 0,
    pitch = 0,
    dragX = 0,
    dragS = 0

  const keel = b.top - thickness(b)
  // Four waterplane elements. Static displacement balances the bare hull.
  // Compression changes both lift and drag. Suspended trays only see
  // hydrodynamic forces when a crest actually wets the underside.
  const area = b.area ?? (r.hung ? b.w * b.l * 0.23 : max(0.63, b.w * b.l * 0.65))
  const k = 9810 * area
  const damping = 1.46 * Math.sqrt(k * mass)
  for (let i = -1; i <= 1; i += 2)
    for (let j = -1; j <= 1; j += 2) {
      const x = i * w,
        s = j * l,
        wx = baseX + r.dx + x,
        ws = baseS + r.ds + s
      const h = sea.sample(wx, ws) + tide(p.time, ws)
      const v = sea.sample(wx, ws, sea.v)
      const height = r.dz + x * b.roll - s * b.tilt
      const immersion = h - height
      const wet = b.dock
        ? max(-b.draft, min(b.top, immersion))
        : r.hung
          ? max(0, immersion - keel)
          : max((-r.mass * 9.81) / k, immersion)
      if (r.hung && !wet) continue
      const speed = r.vz + x * r.spin - s * r.pitch
      const coupling = b.dock ? min(1, (b.draft + wet) / b.draft) : 1
      const lift = (k * wet + coupling * damping * (v - speed)) * 0.25
      force += lift
      roll += x * lift
      pitch -= s * lift
      const pressure = bound(h + 0.14 * v, 1) * (r.hung ? 7 : 3)
      dragX += sea.sample(wx, ws, sea.u) * 0.56 - i * pressure
      dragS += sea.sample(wx, ws, sea.w) * 0.56 - j * pressure
    }
  const dx = bound(p.x - b.x, b.dock ? b.w / 2 : w),
    ds = bound(p.s - b.s, b.dock ? b.l / 2 : l)
  const grip = p.grab
  const load = grip?.support?.rig === r ? grip.load : 0
  if (load) {
    // About 600 litres of exposed tissue bearing on the near lip.
    const normal = load * 600 * 9.81
    force -= normal
    roll -= normal * grip.dx * w
    pitch += normal * grip.ds * l
    dragX += (grip.dx * normal * 0.13) / mass
    dragS += (grip.ds * normal * 0.13) / mass
  }
  const g = 9.81 * payload
  force -= g
  roll -= dx * g
  pitch += ds * g
  if (r.hung) {
    // Elastic stretch and equal-length pendulum restoring torque.
    force -= r.dz * 84000 + r.vz * 9300
    roll -= (b.roll * 34000 + r.spin * 5200) * w * w
    pitch -= (b.tilt * 34000 + r.pitch * 5200) * l * l
  }
  const f = 9.81 / max(0.8, r.length)
  // The bridles hang slack for the first third of travel, then stretch.
  const tension = b.dock
    ? 47 * max(0, 1 - (0.33 * r.travel) / max(0.001, hypot(r.dx, r.ds)))
    : r.hung
      ? f
      : 10
  r.vx += (dragX - tension * r.dx - 2.4 * r.vx) * dt
  r.vs += (dragS - tension * r.ds - 2.4 * r.vs) * dt
  r.vz += (force / mass) * dt
  r.spin += (roll / (mass * max(0.06, w * w))) * dt
  r.pitch += (pitch / (mass * max(0.06, l * l))) * dt
  // Compliance at the cable stops removes rebound energy.
  r.dx += r.vx * dt
  r.ds += r.vs * dt
  const size = hypot(r.dx, r.ds)
  if (size > r.travel) {
    r.dx *= r.travel / size
    r.ds *= r.travel / size
    r.vx *= 0.36
    r.vs *= 0.36
  }
  r.dz += r.vz * dt
  const allowance = r.heave + (p.death ? 0.34 * load : 0)
  // The lap pontoons need more upward scope on the long pool seiche.
  const trim = b.dock && sea.n === 2 ? 0.16 : r.heave
  const limit = (trim + allowance - r.heave) * 0.22
  const stop = allowance - 2 * limit
  if (abs(r.dz) > stop) {
    r.dz = bound(r.dz, stop)
    r.vz *= 0.25
  }
  b.roll = bound(b.roll + r.spin * dt, Math.atan(limit / (b.w * 0.5 + 0.3)))
  b.tilt = bound(b.tilt + r.pitch * dt, Math.atan(limit / (b.l * 0.5 + 0.3)))
  r.spin = bound(r.spin, 1.2)
  r.pitch = bound(r.pitch, 1.2)
  if (abs(Math.tan(b.roll)) * (b.w * 0.5 + 0.3) >= limit - 1e-6) r.spin = 0
  if (abs(Math.tan(b.tilt)) * (b.l * 0.5 + 0.3) >= limit - 1e-6) r.pitch = 0
  const nextX = baseX + r.dx,
    nextS = baseS + r.ds
  if (on) {
    p.x += nextX - b.x
    p.s += nextS - b.s
  }
  b.x = nextX
  b.s = nextS
  b.y = b.top + r.dz - b.drop
  r.stress = hypot(r.vx, r.vs) + abs(r.vz) * 0.3
  // Quantize small changes and debounce the creak at a reversal.
  if (sea.time >= (r.nextSound || 0) && abs(b.roll - (r.creak || 0)) > 0.002) {
    r.creak = b.roll
    r.nextSound = sea.time + 0.38
  }
  if (b.dock) {
    for (const m of b.members) {
      m.previousY = m.y
      m.x = m.x0 + r.dx
      m.s = m.s0 + r.ds
      m.roll = b.roll
      m.tilt = b.tilt
      m.y = m.top + r.dz + (m.x0 - b.x0) * b.roll - (m.s0 - b.s0) * b.tilt
    }
    // The GPU sweep integrates both waterplanes. The offline basin has
    // only impulse inputs, so return the swept volume at the hulls there.
    if (!sea.stream && abs(r.vz) > 0.005)
      for (const sign of [-1, 1]) sea.impulse(b.x + sign * w, b.s, 0.52, -dt * r.vz * b.area * 0.25)
    return
  }
  const draft = r.hung ? keel : b.type === 'pad' ? -0.15 : -0.04
  const contact = sea.sample(b.x, b.s) + tide(p.time, b.s) - draft - r.dz + b.drop
  const downward = (b.drop - (r.drop ?? 0)) / dt - r.vz
  r.drop = b.drop
  if (b.type === 'pad') return // Coupled by the swept pontoons, no central impact.
  if (!sea.stream && contact > 0 && r.contact <= 0 && downward > 0.12)
    sea.impact(b.x, b.s, downward)
  else if (!sea.stream && contact > 0 && abs(downward) > 0.06)
    sea.impulse(b.x, b.s, 0.44, -dt * downward * 0.35)
  r.contact = contact
}

function breaks(sea, p, tide) {
  sea.walls(tide)
  for (const b of sea.edges) {
    for (let side = -1; side <= 1; side += 2)
      for (let axis = 0; axis < 2; axis++) {
        const dx = axis ? side : 0,
          ds = axis ? 0 : side
        const x = b.x + dx * b.w * 0.5,
          s = b.s + ds * b.l * 0.5
        const h = sea.sample(x, s) + tide(p.time, s)
        const v = sea.sample(x, s, sea.v) + (tide(p.time, s) - tide(p.time - dt, s)) / dt
        if (h > b.y - 0.44 && v > 0.42) sea.splash(x, s, h + 0.05, v * 1.45, dx, ds)
      }
  }
}

const flat = () => 0
export function solve(p, blocks, n, length, tide) {
  const sea = basinFor(p, n, length, blocks)
  if (p.time + p.death < sea.time + dt - 1e-6) return
  advanceGrab(p, sea, blocks)
  sea.displace(p)
  if (sea.stream) tide = flat
  // The fountain jets enter the surface grid directly, outside the
  // limited transient impact queue.
  if (p.ride && p.s < 43) sea.impulse(0, p.s, 0.78, -0.24)
  // Keep the wave pool's timed breaker as the route hazard. Feed the
  // edge wash back into the free field as it overtops each low tray.
  if (!sea.stream && n === 10)
    for (const b of sea.bodies)
      if (b.type === 'wash') {
        const z = tide(p.time, b.s)
        if (z > b.y) sea.impulse(b.x, b.s - b.l * 0.5, 0.46, (z - tide(p.time - dt, b.s)) * 4)
      }
  sea.step(tide)
  contacts(sea)
  for (const b of sea.bodies) body(b, p, sea, tide)
  // Set the wire endpoints after their fairleads have moved this tick.
  for (const b of sea.cables) stepCable(b, p, sea)
  if (!sea.stream) breaks(sea, p, tide)
}

export function land(p, b, v) {
  const sea = p.sea
  if (!sea || v < 1) return
  if (b.floats) return strike(b, p, v)
  const energy = min(1, v / 5)
  if (b.rig) {
    const r = b.rig
    const impulse = ((energy * 72 * v) / (r.mass + 72)) * (b.dock ? 0.53 : 0.26)
    r.vz -= impulse
    if (b.dock) {
      const dx = p.x - r.cx - r.dx,
        ds = p.s - r.cs - r.ds
      r.spin -= (impulse * dx) / r.ix
      r.pitch += (impulse * ds) / r.is
    }
    r.vx += 0.049 * p.vx * energy
    r.vs += 0.049 * p.vs * energy
  }
  if (!b.dock && b.type !== 'pad' && b.top < 1.5 && (!sea.stream || (b.rig && !b.rig.hung))) {
    const s = b.s - bound(b.l * 0.5, 1.2)
    sea.impact(p.x, s, energy * (b.floating ? 2.6 : 0.88))
  }
}
