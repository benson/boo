// Metres, seconds. s increases into the hall (world -Z). y is foot height.
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const { abs, hypot, sin, cos, max, sign } = Math
const radius = 0.3
// A level jump at full speed covers 4.1 m. Integrate constant acceleration
// with a midpoint step to keep the apex independent of the physics rate.
const airtime = 4.1 / 4
const gravity = (8 * 1.25) / airtime ** 2
const floating = ['rope', 'ring', 'raft', 'noodle']
export function player(s = -4) {
  return {
    x: 0,
    s,
    y: 0.5,
    yaw: 0,
    pitch: 0,
    vy: 0,
    vx: 0,
    vs: 0,
    sway: 0,
    stare: 0,
    grounded: null,
    coyote: 0,
    buffer: 0,
    time: 0,
    death: 0,
    ride: 0,
    steps: 0,
  }
}

export function gazeRate(samples, watching) {
  if (!samples[12 * 4]) return 0
  let coverage = 0
  for (let i = 0; i < 100; i += 4) coverage += samples[i]
  return (coverage / (25 * 255)) * (watching ? 1.75 : 1)
}

export function stare(p, rate, dt) {
  p.stare = clamp(p.stare + dt * (rate || -0.25), 0, 6)
  if (p.stare >= 6) p.death = 0.001
}

export function platform(data, x, s) {
  return {
    ...data,
    x,
    s,
    x0: x,
    y: data.top,
    age: 0,
    away: 0,
    roll: 0,
    tilt: 0,
    drop: 0,
    floating: floating.includes(data.type),
  }
}

// Closest point on a rectangular footprint or annulus to the capsule axis.
function overlaps(b, x, s) {
  const dx = abs(b.x - x),
    ds = abs(b.s - s)
  if (b.type === 'ring') {
    const r = hypot(dx, ds)
    return r <= 0.99 + radius && r >= 0.37 - radius
  }
  return hypot(max(0, dx - b.w / 2), max(0, ds - b.l / 2)) <= radius
}

function height(b, p) {
  return b.y + Math.tan(b.roll) * (p.x - b.x) - Math.tan(b.tilt) * (p.s - b.s)
}

export function wake(time) {
  return max(0, 1 - abs(time - 9) / 3)
}

function updateFloat(b, p, dt) {
  const on = p.grounded === b,
    t = p.time
  // Keep the surface quiet until the final stare warning.
  const rock = clamp((p.stare - 5.1) / 0.9, 0, 1)
  if (b.type === 'rope') {
    b.drop = clamp(b.drop + (on ? 1 : -1) * dt, 0, 0.2)
    b.x = b.x0 + 0.005 * sin(t * 0.46 + b.s) + 0.26 * rock * sin(t * 3 + b.s)
    b.y = b.top - b.drop
    return
  }
  if (on) {
    b.age += dt
    b.away = 0
  } else {
    b.away += dt
    if (b.age < b.sinkDelay || b.away >= b.resurfaceDelay) b.age = 0
  }
  b.drop = clamp(b.drop + (b.age >= b.sinkDelay ? 1.65 : -1) * dt, 0, 1)
  b.y = b.top + 0.006 * sin(0.46 * t + b.s) - b.drop
  const dx = on ? p.x - b.x : 0,
    ds = on ? p.s - b.s : 0
  const scale = b.type === 'noodle' ? 0 : 0.436 / max(1, hypot(dx, ds))
  const follow = 1 - Math.exp(-7 * dt)
  b.roll += (-dx * scale + rock * 0.14 * sin(5 * t) - b.roll) * follow
  b.tilt += (ds * scale + rock * 0.12 * cos(4 * t) - b.tilt) * follow
}

function balance(p, b, side, moving, slow, dt) {
  if (!b || b.w >= 0.4) {
    p.sway *= Math.exp(-8 * dt)
    return
  }
  if (!moving || slow) p.sway *= Math.exp(-(slow ? 4 : 1.3) * dt)
  const direction = sign(p.sway) || sign(sin(b.s)) || 1
  if (moving) p.sway += (direction * (slow ? 0.12 : 0.57) + side * 2.8) * dt
  p.sway = clamp(p.sway, -1, 1)
  p.x += p.sway * 0.18 * dt
  if (abs(p.sway) >= 1) {
    p.x = b.x + sign(p.sway) * (b.w / 2 + radius + 0.01)
    p.coyote = 0
    p.grounded = null
  }
}

export function tick(p, blocks, room, length, keys, dt) {
  p.time += dt
  const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
  const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
  const slow = keys.has('ShiftLeft') || keys.has('ShiftRight')
  const speed = (slow ? 1.6 : 4) / max(1, hypot(side, forward))
  if (p.ride) {
    p.ride += dt
    p.x += (side * 0.78 - p.x) * dt * 6
    p.s += dt * Math.min(19, 6 + 4 * p.ride)
    p.y = 12.5 - max(0, p.s - 20) * 0.45
    p.sway = -p.x
    return
  }
  for (const b of blocks) if (b.floating) updateFloat(b, p, dt)
  if (p.ladder) {
    const b = p.ladder
    p.y += dt * 2.4
    p.x += (b.x - p.x) * dt * 9
    if (p.y >= b.top) {
      p.y = b.top
      p.s = b.s
      p.grounded = b
      p.ladder = null
    }
    return
  }
  let vx = (side * cos(p.yaw) - forward * sin(p.yaw)) * speed
  let vs = (forward * cos(p.yaw) + side * sin(p.yaw)) * speed
  if (p.grounded?.type === 'wet') {
    const drag = Math.pow(0.6, dt * 8)
    vx += (p.vx - vx) * drag
    vs += (p.vs - vs) * drag
  }
  p.vx = vx
  p.vs = vs
  if (p.grounded) {
    p.coyote = 0.08
    p.steps += hypot(vx, vs) * dt
  }
  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = (gravity * airtime) / 2
    p.grounded = null
    p.coyote = p.buffer = 0
  }
  p.buffer -= dt
  p.coyote -= dt
  balance(p, p.grounded, side, side || forward, slow, dt)
  const oldX = p.x,
    oldS = p.s
  p.x += vx * dt
  p.s = max(-5.5, p.s + vs * dt)
  if (p.s < 0.5 || p.s > length - 0.5) p.x = clamp(p.x, -1.6, 1.6)
  p.x = clamp(p.x, -6.3, 7.6)
  for (const b of blocks) {
    if (!overlaps(b, p.x, p.s)) continue
    if (
      ['seat', 'ladder'].includes(b.type) &&
      p.y >= b.base - 0.05 &&
      p.y < b.top - 0.1 &&
      vs > 0 &&
      p.s < b.s
    ) {
      p.ladder = b
      p.grounded = null
      p.vy = 0
      return
    }
    if (
      !b.floating &&
      !['seat', 'ladder'].includes(b.type) &&
      b.top > p.y + 0.04 &&
      p.y + 1.8 > b.top - 0.6
    ) {
      if (!overlaps(b, oldX, p.s)) p.x = oldX
      else p.s = oldS
    }
  }
  if (room === 4 && p.s >= 18 && abs(p.x) < 0.46 && p.y >= 12.4) {
    p.ride = 0.001
    p.yaw = 0
    p.pitch = -0.35
    return
  }
  const before = p.y
  p.y += (p.vy - (gravity * dt) / 2) * dt
  p.vy -= gravity * dt
  let support = null,
    top = -Infinity
  for (const b of blocks) {
    if (!overlaps(b, p.x, p.s)) continue
    const h = height(b, p)
    if (h > top && (p.grounded === b || (before >= h - 0.001 && p.y <= h && p.vy <= 0))) {
      support = b
      top = h
    }
  }
  if (support) {
    if (!p.grounded && support.w < 0.4) {
      p.sway = clamp(
        p.sway + (sign(sin(support.s)) || 1) * Math.min(0.65, p.vy ** 2 / 220),
        -0.95,
        0.95,
      )
    }
    p.y = top
    p.vy = 0
  }
  p.grounded = support
  if (p.y <= -0.05) p.death = 0.001
}
