// Pane-local metres. Bead volumes are expressed as equivalent r^3 in mm^3.
// One mobile bead per nucleation cell, with a separate fog / drainage history.
export const pitch = 0.018
export const interval = 1 / 24
const saturation = (t) => 610.94 * Math.exp((17.625 * t) / (t + 243.04))

export function climate(air, humidity, glass) {
  return (humidity * saturation(air) - saturation(glass)) / 1000
}

export class Film {
  constructor(width, height, seed, excess = climate(27, 0.82, 19), tube = false) {
    this.w = Math.ceil(width / pitch)
    this.h = Math.ceil(height / pitch)
    this.excess = excess
    this.seed = seed
    this.tube = tube
    this.ticks = 0
    this.clock = 0
    this.drained = 0
    this.merges = 0
    this.drops = []
    const count = this.w * this.h
    this.nodes = new Int32Array(count)
    this.state = new Uint8Array(count * 4)
    this.trace = new Uint8Array(count * 4)
    // Start in the mature phase of condensation, with a distribution of ages.
    for (let i = 0; i < count; i++) {
      if (this.random() < 0.135 && excess > 0) {
        this.add(i, Math.pow(0.55 + 1.73 * this.random() ** 4, 3))
      }
    }
  }
  random() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  add(i, v) {
    this.drops.push({
      x: (i % this.w) + this.random(),
      y: Math.floor(i / this.w) + this.random(),
      v,
      speed: 0,
      drift: 0,
    })
  }
  step(breath) {
    const { w, h, state, nodes, trace } = this
    const dt = interval
    this.clock += dt
    const source = Math.max(0, this.excess)
    // Fog accumulates analytically between clearing events. Store the last
    // wash time and lateral crossing point of the small drainage channels.
    const t = (++this.ticks % 65535) + 1
    if (breath) {
      const x = breath.x / pitch,
        y = breath.y / pitch
      for (let j = Math.max(0, Math.floor(y) - 11); j < Math.min(h, y + 11); j++)
        for (let i = Math.max(0, Math.floor(x) - 11); i < Math.min(w, x + 11); i++) {
          const a = (i + w * j) * 4 + 3
          const q = ((j - y) ** 2 + (i - x) ** 2) / 39
          trace[a] = Math.min(255, trace[a] + Math.round(16 * breath.strength * Math.exp(-q)))
        }
    }
    // Heterogeneous nucleation from supersaturated air.
    for (let j = 0; j < w * h * 0.000051 * source; j++) {
      const i = Math.floor(this.random() * w * h)
      if (!nodes[i] && source > 0) this.add(i, 0.08)
    }
    nodes.fill(0)
    state.fill(0)
    let keep = 0
    for (const b of this.drops) {
      const r = Math.cbrt(b.v)
      b.v += 0.098 * this.excess * dt * r
      if (b.v <= 0) continue
      // Gravity against contact-line pinning (weight ~ r^3, retention ~ r)
      // and viscous loss. Moving drops have a lower receding threshold.
      const critical = b.speed > 0.003 ? 1.32 : 2.12
      // Tangential gravity on the sloping, curved slide roof.
      const cross = this.tube ? Math.sin((b.y * pitch - 3.7) / 1.58) : -1
      const fall = this.tube ? 0.41 : 0
      const slope = this.tube ? Math.hypot(cross, fall) : 1
      const force = 9.81 * (slope - critical ** 2 / (r * r))
      if (b.speed || force > 0) {
        b.speed = Math.max(0, (b.speed + dt * force) / (1 + 26 * dt))
        // Pinning varies over millimetres. The wet edge follows the local
        // surface energy gradient instead of drawing straight vertical lines.
        const key = (Math.floor(b.x * 5) * 73856093) ^ (Math.floor(b.y * 3) * 19349663)
        b.drift = 0.74 * b.drift + 0.075 * ((Math.imul(key, 1597334677) >>> 0) / 2147483648 - 1)
        const step = (b.speed * dt) / pitch / slope
        b.x += step * (fall + b.drift)
        b.y += step * cross
      }
      if (b.y < 0 || b.y >= h || b.x < 0 || b.x >= w) {
        this.drained += b.v
        continue
      }
      const x = Math.floor(b.x),
        y = Math.floor(b.y)
      const cell = y * w + x
      if (b.speed > 0) {
        const f = 4 * cell
        trace[f] = t & 255
        trace[f + 1] = t >> 8
        trace[f + 2] = Math.floor((b.x - x) * 255)
      }
      let other
      const reachMax = ((r + 4) * 0.001) / pitch
      for (
        let j = b.y - y < reachMax ? -1 : 0;
        j <= (b.y - y > 1 - reachMax ? 1 : 0) && !other;
        j++
      )
        for (let i = b.x - x < reachMax ? -1 : 0; i <= (b.x - x > 1 - reachMax ? 1 : 0); i++) {
          const id = nodes[cell + j * w + i]
          if (!id) continue
          const d = this.drops[id - 1]
          const reach = ((r + Math.cbrt(d.v)) * 0.001) / pitch
          if ((b.x - d.x) ** 2 + (b.y - d.y) ** 2 < reach * reach) {
            other = d
            break
          }
        }
      if (other) {
        other.speed = (other.speed * other.v + b.speed * b.v) / (other.v + b.v)
        other.v += b.v
        this.merges++
        continue
      }
      this.drops[keep++] = b
      nodes[cell] = keep
      const f = cell * 4
      state[f] = Math.round((b.x - x) * 255)
      state[f + 1] = Math.round((b.y - y) * 255)
      state[f + 2] = Math.min(255, Math.round(r * 48))
      state[f + 3] = Math.min(255, b.speed * 720)
    }
    this.drops.length = keep
    if (t % 4 === 0)
      for (let i = 0; i < trace.length; i += 4) {
        if (trace[i + 3]) trace[i + 3]--
        const prev = trace[i] + 256 * trace[i + 1]
        if (prev && (t - prev + 65535) % 65535 > 1800) trace[i] = trace[i + 1] = trace[i + 2] = 0
      }
  }
}
