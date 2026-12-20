// Auto can change image reconstruction, never solver resolution or MPM budget.
const high = {
  grid: 448,
  scale: 1,
  samples: 4,
  shadows: 44,
  ocean: 0.75,
  reflection: 0.72,
  mirrors: 2,
  puddles: true,
}
export const tiers = {
  high,
  balanced: {
    ...high,
    scale: 0.75,
    samples: 0,
    reflection: 0.5,
    upscale: true,
  },
  low: {
    grid: 192,
    scale: 0.65,
    samples: 0,
    shadows: 18,
    ocean: 0.52,
    reflection: 0.32,
    mirrors: 1,
    puddles: false,
  },
}

// A slow shader compilation, room streaming, or tab switch shouldn't cost
// a tier. Step down only after sustained misses. Never oscillate mid-jump.
export class FrameBudget {
  constructor() {
    this.tier = 'high'
    this.reset()
  }
  reset() {
    this.warmup = 24
    this.frames = 0
    this.slow = 0
    this.windows = 0
    this.under = 0
  }
  sample(ms) {
    if (ms <= 0 || ms > 500) return false
    if (this.tier === 'balanced') {
      // Require sustained headroom on a high-refresh display. Do not
      // infer GPU headroom from a vsync-limited 60 Hz stream.
      this.under = ms < 11.5 ? this.under + ms : 0
      if (this.under < 20000 || this.promoted) return false
      this.promoted = true
      this.tier = 'high'
      this.reset()
      return true
    }
    if (this.warmup > 0) {
      this.warmup--
      return false
    }
    if (ms > 1000 / 60 + 1) this.slow++
    if (++this.frames < 72) return false
    const severe = this.slow >= 60
    const missed = this.slow >= 24
    this.windows = missed ? this.windows + 1 : 0
    this.frames = this.slow = 0
    if (!severe && this.windows < 2) return false
    this.reset()
    this.tier = 'balanced'
    return true
  }
}

// Smooth isolated missed presents without throttling sustained low fps.
// Preserve elapsed time as debt, paid off across subsequent frames.
export class Cadence {
  reset() {
    this.period = 1 / 60
    this.owed = 0
  }
  constructor() {
    this.reset()
  }
  consume(delta) {
    if (delta <= 0) return 0
    if (delta > 0.5) {
      this.reset()
      return 0
    }
    this.period += 0.18 * (Math.min(delta, 0.1) - this.period)
    const available = delta + this.owed
    const used = Math.min(available, Math.max(1 / 60, this.period) + 1 / 360, 0.1)
    this.owed = Math.max(0, available - used)
    return used
  }
}
