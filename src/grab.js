import { grip } from './swimming.js'
import { footing, radius } from './cable.js'
import { dt } from './waves.js'

const { hypot, abs, cos, sin, min, max, atan2 } = Math
const clamp = (x) => min(1, max(0, x))
const mix = (a, b, t) => a + (b - a) * t
const ease = (x, a, b) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Signed clearance in the block's local frame, including the shaft's
// rotated landings. The player needs a clear vertical cylinder to dive.
export function clearance(b, x, s) {
  const c = cos(b.angle || 0),
    t = sin(b.angle || 0)
  const u = abs((x - b.x) * c + (s - b.s) * t) - b.w / 2
  const v = abs((s - b.s) * c - (x - b.x) * t) - b.l / 2
  return hypot(max(u, 0), max(v, 0)) + min(0, max(u, v))
}
function obstacles(sea, blocks) {
  // The concrete under the transfer doors ends at deck height.
  const barriers = (sea.access?.masonry ?? []).filter(
    (b) => !(abs(b.x) < 0.01 && (b.s === 0 || abs(b.s - sea.d.length) < 0.01) && b.w <= 4),
  )
  for (const l of sea.access?.ladders ?? []) {
    const { x, s } = grip(l)
    barriers.push({ x, s, w: 0.22 + 0.72 * abs(l.ds), l: 0.22 + 0.72 * abs(l.dx) })
  }
  for (const b of blocks) if (!['towel', 'rope', 'down'].includes(b.type)) barriers.push(b)
  return barriers
}
function water(d, x, s) {
  return d.round ? 15 - hypot(x, s - 16) : min(x - d.left, d.right - x, s, d.length - s)
}
// Choose a corridor once. Never steer the shoulder with the view.
export function corridor(p, sea, blocks) {
  const colliders = obstacles(sea, blocks)
  let best,
    cost = Infinity
  for (let j = 0; j < 80; j++) {
    const angle = -p.yaw + (Math.ceil(j / 2) * (j % 2 ? -1 : 1) * Math.PI) / 40
    const dx = sin(angle),
      ds = cos(angle)
    let edge = 0
    for (let d = 0.06; d < min(12, cost + 1); d += 0.09) {
      const x = p.x + d * dx,
        s = p.s + d * ds
      let free = water(sea.d, x, s)
      for (const rope of sea.cables ?? []) free = min(free, clearance(rope, x, s))
      let hit = false
      for (const b of colliders) {
        if (b.y > p.y + 2.3) continue
        const gap = clearance(b, x, s)
        if (
          gap < 0.3 &&
          (b.y == null || b.y > p.y + 0.12) &&
          !p.swimming &&
          gap < clearance(b, p.x, p.s) - 0.001
        ) {
          hit = true
          break
        }
        free = min(free, gap)
      }
      if (hit) break
      if (free < 0.32) edge = d
      if (free < 0.39 || d < 1.44) continue
      const score = d + 1.7 * (1 - cos(angle + p.yaw)) + 3 * max(0, 0.85 - free)
      if (score < cost) {
        best = { dx, ds, edge, d, free }
        cost = score
      }
      if (free > 0.85 && d >= 1.44) break
    }
  }
  return best
}

function start(p, sea, blocks) {
  const line =
    corridor(p, sea, blocks) ??
    (p.swimming ? { dx: -sin(p.yaw), ds: cos(p.yaw), edge: 0, d: 0.9, free: 0.45 } : null)
  if (!line) return
  return {
    ...line,
    x: p.x,
    s: p.s,
    y: p.y,
    support: p.grounded,
    swim: !!p.swimming,
    reach: 0,
    joints: [],
    rain: [],
    colliders: obstacles(sea, blocks),
    load: 0,
  }
}

// Spring tension is horizontal until the *whole* footprint clears the
// lip. Gravity and tether tension then work against quadratic water drag.
function pull(g, p, sea) {
  const t = g.clock
  if (!g.locked) {
    g.locked = true
    g.pitch = p.pitch
    g.yaw = p.yaw
    g.speed = 0
    g.from = p.y
    g.wait = (1 - g.reach) * 1.25
    p.vy = 0
  }
  const age = max(0, t - g.wait)
  const turn = atan2(-g.dx, g.ds) - g.yaw
  const offset = (p.x - g.x) * g.dx + (p.s - g.s) * g.ds
  const goal = g.swim ? 0 : min(g.d - 0.04, g.edge + 0.78)
  const strain = max(0, goal - offset)
  const tension = ease(age, 0.18, 0.86)
  g.speed += dt * (min(15, 22 * strain) * tension - 6 * g.speed)
  p.vx = p.vs = 0
  if (!g.swim && !g.drop) {
    const delta = min(strain, dt * g.speed)
    p.vx = (delta * g.dx) / dt
    p.vs = (delta * g.ds) / dt
    p.x += delta * g.dx
    p.s += delta * g.ds
  }
  const surface = sea.sample(p.x, p.s)
  let floor = -Infinity
  if (!g.swim) {
    for (const b of g.colliders) {
      if (b.y == null || b.y > g.y + 2.3 || clearance(b, p.x, p.s) > 0.31) continue
      floor = max(
        floor,
        b.y + Math.tan(b.roll || 0) * (p.x - b.x) - Math.tan(b.tilt || 0) * (p.s - b.s),
      )
    }
    if (p.grounded?.floats && clearance(p.grounded, p.x, p.s) < 0.3)
      floor = max(floor, footing(p.grounded, p.s, 'y') + radius)
  }
  if ((g.swim && t >= g.wait) || (!g.swim && floor === -Infinity && offset >= g.edge && age > 0.38))
    g.drop ??= t
  if (g.drop) {
    p.grounded = null
    const wet = clamp((surface - p.y) / 1.7)
    const force = 12 * ease(t - g.drop, 0, 0.68)
    const current = g.swim ? max(-3, min(1, sea.sample(p.x, p.s, sea.v))) : 0
    const slip = p.vy - current
    p.vy += dt * (-9.81 + wet * (11.3 - slip * (2 + 1.4 * abs(slip))) - force)
    const stop = max(sea.sample(p.x, p.s, sea.bed) - 1.01, min(-4.5, g.from - 2.5))
    p.y = max(min(stop, p.y + dt * 0.55), p.y + p.vy * dt)
    if (p.y <= stop) p.vy = 0
    if (p.y <= surface) {
      if (!p.swimming) sea.impact(p.x, p.s, min(10, -p.vy))
      p.swimming = true
      p.air ??= 1
      p.stroke ??= 0
      g.wet ??= t
      p.entering = t - g.wet < 1.45
    }
  } else if (Number.isFinite(floor)) p.y = max(floor, p.y - 0.012)
  // During a swimming catch the eye can drain the surface faster
  // than the player falls. Turn towards the escape cone only once
  // the head has actually sunk into the returning water.
  if (g.swim && g.wet && surface > p.y + 2.24) g.submerged ??= t
  const start = g.swim ? g.submerged : g.wet
  const down = start ? t - start : 0
  p.yaw = g.yaw + atan2(sin(turn), cos(turn)) * ease(age, 0, 1.05)
  p.pitch = mix(g.pitch, -0.88, ease(age, 0, 0.94))
  p.pitch = mix(p.pitch, 1.31, ease(down, 0.14, 1.47))
  const see = ease(down, 1.93, 3.1)
  p.pitch = mix(p.pitch, -1.24, see)
  if (g.eye) {
    const a = atan2(p.x - g.eye.x, g.eye.s - p.s) - p.yaw
    p.yaw += atan2(sin(a), cos(a)) * see
  }
  p.sway = 0.49 * g.speed * ease(age, 0, 1) * (1 - ease(down, 0, 0.9))
  if (start) g.end = start + 4.04
}

// A submerged taper extends through the surface, stops, folds over the
// lip and winds around the torso. Coordinates along and across the reach.
function spine(g, p, sea) {
  const a = g.reach,
    lift = ease(a, 0, 0.62),
    bend = ease(a, 0.6, 1)
  const draw = g.locked ? ease(g.clock - g.wait, 0, 0.42) : 0
  const fall = g.drop ? ease(g.clock - g.drop, g.swim ? 0.32 : 0, 1.27) : 0
  const y = g.locked ? p.y : g.y
  // Once submerged the grip uncoils past the feet. Keep the last
  // sightline to the eye clear as the root draws back behind the lid.
  const release = g.wet ? ease(g.clock - g.wet, 0.76, 2.53) : 0
  const away = g.eye ? atan2(p.x - g.eye.x, p.s - g.eye.s) : atan2(g.dx, g.ds)
  const x = g.x + g.dx * g.d + release * 3.25 * sin(away),
    s = g.s + g.ds * g.d + release * 3.25 * cos(away)
  const along = (p.x - g.x) * g.dx + (p.s - g.s) * g.ds
  const span = g.d - mix(0, along, draw)
  const across = mix(0, (p.x - g.x) * g.ds - (p.s - g.s) * g.dx, draw)
  const wrist = g.swim ? y + 1.35 : y + 1.12
  // The wrist bends away as it dives. The tip remains attached to
  // the waist while the root disappears below the returning cornea.
  const shoulder = mix(min(-3.9, wrist - 3.4), wrist, lift) - 1.63 * fall - 2 * release
  const size = min(0.8, 0.88 * g.free)
  let controls = [
    [0.52, 0.35, min(-9, shoulder - 6), 1.08],
    [0.15, 0.17, min(-2.6, shoulder - 4), 0.96],
    [0, 0, shoulder - 1.95, 0.88],
    [0.07, -0.09, shoulder - 0.76, 0.78],
    [0.02, 0.05, shoulder - 0.21, 0.64],
  ]
  const coil = clamp(bend * 0.82 + 0.18 * draw) * (1 - release)
  const open = 1 - coil
  const base = mix(shoulder, y + (g.swim ? 0.91 : 0.57), bend) - fall * 0.98 - 3.4 * release
  controls.push([-0.26 * span * coil, 0.22 + 0.11 * coil, shoulder + 0.09 - 0.32 * fall, 0.55])
  for (let i = 0; i <= 10; i++) {
    const f = i / 10,
      angle = coil * (0.71 + f * 4.9)
    const ahead = mix(-0.32 * span, -span + 0.53 * cos(angle), ease(f, -0.14, 0.32))
    const hook = 2.55 * f
    controls.push([
      coil * ahead + open * (0.59 * sin(hook) - 0.68 * f),
      coil * (across + 0.54 * sin(angle)) + open * (0.39 + 0.46 * sin(hook)),
      base + open * (0.34 + 0.55 * sin(hook)) + coil * (0.2 - 0.38 * f),
      0.48 - 0.32 * f - 0.14 * f ** 8,
    ])
  }
  // Spread the wrist curvature across several adjacent rings. A kink
  // tighter than the local radius folds the inner wall inside itself.
  for (let pass = 0; pass < 3; pass++) {
    controls = controls.map((pt, i) =>
      i < 3 || i > 9
        ? pt
        : pt.map((x, m) => (controls[i - 1][m] + 2 * x + controls[i + 1][m]) * 0.25),
    )
  }
  // Sample the same cubic centreline for the mesh, wetting and solid.
  let k = 0
  for (let i = 0; i < controls.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const u = j / 4
      const sample = (m) => {
        const A = controls[max(0, i - 1)][m],
          B = controls[i][m],
          C = controls[i + 1][m],
          D = controls[min(controls.length - 1, i + 2)][m]
        return B + 0.5 * u * (C - A + u * (2 * A - 5 * B + 4 * C - D + u * (3 * (B - C) + D - A)))
      }
      const d = sample(0),
        side = sample(1)
      const q = (g.joints[k] ??= { film: 0 })
      const nx = x + d * g.dx + side * g.ds,
        ns = s + d * g.ds - side * g.dx,
        ny = sample(2)
      q.vx = (nx - (q.x ?? nx)) / dt
      q.vs = (ns - (q.s ?? ns)) / dt
      q.vy = (ny - (q.y ?? ny)) / dt
      q.x = nx
      q.s = ns
      q.y = ny
      q.r = max(0.025, size * sample(3))
      k++
    }
  g.joints.at(-1).r = 0.008
  // Weight transmitted through the coil and the captive's feet. Sum
  // exposed distal frusta only. Submerged tissue is neutrally buoyant.
  // The strand bears load as it closes on the torso. The support
  // unloads elastically when the player loses contact.
  let mass = 0,
    gap = Infinity
  if (!g.swim && g.support && !g.drop && !g.cancel) {
    for (let i = 21; i < g.joints.length; i++) {
      const u = g.joints[i - 1],
        v = g.joints[i]
      const len = hypot(v.x - u.x, v.s - u.s, v.y - u.y)
      const exposed = clamp(0.5 + (v.y - sea.sample(v.x, v.s)) / (2 * v.r))
      mass += (1025 * Math.PI * len * (v.r * v.r + u.r * v.r + u.r * u.r) * exposed) / 3
      gap = min(gap, hypot(v.x - p.x, v.s - p.s, max(0, p.y - v.y, v.y - p.y - 1.25)) - v.r)
    }
  }
  const bearing = 1 - ease(gap, 0.21, 0.48)
  const carried = min(1, mass / 600) * bearing
  g.load += (carried - g.load) * (1 - Math.exp(-dt * 9))
}

// Entrained film drains into ballistic threads. Integrate their impacts
// against moving decks before the water surface, in metres and seconds.
function shed(g, sea) {
  const joints = g.joints
  let best = 0
  g.hit = null
  for (let i = 1; i < joints.length; i++) {
    const q = joints[i],
      level = sea.sample(q.x, q.s)
    const h = q.y - q.r - level
    if (abs(h) < q.r * 2 && abs(q.vy) > best) {
      best = abs(q.vy)
      g.hit = q
    }
    if (h < 0) q.film = 1
    else q.film *= Math.exp(-dt * 1.41)
    if (h > 0 && q.film > 0.085 && i % 2 === 0 && g.rain.length < 700) {
      // Drain the exposed rim. Threads inherit the skin's velocity,
      // stretch in free fall and break apart as the film thins.
      const theta = i * 2.399963
      const nx = cos(theta),
        ns = sin(theta)
      const x = q.x + nx * q.r * 1.12,
        s = q.s + ns * q.r * 1.12
      g.rain.push({
        source: i,
        x,
        s,
        y: q.y - 0.1 * q.r,
        vx: q.vx * 0.68 + nx * 0.29,
        vs: q.vs * 0.68 + ns * 0.29,
        vy: min(0, q.vy) - 0.4,
        r: q.film * q.r * 0.045,
        age: 0,
      })
    }
  }
  let k = 0
  for (const d of g.rain) {
    d.age += dt
    d.vy -= 9.81 * dt
    d.x += d.vx * dt
    d.s += d.vs * dt
    d.y += d.vy * dt
    let surface = sea.sample(d.x, d.s)
    for (const b of g.colliders)
      if (b.y > surface && b.y <= g.y + 1 && clearance(b, d.x, d.s) < 0) surface = b.y
    if (d.y <= surface) {
      if (d.r > 0.004) {
        const litres = Math.PI * d.r * d.r * abs(d.vy) * dt * 1000
        const pool = (sea.spill ??= { x: 0, s: 0, v: 0 })
        pool.x += d.x * litres
        pool.s += d.s * litres
        pool.v += litres
      }
      if (d.r > 0.004) sea.impulse(d.x, d.s, 0.1 + 4 * d.r, -min(0.52, d.r * abs(d.vy) * 4))
    } else g.rain[k++] = d
  }
  g.rain.length = k
}

export function advanceGrab(p, sea, blocks) {
  let g = p.grab
  if (p.death && g && !g.locked && g.swim !== !!p.swimming) g = p.grab = null
  if (
    !g &&
    (p.death ||
      ((p.grounded || p.swimming) && p.stare > (p.swimming ? 2.7 : 4.24) && !p.escape && !p.ride))
  ) {
    g = p.grab = start(p, sea, blocks)
  }
  if (!g) return
  if (
    !p.death &&
    !g.cancel &&
    (p.escape || !!p.swimming !== g.swim || (!g.swim && hypot(p.x - g.x, p.s - g.s) > 1.08))
  ) {
    g.cancel = true
    if (!p.swimming) p.stare = min(4.15, p.stare)
  }
  if (g.swim && !p.death) {
    const dx = p.x - g.x,
      ds = p.s - g.s
    const drift = min((dt * 0.64) / (hypot(dx, ds) || 1), 1)
    g.x += dx * drift
    g.s += ds * drift
    g.y += 0.1 * (p.y - g.y)
  }
  if (p.death) {
    g.clock = (g.clock ?? 0) + dt
    if (!g.locked && !g.swim) {
      // Recheck after the warning. Motion on a cable can move the lip.
      const x = g.x + g.dx * g.d - p.x,
        s = g.s + g.ds * g.d - p.s
      const line = corridor({ ...p, yaw: -atan2(x, s) }, sea, blocks)
      // Retain the original shoulder if still clear. A small amount
      // of drift on a rig must not swap the attack to another edge.
      if (line && (abs(x * line.ds - s * line.dx) > 0.38 || hypot(x, s) < g.edge + 0.3))
        Object.assign(g, line, { x: p.x, s: p.s, y: p.y })
    }
    pull(g, p, sea)
    g.reach = min(1, g.reach + dt / 1.25)
  } else {
    const target = g.cancel
      ? 0
      : g.swim
        ? clamp((p.stare - 2.7) / 1.64)
        : clamp((p.stare - 4.24) / 1.76)
    g.reach += max(-dt * 0.62, min(dt * 0.36, target - g.reach))
    if (!g.reach && !g.rain.length) {
      p.grab = null
      return
    }
  }
  spine(g, p, sea)
  shed(g, sea)
}
