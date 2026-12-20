// Dry Room only. Directional JONSWAP in angular frequency, sampled on
// three disjoint annuli in wave-vector space. See docs/abyssal-review.md.
export const resolution = 128
export const lengths = [211, 26.7, 3.37]
export const significantHeight = 0.56
const g = 9.81
const tau = 2 * Math.PI
const peak = tau / 4.4
const n = resolution
const steps = lengths.map((l) => tau / l)
const nyquist = steps.map((dk) => (dk * n) / 3)

export function power(k, direction) {
  if (!k) return 0
  const omega = Math.sqrt(g * k)
  const width = omega < peak ? 0.07 : 0.09
  const enhancement = Math.exp(-0.5 * ((omega / peak - 1) / width) ** 2)
  const shape = g ** 2 * omega ** -5 * Math.exp(-1.25 * (peak / omega) ** 4)
  // cos^2 spreading on the downwind hemisphere. Convert dω dθ to dkx dkz.
  const spread = (2 / Math.PI) * Math.max(0, Math.cos(direction + 0.91)) ** 2
  return (shape * 3.3 ** enhancement * spread * (g / (2 * omega))) / k
}

export function reverse(i) {
  let out = 0
  for (let b = 1; b < n; b *= 2) out = 2 * out + (i & b ? 1 : 0)
  return out
}

// One travelling component in each bin. The opposite bin supplies the
// conjugate for a real surface. Normalize the seeded realization to Hs/4.
export function spectrum() {
  let seed = 1387
  function uniform() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return (seed + 0.5) / 4294967296
  }
  const modes = new Float32Array(4 * n * n * lengths.length)
  let variance = 0
  for (let band = 0; band < lengths.length; band++) {
    const dk = steps[band]
    const offset = 4 * n * n * band
    for (let z = -n / 2; z < n / 2; z++) {
      for (let x = -n / 2; x < n / 2; x++) {
        const k = dk * Math.sqrt(x * x + z * z)
        if (k <= (nyquist[band - 1] ?? 0) || k > nyquist[band]) continue
        const energy = power(k, Math.atan2(z, x)) * dk * dk
        if (!energy) continue
        const amplitude = Math.sqrt(-0.5 * energy * Math.log(uniform()))
        variance += 2 * amplitude ** 2
        const phase = tau * uniform()
        const i = offset + 4 * (n * reverse(z) + reverse(x))
        const j = offset + 4 * (n * reverse(-z) + reverse(-x))
        modes[i] = modes[j + 2] = amplitude * Math.cos(phase)
        modes[i + 1] = amplitude * Math.sin(phase)
        modes[j + 3] = -modes[i + 1]
      }
    }
  }
  const scale = significantHeight / (4 * Math.sqrt(variance))
  for (let i = 0; i < modes.length; i++) modes[i] *= scale
  return modes
}
