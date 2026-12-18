import { Basin, dt } from './waves.js'
import { stepCable, rigCable, strike } from './cable.js'

const { min, max, abs, hypot } = Math
const bound = (v, d) => max(-d, min(v, d))
const masses = { noodle: 14, raft: 140, ring: 88, pad: 425 }
const roofs = [0, 3.88, 4.56, 6.24, 16.6, 4.85, 9.4, 5.26, 17, 6.45, 8.2, 4.85, 17.6]
export function suspended(b, n) {
  return (
    (b.type === 'tile' && b.l < 5 && n !== 2) ||
    ['wet', 'beam', 'bench', 'partition', 'stage', 'wash', 'refuge', 'marker'].includes(b.type)
  )
}
// Captive guides and cable stops, in metres. The vertical allowance
// includes the maximum tilt at the edge of the player's contact footprint.
export function travelLimit(b, n) {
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
    sea.cables = blocks.filter((b) => b.type === 'rope')
    for (const b of sea.cables) rigCable(b)
    sea.edges = blocks.filter(
      (b) => !b.floats && b.top < 1.55 && b.type !== 'barrier' && b.type !== 'towel',
    )
    for (const b of sea.bodies) {
      const mass = masses[b.type] || 420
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
    on = p.grounded === b,
    payload = on ? 72 : 0,
    mass = r.mass + payload
  const w = b.w * 0.39,
    l = b.l * 0.39
  const baseX = b.type === 'pad' ? b.x - r.dx : b.x0,
    baseS = b.type === 'pad' ? b.s - r.ds : b.s0
  let force = 0,
    roll = 0,
    pitch = 0,
    dragX = 0,
    dragS = 0

  const keel =
    b.top -
    ({
      wash: 0.19,
      beam: 0.47,
      bench: 0.42,
      partition: 1.26,
      stage: 0.83,
      marker: 0.345,
      refuge: 0.355,
    }[b.type] ?? 0.39)
  // Four waterplane elements. Static displacement balances the bare hull.
  // Compression changes both lift and drag. Suspended trays only see
  // hydrodynamic forces when a crest actually wets the underside.
  const area = r.hung ? b.w * b.l * 0.23 : max(0.63, b.w * b.l * 0.65)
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
      const wet = r.hung ? max(0, immersion - keel) : max((-r.mass * 9.81) / k, immersion)
      if (r.hung && !wet) continue
      const speed = r.vz + x * r.spin - s * r.pitch
      const lift = (k * wet + damping * (v - speed)) * 0.25
      force += lift
      roll += x * lift
      pitch -= s * lift
      const pressure = bound(h + 0.14 * v, 1) * (r.hung ? 7 : 3)
      dragX += sea.sample(wx, ws, sea.u) * 0.56 - i * pressure
      dragS += sea.sample(wx, ws, sea.w) * 0.56 - j * pressure
    }
  const dx = bound(p.x - b.x, w),
    ds = bound(p.s - b.s, l)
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
  r.vx += (dragX - (r.hung ? f : 10) * r.dx - 2.4 * r.vx) * dt
  r.vs += (dragS - (r.hung ? f : 10) * r.ds - 2.4 * r.vs) * dt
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
  if (abs(r.dz) > r.heave * 0.56) {
    r.dz = bound(r.dz, r.heave * 0.56)
    r.vz *= 0.25
  }
  const limit = r.heave * 0.22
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
  const draft = r.hung ? keel : b.type === 'pad' ? -0.15 : -0.04
  const contact = sea.sample(b.x, b.s) + tide(p.time, b.s) - draft - r.dz + b.drop
  const downward = (b.drop - (r.drop ?? 0)) / dt - r.vz
  r.drop = b.drop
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
  sea.displace(p)
  if (sea.stream) tide = flat
  if (n === 3) {
    for (const x of [-4.35, 4.35])
      for (const s of [12, 26, 41]) {
        // Stratified quadrature over the 48 outlets of each shower rose.
        const j = Math.floor(sea.random() * 48)
        const a = (j * Math.PI) / 24,
          r = 1.74 + 0.054 * Math.cos(j * 3)
        sea.impulse(x + Math.cos(a) * r, s + Math.sin(a) * r, 0.19, -0.28)
      }
  }
  if (p.ride && p.s < 43) sea.impulse(0, p.s, 0.78, -0.24)
  if (!sea.stream && n === 6)
    for (const b of blocks)
      if (b.type === 'pad' && b.rig.lastX != null) {
        const speed = hypot(b.x - b.rig.lastX, b.s - b.rig.lastS) / dt
        sea.impulse(b.x, b.s, 0.66, -min(3, speed) * 0.019)
      }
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
  for (const b of sea.cables) stepCable(b, p, sea)
  for (const b of sea.bodies) {
    if (b.type === 'pad') {
      b.rig.lastX = b.x
      b.rig.lastS = b.s
    }
    body(b, p, sea, tide)
  }
  if (!sea.stream) breaks(sea, p, tide)
}

export function land(p, b, v) {
  const sea = p.sea
  if (!sea || v < 1) return
  if (b.floats) return strike(b, p, v)
  const energy = min(1, v / 5)
  if (b.rig) {
    const r = b.rig
    r.vz -= ((energy * 72 * v) / (r.mass + 72)) * 0.26
    r.vx += 0.049 * p.vx * energy
    r.vs += 0.049 * p.vs * energy
  }
  if (b.top < 1.5 && (!sea.stream || (b.rig && !b.rig.hung))) {
    const s = b.s - bound(b.l * 0.5, 1.2)
    sea.impact(p.x, s, energy * (b.floating || b.type === 'pad' ? 2.6 : 0.88))
  }
}
