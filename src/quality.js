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
  }
  sample(ms) {
    if (this.tier !== 'high' || ms <= 0 || ms > 500) return false
    if (this.warmup > 0) {
      this.warmup--
      return false
    }
    if (ms > 1000 / 60 + 1) this.slow++
    if (++this.frames < 72) return false
    const missed = this.slow >= 24
    this.reset()
    if (!missed) return false
    this.tier = 'balanced'
    return true
  }
}
