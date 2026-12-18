// Keep the baked hall lighting. Only the moving shadows in the water
// need to be integrated every frame. Scales are relative to CSS pixels.
export const tiers = {
  high: {
    grid: 256,
    scale: 1,
    samples: 4,
    shadows: 44,
    ocean: 0.75,
    reflection: 0.5,
    mirrors: true,
    puddles: true,
  },
  balanced: {
    grid: 176,
    scale: 0.82,
    samples: 2,
    shadows: 30,
    ocean: 0.64,
    reflection: 0.34,
    mirrors: false,
    puddles: false,
  },
  low: {
    grid: 112,
    scale: 0.65,
    samples: 0,
    shadows: 18,
    ocean: 0.52,
    reflection: 0,
    mirrors: false,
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
    this.severe = 0
  }
  sample(ms) {
    if (this.tier === 'low' || ms <= 0 || ms > 500) return false
    if (this.warmup > 0) {
      this.warmup--
      return false
    }
    if (ms > 20) this.slow++
    if (ms > 36) this.severe++
    if (++this.frames < 72) return false
    const next =
      this.slow < 24
        ? this.tier
        : this.severe >= 24 || this.tier === 'balanced'
          ? 'low'
          : 'balanced'
    this.reset()
    if (next === this.tier) return false
    this.tier = next
    return true
  }
}
