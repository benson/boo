// Positive s points into the hall. In game h and v are readback buffers.
// Without WebGL the physics tests can step a coarse reference field.
export const frequency = 60,
  dt = 1 / frequency,
  fluidStep = dt / 2,
  speed = 2.45,
  maxSources = 24
const { min, max, exp, ceil, hypot, abs, floor } = Math
export function domain(n, length) {
  if (n === 13) return { left: -36, right: 36, length: 142, round: false }
  const left =
    n === 1
      ? -10.8
      : n === 8
        ? -15
        : n === 10 || n === 12
          ? -10
          : n === 11
            ? -4.25
            : n === 9
              ? -9
              : n >= 5 && n <= 7
                ? -8.63
                : -8.8
  const right = n === 1 ? 8.8 : -left
  return { left, right, length: n === 4 ? 43 : length, round: n === 8 }
}
export function grid(d, resolution) {
  // Courant limit in 2D, including the narrow Light Hall.
  const nx = min(resolution, floor((d.right - d.left) / 0.033))
  const ns = min(1664, ceil((nx * d.length) / (d.right - d.left)))
  return { nx, ns, dx: (d.right - d.left) / nx, ds: d.length / ns }
}

export class Basin {
  constructor(n, length) {
    this.n = n
    this.d = domain(n, length)
    const { left, right, length: L, round } = this.d
    const { nx, ns, dx, ds } = grid(this.d, 48)
    Object.assign(this, { nx, ns, dx, ds })
    const N = nx * ns
    this.h = new Float32Array(N)
    this.v = new Float32Array(N)
    this.forcing = new Float32Array(N)
    this.sponge = new Float32Array(N)
    this.loss = new Float32Array(N)
    this.neighbors = new Int32Array(4 * N)
    const inside = (x, s) => !round || hypot(x, s - 16) < 15
    for (let j = 0; j < ns; j++)
      for (let i = 0; i < nx; i++) {
        const k = i + j * nx,
          x = left + (i + 0.5) * dx,
          s = (j + 0.5) * ds
        if (!inside(x, s)) continue
        const mouth = abs(x) < 2 ? max(0, 1 - min(s, L - s) / 2) : 0
        this.sponge[k] = exp(-dt * (0.23 + 32 * mouth * mouth))
        this.loss[k] = exp(-dt * (1.35 + mouth * mouth * 32))
        this.neighbors.set(
          [
            i && inside(x - dx, s) ? k - 1 : k,
            i < nx - 1 && inside(x + dx, s) ? k + 1 : k,
            j && inside(x, s - ds) ? k - nx : k,
            j < ns - 1 && inside(x, s + ds) ? k + nx : k,
          ],
          4 * k,
        )
      }
    this.volumes = new Float32Array(16)
    this.noise = new Float32Array(12)
    this.time = 0
    this.momentum = 0
    this.count = 0
    this.inputs = new Float32Array(maxSources * 4)
    this.frames = []
    this.bursts = []
    this.drops = []
    this.burstId = 0
    this.seed = 137 + n
    this.cool = new Map()
  }
  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  impulse(x, s, r, kick) {
    if (this.count >= maxSources || abs(kick) < 0.00001) return
    const k = 4 * this.count++
    this.inputs[k] = x
    this.inputs[k + 1] = s
    this.inputs[k + 2] = 1 / (r * r)
    this.inputs[k + 3] = kick
  }
  // A submerged dome entrains a column above it. Integrate the change
  // in displaced volume, including lateral transport. Depth attenuates
  // a potential-flow disturbance of wavenumber k by exp(-k * depth).
  displace(front, p = {}) {
    const { x, s, depth } = front,
      volume = this.volumes
    volume.copyWithin(4, 0, 4)
    volume.copyWithin(12, 8, 12)
    const reach = exp(-depth / 10)
    const last = this.last ?? front
    const speed = hypot(x - last.x, s - last.s, depth - last.depth) / dt
    this.momentum += (Math.min(speed, 8) - this.momentum) * dt * 2
    const radius = 5.8 + Math.min(5, depth * 0.14)
    volume.set([x, s, 1 / (radius * radius), 1.04 * reach], 0)
    if (!this.last) volume.copyWithin(4, 0, 4)
    this.last = front
    const immersed = p.swimming || p.escape ? Math.min(1, Math.max(0, -p.y / 1.35)) : 0
    // Elliptic torso approximated by a Gaussian column of ~75 litres.
    volume.set([p.x ?? 0, p.s ?? 0, 10, 0.24 * immersed], 8)
    // Filtered, seeded pressure fluctuations at several scales across
    // the moving back. Correlation time scales with eddy length.
    const energy =
      (0.095 + 0.06 * Math.min(1, this.momentum) + reach * this.momentum * 1.25) /
      (1 + depth * 0.011)
    // Near the crown, turbulent pressure scales as the dynamic head
    // (rho v^2/2). Smaller eddies contribute only near the interface.
    const wake = 0.5 * reach * reach * this.momentum ** 2
    for (let i = 0; i < this.noise.length; i++) {
      const width = 0.43 * 1.52 ** (i % 6)
      const drag = (dt * 2.45) / width
      this.noise[i] += (this.random() - 0.5) * Math.sqrt(24 * drag) - drag * this.noise[i]
      const a = i * 2.4
      const arm = i < 6 ? 5 : 2.65
      const pressure = energy + (wake * 3.2) / width
      this.impulse(
        x + Math.cos(a) * arm,
        s + Math.sin(a) * arm,
        width,
        dt * pressure * this.noise[i],
      )
    }
  }
  sample(x, s, field = this.h) {
    const u = max(0, min(this.nx - 1.001, (x - this.d.left) / this.dx - 0.5))
    const v = max(0, min(this.ns - 1.001, s / this.ds - 0.5))
    const i = floor(u),
      j = floor(v),
      a = u - i,
      b = v - j,
      k = j * this.nx + i
    return (
      (1 - b) * ((1 - a) * field[k] + a * field[k + 1]) +
      b * ((1 - a) * field[k + this.nx] + a * field[k + this.nx + 1])
    )
  }
  // Each fan of GPU droplets follows a few representative trajectories.
  // Re-enter against the moving surface on the way down, independently
  // of render cadence. Small impulses get the remaining source slots.
  rain(tide) {
    let live = 0
    for (const drop of this.drops) {
      const t = this.time - drop.time
      if (t > 1.25) continue
      const r = 0.064 + t * drop.spread
      const x = drop.x + r * drop.dx,
        s = drop.s + r * drop.ds
      const y = drop.h + t * (drop.speed - 4.905 * t)
      const fall = 9.81 * t - drop.speed
      if (fall > 0 && y <= this.sample(x, s) + tide(this.time, s)) {
        if (x >= this.d.left && x <= this.d.right && s >= 0 && s <= this.d.length)
          this.impulse(x, s, 0.155, -min(0.48, fall * 0.105))
      } else this.drops[live++] = drop
    }
    this.drops.length = live
  }
  step(tide = () => 0) {
    this.time += dt
    if (this.drops.length) this.rain(tide)
    if (this.stream) {
      if (this.frames.length >= 12) this.frames.shift()
      this.frames.push({
        inputs: this.inputs.slice(0, 4 * this.count),
        volumes: this.volumes.slice(),
        time: this.time,
      })
      this.count = 0
      return
    }
    const { v, h, dx, ds, ns, nx, neighbors: q, loss, inputs, forcing } = this
    for (let l = 0; l < this.count * 4; l += 4) {
      const cx = (inputs[l] - this.d.left) / dx - 0.5,
        cs = inputs[l + 1] / ds - 0.5,
        b = inputs[l + 2]
      const r = 2.5 / Math.sqrt(b)
      for (let j = max(0, ceil(cs - r / ds)); j <= min(ns - 1, cs + r / ds); j++)
        for (let i = max(0, ceil(cx - r / dx)); i <= min(nx - 1, cx + r / dx); i++) {
          const d = ((i - cx) ** 2 * dx * dx + (j - cs) ** 2 * ds * ds) * b
          forcing[j * nx + i] += inputs[l + 3] * (1 - d) * exp(-d)
        }
    }
    // The reference solve uses the same swept-volume source.
    const V = this.volumes
    for (let a = 0; a < 16; a += 8) {
      if (!V[a + 3] && !V[a + 7]) continue
      for (let j = 0; j < ns; j++)
        for (let i = 0; i < nx; i++) {
          const x = this.d.left + (i + 0.5) * dx,
            s = (j + 0.5) * ds
          h[j * nx + i] +=
            V[a + 3] * exp(-V[a + 2] * ((x - V[a]) ** 2 + (s - V[a + 1]) ** 2)) -
            V[a + 7] * exp(-V[a + 6] * ((x - V[a + 4]) ** 2 + (s - V[a + 5]) ** 2))
        }
    }
    this.count = 0
    const ax = (dt * speed ** 2) / dx ** 2,
      as = (dt * speed ** 2) / ds ** 2
    for (let i = 0, k = 0; i < h.length; i++, k += 4) {
      const z = h[i]
      v[i] =
        (v[i] + ax * (h[q[k]] + h[q[k + 1]] - 2 * z) + as * (h[q[k + 2]] + h[q[k + 3]] - 2 * z)) *
        loss[i]
    }
    for (let i = 0; i < h.length; i++) {
      h[i] = max(-0.49, min(0.93, (h[i] + dt * (v[i] + forcing[i])) * this.sponge[i]))
      forcing[i] *= exp(-dt * 6)
    }
  }
  splash(x, s, h, strength, nx = 0, ns = 0) {
    if (strength < 0.42) return
    const key = Math.round(x * 2) + 256 * Math.round(s * 2)
    if (this.time < (this.cool.get(key) || 0)) return
    if (this.cool.size > 256)
      for (const [k, t] of this.cool) if (t <= this.time) this.cool.delete(k)
    this.cool.set(key, this.time + 0.16)
    const fan = []
    const power = min(1, strength * 0.38)
    const id = ++this.burstId
    for (let i = 0; i < 9; i++) {
      const u = (i + ((id * 0.618) % 1)) / 9
      const a = nx || ns ? Math.atan2(ns, nx) + (u - 0.5) * 1.28 : 2 * Math.PI * u
      const speed = (1.28 + 3.85 * power) * (0.49 + 0.45 * ((i * 0.382 + id * 0.231) % 1))
      const spread = (0.58 + 1.89 * power) * (0.25 + 0.75 * ((i * 0.719 + id * 0.143) % 1))
      const drop = { x, s, h, dx: Math.cos(a), ds: Math.sin(a), time: this.time, speed, spread }
      this.drops.push(drop)
      fan.push(drop)
    }
    this.bursts.push({ x, s, h, strength: min(4, strength), nx, ns, time: this.time, fan })
    if (this.bursts.length > 64) this.bursts.shift()
  }
  impact(x, s, k) {
    this.impulse(x, s, 0.47, -k)
    if (!this.stream) this.splash(x, s, 0.04 + this.sample(x, s), k)
  }
  walls(tide) {
    const { left, right, length, round } = this.d
    const visit = (x, s, dx, ds) => {
      const z = tide(this.time, s)
      const v = this.sample(x, s, this.v) + (z - tide(this.time - dt, s)) / dt
      if (v > 0.42) this.splash(x, s, this.sample(x, s) + z, v, dx, ds)
    }
    if (round) {
      for (let i = 0; i < 120; i++) {
        const a = (i * Math.PI) / 60,
          x = Math.sin(a),
          s = Math.cos(a)
        visit(14.75 * x, 16 + 14.75 * s, -x, -s)
      }
    } else {
      for (let s = 0.35; s < length; s += 0.73) {
        visit(left + 0.12, s, 1, 0)
        visit(right - 0.12, s, -1, 0)
      }
      for (let x = left; x < right; x += 0.73)
        if (abs(x) > 2) {
          visit(x, 0.2, 0, 1)
          visit(x, length - 0.2, 0, -1)
        }
    }
  }
}
