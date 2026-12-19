// A lane section is strung between fixed fairleads on the transfer decks.
// Floats are captive on the wire at 1/6 m pitch. Only transverse modes
// are free. The common tension responds to the full stretched arc length.
import { dt } from './waves.js'
export const pitch = 1 / 6,
  radius = 0.18
const dry = 1.05,
  g = 9.81,
  rx = 0.096,
  ry = 0.1728
const { min, max, abs, sqrt } = Math
// Elliptic cylinder, with both tapered ends integrated into effective length.
const litres = 1000 * rx * ry * (0.12 + (0.036 * (1 + 0.062 / rx + (0.062 / rx) ** 2)) / 3)
export function displaced(level) {
  const z = max(-1, min(1, level / ry))
  return litres * (Math.acos(-z) + z * sqrt(1 - z * z))
}
let rest = 0
for (let i = 0; i < 30; i++) rest += (displaced(-rest) - dry) * 0.024

// Pre-tension before the first wet step. Starting every float at its
// isolated equilibrium snaps both ends up to the raised fairleads.
const profiles = new Map()
function unloaded(count) {
  if (!profiles.has(count)) {
    const y = new Float64Array(count).fill(rest)
    // Relax the static cable balance in still water. Same axial tension,
    // end half-links and Archimedes force as the time integration.
    for (let k = 0; k < 350; k++) {
      let extra = 0
      for (let i = 0; i <= count; i++) {
        const l = i && i < count ? pitch : pitch / 2
        extra += Math.hypot(l, (y[i] ?? 0.17) - (y[i - 1] ?? 0.17)) - l
      }
      const tension = 650 + (16000 * extra) / (count * pitch)
      for (let i = 0; i < count; i++) {
        const slope = (j) => {
          const h = (y[j] ?? 0.17) - y[i]
          return h / Math.hypot(h, y[j] === undefined ? pitch / 2 : pitch)
        }
        const force = tension * (slope(i + 1) + slope(i - 1)) + g * (displaced(-y[i]) - dry)
        y[i] += force / ((4 * tension) / pitch + 350)
      }
    }
    profiles.set(count, y)
  }
  return profiles.get(count)
}
export function rigCable(b) {
  const count = Math.round(b.l / pitch)
  const initial = unloaded(count)
  b.floats = Array.from({ length: count }, (_, i) => ({
    x: b.x0,
    s: b.s0 + (i + 0.5 - count / 2) * pitch,
    y: initial[i],
    vx: 0,
    vy: 0,
    wet: displaced(-initial[i]),
    tilt: 0,
    yaw: 0,
  }))
  b.y = rest + radius
  b.load = 0
}
export function footing(b, s, key) {
  const t = max(0, min(b.floats.length - 1, (s - b.s0 + b.l / 2) / pitch - 0.5))
  const i = Math.floor(t),
    a = b.floats[i],
    c = b.floats[i + 1] || a
  return a[key] + (c[key] - a[key]) * (t - i)
}
export function strike(b, p, speed) {
  // Knees absorb most of a normal jumping landing. Beyond leg travel
  // transmit the residual velocity directly to the wire as an impulse.
  b.load = 72 * max(0.16 * speed, 0.9 * sqrt(max(0, speed * speed - 5.4 ** 2)))
  b.strike = p.s
}

export function stepCable(b, p, sea) {
  b.stepped = p.time
  const list = b.floats,
    n = list.length,
    on = p.grounded === b
  const oldX = on ? footing(b, p.s, 'x') : 0
  let weight = 0,
    impact = 0
  for (const f of list) {
    f.oldY = f.y
    f.level = sea.sample(f.x, f.s)
    f.bed = sea.sample(f.x, f.s, sea.bed)
    f.up = sea.sample(f.x, f.s, sea.v)
    f.across = sea.sample(f.x, f.s, sea.u)
    f.share = on ? max(0, 1 - abs(f.s - p.s) / 0.48) : 0
    f.hit = b.load ? max(0, 1 - abs(f.s - b.strike) / 0.54) : 0
    weight += f.share
    impact += f.hit
  }
  const steps = 5,
    h = dt / steps
  for (let k = 0; k < steps; k++) {
    let extension = 0
    for (let i = 0; i <= n; i++) {
      const a = list[i - 1],
        c = list[i]
      const dx = (c?.x ?? b.x0) - (a?.x ?? b.x0),
        dy = (c?.y ?? 0.17) - (a?.y ?? 0.17)
      const l = a && c ? pitch : pitch / 2
      const len = sqrt(l * l + dx * dx + dy * dy)
      extension += len - l
      const x = dx / len,
        y = dy / len
      if (a) {
        a.tx += x
        a.ty += y
      }
      if (c) {
        c.tx = -x
        c.ty = -y
      }
    }
    const tension = 650 + (16000 * extension) / b.l
    for (const f of list) {
      const extra = p.grab?.support === b ? 130 * p.grab.load : 0
      const load = ((72 + extra) * f.share) / (weight || 1)
      f.wet = displaced(f.level - f.y)
      // Includes entrained water accelerating with each float, and
      // partially submerged projected area for cross-flow drag.
      const wet = min(1, f.wet / 4)
      const mass = dry + 0.5 + f.wet * 0.72
      const ux = f.across - f.vx,
        uy = f.up - f.vy
      const kick = (b.load * f.hit) / (impact || 1)
      f.vx += (h * (tension * f.tx + ux * (4 + wet * (9 + 26 * abs(ux))))) / mass
      f.vy +=
        (h *
          (tension * f.ty +
            g * (f.wet - dry - load) +
            uy * (5 + wet * (13 + 16 * abs(uy))) -
            kick / dt)) /
        (mass + load)
      f.x += h * f.vx
      f.y += h * f.vy
      // Unilateral contact when the back actually breaks through.
      if (f.y < f.bed + radius) {
        f.y = f.bed + radius
        f.vy = max(0, f.vy)
      }
    }
  }
  b.load = 0
  for (let i = 0; i < n; i++) {
    const f = list[i],
      a = list[i - 1],
      c = list[i + 1]
    const span = (a && c ? 2 : 1.5) * pitch
    f.tilt = Math.atan2((c?.y ?? 0.17) - (a?.y ?? 0.17), span)
    f.yaw = Math.atan2((a?.x ?? b.x0) - (c?.x ?? b.x0), span)
  }
  if (on) p.x += footing(b, p.s, 'x') - oldX
  b.x = footing(b, b.s, 'x')
  b.y = footing(b, b.s, 'y') + radius
}
