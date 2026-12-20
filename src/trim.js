import { spectrum, lengths, resolution, reverse } from './sea-state.js'

// Exact critically damped response for constant helm force over one tick.
// omega = sqrt(stiffness / effective mass), including entrained water.
function spring(state, key, target, omega, dt) {
  const rate = 'v' + key
  const error = state[key] - target,
    v = state[rate] ?? 0
  const c = v + omega * error,
    e = Math.exp(-dt * omega)
  state[key] = target + (error + c * dt) * e
  state[rate] = (v - c * omega * dt) * e
}
export function helm(p, n, dt) {
  const a = (p.keel ??= { x: 0, s: 0, ahead: 0, side: 0, yaw: 0, roll: 0, pitch: 0 })
  const t = p.time + n * 1.4
  const rise = Math.min(1, (p.tide ?? p.stare) / 1.6)
  const sign = n % 2 ? -1 : 1
  const turn = sign * Math.sin(0.208 * t)
  // Turn into the next bend before the centre of mass follows it.
  spring(a, 'yaw', 0.145 * turn, 0.81, dt)
  spring(a, 'roll', sign * 0.064 * Math.cos(0.208 * t), 0.54, dt)
  spring(
    a,
    'pitch',
    0.065 *
      Math.min(1, Math.max(0, p.tideVelocity ?? 0) * 4) *
      Math.min(1, Math.max(0, 4.5 - (p.tide ?? 0))),
    0.78,
    dt,
  )
  const speed = 0.158 * rise * rise * (3 - 2 * rise)
  spring(a, 'side', speed * 2.5 * a.yaw - 0.058 * a.x, 0.88, dt)
  spring(a, 'ahead', speed * (0.72 + 0.28 * Math.cos(0.245 * t)) - 0.058 * a.s, 0.62, dt)
  a.x += a.side * dt
  a.s += a.ahead * dt
}

// Evaluate just the gravity modes coherent across the head. Same complex
// coefficients and dispersion as the FFT, integrated over a Gaussian
// waterplane. Apply the frequency response of a damped hydrostatic spring
// directly, so no readback, transient on room entry or render-rate bias.
let modes
function loadModes() {
  const data = spectrum(),
    dk = (2 * Math.PI) / lengths[0]
  const waves = []
  for (let j = -15; j <= 15; j++)
    for (let i = -15; i <= 15; i++) {
      const k = Math.hypot(i, j) * dk
      if (!k || k > 0.45) continue
      const index = 4 * (reverse(j) * resolution + reverse(i))
      const omega = Math.sqrt(9.81 * k),
        ratio = omega / 0.79
      const a = 1 - ratio * ratio,
        b = 1.32 * ratio
      const area = (2 * Math.exp(-0.5 * (k * 8) ** 2)) / (a * a + b * b)
      const re = data[index],
        im = data[index + 1]
      waves.push({
        x: i * dk,
        z: j * dk,
        omega,
        re: area * (re * a - im * b),
        im: area * (im * a + re * b),
      })
    }
  return waves
}
export function swellAt(x, z, time, out = {}) {
  let y = 0,
    slope = 0,
    bank = 0
  modes ??= loadModes()
  for (const w of modes) {
    const theta = x * w.x + z * w.z - time * w.omega
    const c = Math.cos(theta),
      s = Math.sin(theta)
    y += w.re * c - w.im * s
    const d = -w.re * s - w.im * c
    slope += d * w.z
    bank += d * w.x
  }
  return Object.assign(out, { y, slope, bank })
}
const wave = {}
export function surfacePose(model, p) {
  const t = Math.max(0, p.door - 1)
  const lift = 1 - (1 + 0.36 * t) * Math.exp(-0.36 * t)
  const phase = 0.61 * t
  const x = 3 - 17 * lift + 4.3 * Math.sin(0.222 * t) * lift
  const z = -90 + lift * 3.7 * Math.cos(0.19 * t)
  const w = swellAt(x, z, p.time, wave)
  const facing = (p.heading ??= { angle: 0, time: 0 })
  const target = Math.atan2((p.x ?? 0) - x, -(p.s ?? 8) - z)
  if (t > facing.time) {
    spring(facing, 'angle', target, 0.7, t - facing.time)
    facing.time = t
  }
  model.position.set(
    x,
    -26 + 42 * lift + w.y + lift * (1.22 * Math.sin(phase) + 0.54 * Math.cos(t * 0.235)),
    z,
  )
  model.rotation.set(
    -0.56 + 0.076 * Math.sin(0.235 * t - 0.9) + 0.031 * Math.cos(phase) - w.slope,
    facing.angle + 0.115 * Math.sin(0.28 * t - 0.6),
    -0.18 + 0.11 * Math.sin(0.21 * t) + w.bank,
    'YXZ',
  )
}
