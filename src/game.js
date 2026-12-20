import { helm } from './trim.js'
import { footing, radius as floatRadius } from './cable.js'
import { paddle, plunge } from './swimming.js'
import { solve, land } from './buoyancy.js'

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
    crossing: 0,
    steps: 0,
  }
}

export function spawn(n) {
  const p = player(n === 1 ? -4 : -2)
  if (n === 8) Object.assign(p, { y: 12.1, s: 2.55, yaw: -1.76, pitch: -0.27 })
  if (n === 12) Object.assign(p, { y: 11.35, pitch: -0.34 })
  if (n === 13) Object.assign(p, { door: 0, fade: 0 })
  return p
}

// Retry at the authored berth. Never save the instantaneous motion
// of the hull, the timing of a hazard, active stare or drowning.
export function retryPoint(n, ground) {
  if (!ground) return
  if (n === 2 && ground.type === 'tile' && (ground.s0 ?? ground.s) === 53)
    return { s: 53, x: ground.x0 ?? ground.x, y: ground.top, crossing: 25 }
  if (n === 8 && ground.type === 'ledge' && Math.abs(ground.angle - Math.PI) < 0.01)
    return { s: ground.s, x: ground.x, y: ground.top, yaw: 1.73 }
}

export function atExit(p, n, length) {
  if (n === 13) return p.fade >= 2
  if (n === 8) return p.s < -1 && p.grounded?.type === 'threshold' && p.y < 1
  return p.s >= length + (p.ride ? 0 : 2)
}

export function gazeRate(samples, watching) {
  if (samples[12 * 4] < 22) return 0
  let coverage = 0
  for (let i = 0; i < 100; i += 4) coverage += samples[i]
  // A distant eye can occupy just a few samples. A clear centre is
  // decisive, but a faint sliver in the fog should accumulate slowly.
  const centre = clamp((samples[48] - 22) / 80, 0, 1)
  const area = coverage / (25 * 255)
  const resolved = clamp((area - 0.021) / 0.065, 0, 1)
  return (0.93 * centre * resolved + 0.07 * area) * (watching ? 1.06 : 1)
}

export function stare(p, rate, dt, room = 1) {
  // Keep effects and sound on the original six-unit scale.
  if (room === 13) return
  const limit = room >= 9 ? 18.5 : 19
  const previous = p.stare
  // A deliberate dive trades a slower pursuit clock for finite air and
  // actual collision with the approaching mesh. Treading still draws it.
  const gain = p.swimming
    ? p.panicRate * (p.diving ? 0.31 : 1)
    : rate && !p.escape
      ? (Math.min(limit / 18.1, rate) * 6) / limit
      : -0.25
  p.stare = clamp(previous + dt * gain, 0, 6)
  // Start a single, real-time blink on recognition. Looking away
  // shouldn't reverse a half-closed lid or retrigger it on a short glance.
  if (previous < 3.8 && p.stare >= 3.8 && p.blinkAt == null) p.blinkAt = p.time
  if (p.stare < 1.5) p.blinkAt = undefined
  // Exact critically damped step. A glance away changes the meter at
  // once, but the shelf and its pressure front carry on before reversing.
  const omega = 2.2
  const error = (p.tide ?? previous) - p.stare
  const velocity = p.tideVelocity ?? 0
  const c = velocity + omega * error
  const decay = Math.exp(-omega * dt)
  p.tide = p.stare + (error + c * dt) * decay
  p.tideVelocity = (velocity - omega * c * dt) * decay
  if (p.stare >= 6) p.death = 0.001
}

// Integrate the patrol clock on physics ticks so the water solver sees
// smooth motion even when several ticks run between renders. Coast to
// 8% of cruising speed, then resume from the same point on the route.
export function advancePatrol(p, room, dt) {
  if (room !== 13) helm(p, room, dt)
  if (room === 2 || room === 6 || room === 12) {
    if (!p.crossing && p.s <= 2.5) return
    p.crossing += dt
  }
  const brake = clamp((p.tide ?? p.stare) / 1.4, 0, 1)
  p.driftDelay = (p.driftDelay ?? 0) + dt * 0.92 * brake * brake * (3 - 2 * brake)
}

// The visible steel aprons and their collision share one measurement.
// Deck extensions grow only toward the crossing. Locker caps overhang both ways.
export function platform(data, x, s, room) {
  const endDeck = data.type === 'tile' && ((room === 2 && s > 100) || (room === 5 && s > 37))
  const lip = endDeck ? 0.58 : data.type === 'bank' ? 0.19 : 0
  if (endDeck) s -= lip / 2
  return {
    ...data,
    lip,
    l: data.l + lip * (endDeck ? 1 : 2),
    x,
    s,
    x0: x,
    s0: s,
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
  if (b.floats)
    return (
      hypot(max(0, abs(footing(b, s, 'x') - x) - 0.096), max(0, abs(b.s - s) - b.l / 2)) <= radius
    )
  const a = b.angle || 0
  const dx = abs((b.x - x) * cos(a) + (b.s - s) * sin(a))
  const ds = abs((b.s - s) * cos(a) - (b.x - x) * sin(a))
  if (b.type === 'ring') {
    const r = hypot(dx, ds)
    return r <= 0.99 + radius && r >= 0.37 - radius
  }
  return hypot(max(0, dx - b.w / 2), max(0, ds - b.l / 2)) <= radius
}

function height(b, p) {
  if (b.floats) return footing(b, p.s, 'y') + floatRadius
  return b.y + Math.tan(b.roll) * (p.x - b.x) - Math.tan(b.tilt) * (p.s - b.s)
}

export function wake(time) {
  return max(0, 1 - abs(time - 9) / 3)
}

function updateFloat(b, p, dt) {
  const on = p.grounded === b
  if (b.type === 'rope') return
  if (on) {
    b.age += dt
    b.away = 0
  } else {
    b.away += dt
    if (b.age < b.sinkDelay || b.away >= b.resurfaceDelay) b.age = 0
  }
  b.drop = clamp(b.drop + (b.age >= b.sinkDelay ? 1.65 : -1) * dt, 0, 1)
}

// Integrate a smooth slowdown into a three-second stall at the passing wake.
export function pumpClock(t) {
  const ease = (u) => {
    const x = clamp(u, 0, 1)
    return x * x * x * (1 - x / 2) + Math.max(0, u - 1)
  }
  return t - ease(t - 7) + ease(t - 11)
}

// The swell runs toward the entrance. Its amplitude builds over the last
// pair of ledges. The wave machine in surface.js follows the same cycle.
export function crest(time, s) {
  const envelope = clamp((s - 3) / 3, 0, 1) * clamp((43 - s) / 3, 0, 1)
  const amplitude = 0.5 + 0.28 * clamp((s - 33) / 5, 0, 1)
  return envelope * amplitude * max(0, cos(((time + s / 8) * Math.PI) / 4)) ** 4
}

export function machinery(b, p, dt) {
  const on = p.grounded === b
  if (b.type === 'board') {
    const phase = (p.time * Math.PI) / 3 - b.phase
    b.roll = 0.095 * sin(phase)
    b.tilt = 0.061 * cos(phase)
  } else if (b.type === 'pad') {
    const a = pumpClock(p.time) * 0.72 + b.phase
    const x = 2.12 * sin(a) + (b.rig?.dx ?? 0),
      s = b.s0 - 3.1 * cos(a) + (b.rig?.ds ?? 0)
    if (on) {
      p.x += x - b.x
      p.s += s - b.s
    }
    b.x = x
    b.s = s
    b.y = b.top + (b.rig?.dz ?? 0)
  } else if (b.type === 'grille') {
    if (on || b.age) b.age += dt
    b.drop = clamp((b.age - 0.88) * 2.2, 0, 1.34)
    b.y = b.top - b.drop
  } else if (b.type === 'bank') {
    b.roll += ((on ? clamp((b.x - p.x) * 0.53, -0.36, 0.36) : 0) - b.roll) * (1 - Math.exp(-5 * dt))
  }
}

function balance(p, b, side, moving, slow, dt) {
  if (!b || b.w >= 0.4) {
    p.sway *= Math.exp(-8 * dt)
    return
  }
  if (!moving || slow) p.sway *= Math.exp(-(slow ? 4 : 1.3) * dt)
  const direction = sign(p.sway) || sign(sin(b.s)) || 1
  if (moving) p.sway += (direction * (slow ? 0.12 : b.floats ? 0.32 : 0.57) + side * 2.8) * dt
  p.sway = clamp(p.sway, -1, 1)
  p.x += p.sway * 0.18 * dt
  if (abs(p.sway) >= 1) {
    p.x = b.x + sign(p.sway) * (b.w / 2 + radius + 0.01)
    p.coyote = 0
    p.grounded = null
  }
}

const still = () => 0
export function tick(p, blocks, room, length, keys, dt) {
  p.time += dt
  if (!p.swimming && p.air != null) p.air = Math.min(1, p.air + dt / 4)
  advancePatrol(p, room, dt)
  if (p.hunt && !p.swimming) {
    p.hunt.weight -= dt / 12
    if (p.hunt.weight <= 0) delete p.hunt
  }
  const side = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
  const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'))
  const slow = keys.has('ShiftLeft') || keys.has('ShiftRight')
  const speed = (slow ? 1.6 : 4) / max(1, hypot(side, forward))
  if (p.ride) {
    solve(p, blocks, room, length, still)
    p.ride += dt
    p.x += (side * 0.78 - p.x) * dt * 6
    // Water brakes at the glass sleeve before the exit sluice.
    const brake = clamp((p.s - 33) / 12, 0, 1)
    p.s += dt * (Math.min(19, 6 + 4 * p.ride) - 14.5 * brake * brake * (3 - 2 * brake))
    p.y = 12.5 - max(0, p.s - 20) * 0.45
    p.sway = -p.x
    return
  }
  for (const b of blocks) {
    if (b.floating) updateFloat(b, p, dt)
    else if (room >= 5) machinery(b, p, dt)
  }
  if (room !== 13 || p.sea?.stream) solve(p, blocks, room, length, room === 10 ? crest : still)
  if (p.swimming || p.escape) {
    const dive = keys.has('ControlLeft') || keys.has('ControlRight') || keys.has('KeyC')
    const vertical = +keys.has('Space') - Number(dive)
    const thrust = forward * cos(p.pitch)
    const rise = vertical || forward * sin(p.pitch)
    const norm = max(1, hypot(side, thrust, rise))
    return paddle(
      p,
      blocks,
      room,
      (side * cos(p.yaw) - thrust * sin(p.yaw)) / norm,
      (thrust * cos(p.yaw) + side * sin(p.yaw)) / norm,
      room === 10 && !p.sea.stream ? crest(p.time, p.s) : 0,
      dt,
      rise / norm,
    )
  }
  if (p.ladder) {
    const b = p.ladder
    if (b.type === 'down') {
      p.x += (b.x - p.x) * dt * 10
      p.s += (b.s + 0.45 - p.s) * dt * 9
      p.y -= dt * 2.1
      if (p.y <= b.base) {
        p.y = b.base
        p.grounded = blocks.find((o) => o.type === 'stage' && abs(o.s - b.s) < 1.2)
        p.ladder = null
      }
      return
    }
    p.y += dt * 2.4
    p.x += (b.x - p.x) * dt * 9
    if (p.y >= b.y) {
      p.y = b.y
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
  if (room === 13) {
    p.x = clamp(p.x, -2.44, 2.68)
    p.s = clamp(p.s, -3.45, 8.1)
    if (p.door || (p.s > 6.3 && abs(p.x) < 1.1)) p.door += dt
    if (p.door < 1.25 || abs(p.x) > 0.56) p.s = Math.min(p.s, 7.42)
    // Walking straight through used to end before the breach began.
    // A crossing commits the ending, even if the player steps back.
    if (p.s >= 8) p.crossed = true
    if ((p.crossed && p.door >= 11) || p.door >= 30) p.fade += dt
  } else if (room === 8) {
    if (p.s < 2 && abs(p.x) < 2.35 && (p.y >= 11.76 || p.y < 3.6)) {
      p.x = clamp(p.x, -2.04, 2.04)
      p.s = max(-4.55, p.s)
    } else {
      const scale = 14.59 / max(14.59, hypot(p.x, p.s - 16))
      p.x *= scale
      p.s = 16 + (p.s - 16) * scale
    }
  } else {
    if (p.s < 0.5 || p.s > length - 0.5) p.x = clamp(p.x, -1.6, 1.6)
    p.x = clamp(p.x, room === 4 ? -7.6 : -6.3, room === 1 ? 8.44 : 7.6)
  }
  for (const b of blocks) {
    if (!overlaps(b, p.x, p.s)) continue
    if (b.type === 'down') {
      if (p.grounded?.type === 'board' && vs > 0 && p.s >= b.s - 0.32 && abs(p.x - b.x) < 0.55) {
        p.ladder = b
        p.grounded = null
        p.vy = 0
        return
      }
      continue
    }
    if (
      ['seat', 'ladder'].includes(b.type) &&
      p.y >= b.base + (b.dock && b.base > 1 ? b.y - b.top : 0) - 0.08 &&
      p.y < b.y - 0.1 &&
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
      b !== p.grounded &&
      !['seat', 'ladder'].includes(b.type) &&
      (b.dock ? b.y : b.top) > p.y + 0.04 &&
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
    if (b.type === 'down') continue
    const h = height(b, p)
    // A rising or tilted float can sweep through a falling foot between
    // ticks. Compare the previous contact pair in its own coordinates.
    const prior = b.dock
      ? h + (b.previousY ?? b.y) - b.y
      : b.floats
        ? footing(b, oldS, b.stepped === p.time ? 'oldY' : 'y') + floatRadius
        : h
    if (
      h > top &&
      (p.grounded === b ||
        (p.grounded && (b.type === 'towel' || b.type === 'beam') && abs(before - h) < 0.04) ||
        (before >= prior - 0.001 && p.y <= h && p.vy <= 0))
    ) {
      support = b
      top = h
    }
  }
  // A missed shaft jump cannot skip a whole revolution by landing
  // on the exit directly under the starting balcony.
  if (room === 8 && support && p.vy < -10) p.death = 0.001
  if (support) {
    if (!p.grounded && support.w < 0.4) {
      p.sway = clamp(
        p.sway + (sign(sin(support.s)) || 1) * Math.min(0.65, p.vy ** 2 / 220),
        -0.95,
        0.95,
      )
    }
    if (!p.grounded) land(p, support, -p.vy)
    p.y = top
    p.vy = 0
  }
  p.grounded = support
  if (
    room !== 13 &&
    ((!support || support.floats ? p.y <= p.sea.sample(p.x, p.s) : p.y <= -0.05) ||
      (room === 10 && p.y <= (p.sea.stream ? p.sea.sample(p.x, p.s) : crest(p.time, p.s))))
  )
    plunge(p)
}
