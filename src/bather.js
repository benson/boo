// Horizontal sections in metres about the clavicle pivot of the 1.32x
// Bather (art/kit/afterhours.py). Each row ends one elliptical slice.
// The hand-off to the vertical film grid uses the same silhouette.
const sections = [
  [-0.35, 0.274, 0.122],
  [-0.14, 0.265, 0.125],
  [-0.064, 0.236, 0.11],
  [-0.01, 0.173, 0.091],
  [0.042, 0.084, 0.069],
  [0.075, 0.073, 0.093],
  [0.125, 0.102, 0.124],
  [0.18, 0.121, 0.145],
  [0.235, 0.137, 0.149],
  [0.295, 0.142, 0.14],
  [0.35, 0.131, 0.119],
  [0.392, 0.102, 0.084],
  [0.418, 0.061, 0.051],
  [0.43, 0.027, 0.024],
]
export const slices = sections.slice(1).map(([top, w, l], i) => {
  const [bottom, r, d] = sections[i]
  const a = (w + r) / 2,
    b = (l + d) / 2
  return { bottom, top, a, b, area: Math.PI * a * b }
})

const clamp = (t) => Math.max(0, Math.min(1, t))
const ease = (t) => clamp(t) ** 2 * (3 - 2 * clamp(t))
const rows = 40,
  lanes = 32,
  dz = 0.012
export const filmSize = [lanes, rows]

// Downhill finite-volume film on vertical meridians. The creature's
// top-down film grid cannot resolve an overhanging brow or vertical face.
// Exchange water only at the moving contact line. At each face the very
// same volume is removed from the donor and deposited on the next row.
function drain(body, sea, dt) {
  const { film, vy, y } = body
  let carried = 0
  for (let i = 0; i < lanes; i++) {
    const angle = (2 * Math.PI * (i + 0.5)) / lanes
    const level = sea.sample(
      body.x + 0.13 * Math.sin(angle + body.yaw),
      body.s - 0.13 * Math.cos(angle + body.yaw),
    )
    let incoming = 0
    for (let j = rows - 1; j >= 0; j--) {
      const cell = j * lanes + i
      const z = (j + 0.5) * dz - 0.05
      if (y + z <= level) {
        film[cell] = 0
        incoming = 0
        continue
      }
      const area = body.area[cell]
      const exposed = clamp((y + z - level) / dz)
      // A rising strip draws liquid out of the bath as it crosses.
      const lift = exposed - clamp((y + z - level - vy * dt) / dz)
      const wet = film[cell] + Math.max(0, lift) * Math.min(0.003, Math.max(0, vy) * 0.002)
      const tangent = Math.min(1, Math.sqrt(Math.max(0, 1 - (z / 0.43) ** 4)))
      const u = Math.sqrt(2 * 9.81 * (dz * tangent + wet))
      const out = wet * area * Math.min(0.85, (u * dt) / dz)
      film[cell] = wet + (incoming - out) / area
      carried += film[cell] * area
      incoming = out
    }
  }
  return carried
}

export class Bather {
  constructor(x, s, yaw, level, rise = 0.76) {
    Object.assign(this, { x, s, yaw, level, rise, age: 0, vy: 0, stop: null, done: false })
    this.y = level - 0.64
    this.film = new Float32Array(rows * lanes)
    this.area = this.film.map((_, i) => {
      const z = (Math.floor(i / lanes) + 0.5) * dz - 0.05
      const { a, b } = slices.find((q) => q.top >= z)
      const angle = (2 * Math.PI * ((i % lanes) + 0.5)) / lanes
      return ((2 * Math.PI * dz) / lanes) * Math.hypot(a * Math.cos(angle), b * Math.sin(angle))
    })
    this.pose = { y: this.y, water: 0 }
  }
  withdraw(startled = true) {
    if (this.stop) return
    this.stop = { age: this.age, y: this.y, vy: this.vy, duration: startled ? 0.32 : 0.4 }
  }
  step(sea, dt) {
    if (this.done) return null
    const from = this.pose
    if (this.age >= this.rise + 0.24) this.withdraw(false)
    this.age += dt
    const rest = this.level - 0.64
    if (this.stop) {
      const { age, y, vy, duration } = this.stop
      const t = clamp((this.age - age) / duration)
      // Cubic Hermite reversal retains the incoming velocity even if
      // noticed part-way up. Settle beneath the surface at zero speed.
      this.y = rest + (y - rest) * (1 - ease(t)) + vy * duration * t * (1 - t) ** 2
      this.done = t >= 1
    } else this.y = rest + 0.62 * ease(this.age / this.rise)
    this.vy = (this.y - from.y) / dt
    const line = sea.sample(this.x, this.s) - this.y
    const slice = slices.find((q) => line >= q.bottom && line < q.top)
    this.section = slice
    this.radius = slice ? Math.sqrt(slice.a * slice.b) : 0
    this.pose = { y: this.y, water: drain(this, sea, dt) }
    return { body: this, from, to: this.pose, radius: this.radius, vy: this.vy }
  }
}

// Project each immersed cross section onto the free surface. The vertical
// mode spreads with depth (a Gaussian approximation to exp(-k*depth)).
// Normalising on the receiving grid keeps the integral equal to the
// immersed litres, even at low quality. Rising submerged slices concentrate
// pressure above the crown and draw water from the sides. Subtract the
// liquid carried out on the skin until it drains back into the bath.
// At 3.3 cm minimum grid spacing the projection fits a 100² tile.
// Keep it independent of the packed moving-boundary mask. A cable can
// then move through this water without losing its own velocity or draft.
export const side = 100
export function sweepBather({ body, from, to }, grid) {
  const { x, s, level, yaw } = body,
    { nx, ns, dx, ds, left } = grid
  const ix = (x - left) / dx - 0.5,
    iz = s / ds - 0.5
  const i0 = Math.max(0, Math.floor(ix - 1.55 / dx)),
    i1 = Math.min(nx, Math.ceil(ix + 1.55 / dx) + 1)
  const j0 = Math.max(0, Math.floor(iz - 1.55 / ds)),
    j1 = Math.min(ns, Math.ceil(iz + 1.55 / ds) + 1)
  const width = i1 - i0,
    height = j1 - j0,
    N = width * height
  if (width > side - 4 || height > side - 4) throw Error('Water grid exceeds bather tile')
  if (!body.work)
    body.work = {
      tile: new Float32Array(side * side * 2),
      change: new Float64Array(side * side),
      occupancy: new Float32Array(side * side),
      weights: new Float32Array(side * side),
    }
  const { change, occupancy, weights, tile } = body.work
  change.fill(0)
  occupancy.fill(0)
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  function add(a, b, depth, volume, solid) {
    const spread = (0.65 * depth) ** 2 + (0.55 * Math.max(dx, ds)) ** 2
    const u = 0.5 / (spread + a * a * 0.25),
      v = 0.5 / (spread + b * b * 0.25)
    let sum = 0
    for (let j = j0, k = 0; j < j1; j++)
      for (let i = i0; i < i1; i++, k++) {
        const X = (i - ix) * dx,
          S = (j - iz) * ds
        const d = u * (X * cos + S * sin) ** 2 + v * (S * cos - X * sin) ** 2
        weights[k] = d > 12 ? 0 : Math.exp(-d)
        sum += weights[k]
      }
    const height = volume / (sum * dx * ds)
    for (let k = 0; k < N; k++) {
      change[k] += height * weights[k]
      if (solid) occupancy[k] += height * weights[k]
    }
  }
  for (const pose of [from, to]) {
    const sign = pose === to ? 1 : -1
    for (const { a, b, area, top, bottom } of slices) {
      const h = Math.min(top, level - pose.y) - bottom
      if (h > 0) add(a, b, level - pose.y - bottom - h / 2, sign * h * area, pose === to)
    }
    if (pose.water) add(0.14, 0.14, 0, -sign * pose.water, false)
  }
  tile.fill(0)
  for (let j = 0, k = 0; j < height; j++)
    for (let i = 0; i < width; i++, k++) {
      const dst = 2 * ((j + 2) * side + i + 2)
      tile[dst] = change[k]
      tile[dst + 1] = occupancy[k]
    }
  return { tile, width, height, i0, j0 }
}
