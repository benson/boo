// A lane section is strung between moving fairleads on the transfer decks.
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
export function rigCable(b, blocks = []) {
  b.ends = [-1, 1].map((side) => {
    const s = b.s0 + (side * b.l) / 2
    const deck = blocks.find(
      (d) =>
        d.dock && Math.abs(d.x0 - b.x0) < d.w / 2 && Math.abs(d.s0 - s - (side * d.l) / 2) < 0.01,
    )
    return { deck, x: b.x0, s, y: 0.17, s0: s }
  })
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
    oldY: initial[i],
    level: 0,
    bed: -300,
  }))
  // Keep the five internal tension/drag substeps in contiguous binary64
  // storage. Only publish once to the objects shared with rendering and
  // collision. Slots zero and n+1 are the two fairleads.
  const a = () => new Float64Array(count + 2)
  b.chain = {
    x: a(),
    y: a(),
    vx: a(),
    vy: a(),
    tx: a(),
    ty: a(),
    mass: a(),
    bed: a(),
    up: a(),
    across: a(),
    level: a(),
    share: a(),
    hit: a(),
  }
  b.y = rest + radius
  b.load = 0
}
export function footing(b, s, key) {
  const t = max(
    0,
    min(
      b.floats.length - 1,
      ((s - b.ends[0].s) * b.floats.length) / (b.ends[1].s - b.ends[0].s) - 0.5,
    ),
  )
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
  const { x, y, vx, vy, tx, ty, mass, bed, up, across, level, share, hit } = b.chain
  let weight = 0,
    impact = 0
  for (let k = 0; k < 2; k++) {
    const e = b.ends[k],
      d = e.deck
    if (d) {
      e.x = b.x0 + d.x - d.x0
      e.s = e.s0 + d.s - d.s0
      e.y = 0.17 + d.y - d.top + d.roll * (b.x0 - d.x0) - d.tilt * (e.s0 - d.s0)
    }
    x[k * (n + 1)] = e.x
    y[k * (n + 1)] = e.y
  }
  const spacing = (b.ends[1].s - b.ends[0].s) / n
  for (let i = 1; i <= n; i++) {
    const f = list[i - 1]
    x[i] = f.x
    f.s = b.ends[0].s + (i - 0.5) * spacing
    f.oldY = y[i] = f.y
    vx[i] = f.vx
    vy[i] = f.vy
    level[i] = f.level = sea.sample(f.x, f.s)
    bed[i] = f.bed = sea.sample(f.x, f.s, sea.bed)
    up[i] = sea.sample(f.x, f.s, sea.v)
    across[i] = sea.sample(f.x, f.s, sea.u)
    share[i] = on ? max(0, 1 - abs(f.s - p.s) / 0.48) : 0
    hit[i] = b.load ? max(0, 1 - abs(f.s - b.strike) / 0.54) : 0
    weight += share[i]
    impact += hit[i]
  }
  const steps = 5,
    h = dt / steps
  const extra = p.grab?.support === b ? 130 * p.grab.load : 0
  for (let k = 0; k < steps; k++) {
    let extension = 0
    for (let i = 0; i <= n; i++) {
      const dx = x[i + 1] - x[i],
        dy = y[i + 1] - y[i]
      const l = i && i < n ? spacing : spacing / 2
      const len = sqrt(l * l + dx * dx + dy * dy)
      extension += len - (i && i < n ? pitch : pitch / 2)
      const u = dx / len,
        v = dy / len
      if (i) {
        tx[i] += u
        ty[i] += v
      }
      tx[i + 1] = -u
      ty[i + 1] = -v
    }
    const tension = max(0, 650 + (16000 * extension) / b.l)
    for (let i = 1; i <= n; i++) {
      const load = ((72 + extra) * share[i]) / (weight || 1)
      mass[i] = displaced(level[i] - y[i])
      const wet = min(1, mass[i] / 4)
      const inertia = dry + 0.5 + mass[i] * 0.72
      const ux = across[i] - vx[i],
        uy = up[i] - vy[i]
      const kick = (b.load * hit[i]) / (impact || 1)
      vx[i] += (h * (tension * tx[i] + ux * (4 + wet * (9 + 26 * abs(ux))))) / inertia
      vy[i] +=
        (h *
          (tension * ty[i] +
            g * (mass[i] - dry - load) +
            uy * (5 + wet * (13 + 16 * abs(uy))) -
            kick / dt)) /
        (inertia + load)
      x[i] += h * vx[i]
      y[i] += h * vy[i]
      if (y[i] < bed[i] + radius) {
        y[i] = bed[i] + radius
        vy[i] = max(0, vy[i])
      }
    }
  }
  b.load = 0
  for (let i = 1; i <= n; i++) {
    const f = list[i - 1]
    f.x = x[i]
    f.y = y[i]
    f.vx = vx[i]
    f.vy = vy[i]
    f.wet = mass[i]
    const span = (i > 1 && i < n ? 2 : 1.5) * spacing
    f.tilt = Math.atan2(y[i + 1] - y[i - 1], span)
    f.yaw = Math.atan2(x[i - 1] - x[i + 1], span)
  }
  if (on) p.x += footing(b, p.s, 'x') - oldX
  b.x = footing(b, b.s, 'x')
  b.y = footing(b, b.s, 'y') + radius
}
