import { Comparison } from './comparison.js'
import { calibration } from './calibration.js'
// Diagnostic only. Timestamp belongs to the frame submitted on the previous
// callback. Bracket each omission with full renders and reverse the order on
// the second sweep so a heating device doesn't always penalise the same pass.
export const groups = [
  'Feedback + gaze',
  'Thin film + swell',
  'Water + foam',
  'Light atlas',
  'Creature + sediment',
  'Shadow',
  'Puddles',
  'Planar',
  'Room + refraction',
  'Post',
  'Upscale',
]
const schedule = [null]
for (const order of [groups, groups.slice().reverse()])
  for (const pass of order) schedule.push(pass, null)

export class Ablation {
  constructor() {
    this.means = []
    this.gpu = []
    this.previous = 0
    this.resetBlock()
  }
  resetBlock() {
    this.bucket = {
      count: 0,
      ms: 0,
      ticks: 0,
      uploads: 0,
      impulses: 0,
      maxTicks: 0,
      atlas: 0,
      direct: 0,
      longest: 0,
    }
    this.frame = 0
    this.total = 0
    this.skip = schedule[this.means.length]
    this.done = this.means.length === schedule.length
  }
  tick(now, hidden) {
    if (this.done) return
    if (hidden || !this.previous || now - this.previous > 1000) {
      this.resetBlock()
      this.previous = hidden ? 0 : now
      return
    }
    if (++this.frame > 30) {
      this.total += now - this.previous
      this.bucket.longest = Math.max(this.bucket.longest, now - this.previous)
    }
    this.previous = now
    if (this.frame === 120) {
      this.gpu.push(this.bucket)
      this.means.push(this.total / 90)
      this.resetBlock()
    }
  }
  // Attach the total query to the block which submitted it, even when
  // availability lags the callback by several frames. Ignore lost blocks.
  sample() {
    return this.previous && !this.done && this.frame >= 30 ? this.bucket : null
  }
  rows() {
    return groups
      .map((name) => {
        const pair = [],
          gpu = []
        const mean = (i) => this.gpu[i].ms / this.gpu[i].count
        for (let i = 1; i < this.means.length - 1; i += 2)
          if (schedule[i] === name) {
            pair.push(0.5 * (this.means[i - 1] + this.means[i + 1]) - this.means[i])
            if ([i - 1, i, i + 1].every((j) => this.gpu[j].count === 90))
              gpu.push(0.5 * (mean(i - 1) + mean(i + 1)) - mean(i))
          }
        return {
          name,
          pair,
          gpu: gpu.length ? gpu.reduce((s, x) => s + x, 0) / gpu.length : null,
          delta: pair.reduce((s, x) => s + x, 0) / Math.max(1, pair.length),
        }
      })
      .filter((row) => row.pair.length)
      .sort((a, b) => b.delta - a.delta)
  }
  waterRuns() {
    const rows = []
    for (let i = 1; i < this.means.length - 1; i += 2) {
      if (schedule[i] !== 'Water + foam') continue
      for (let j = i - 1; j <= i + 1; j++) {
        const b = this.gpu[j]
        rows.push(
          `${j === i ? 'Water skipped' : 'Water control'} ${this.means[j].toFixed(2)} ms, max ${b.longest.toFixed(1)} ms, ${b.ticks} ticks due (max ${b.maxTicks}), ${b.uploads} mask uploads, ${b.impulses} impulses, ${b.atlas} atlas updates (${b.direct} direct)`,
        )
      }
    }
    return rows
  }
  format() {
    const base = this.means.filter((_, i) => !(i % 2))
    return [
      this.done
        ? 'Ablation complete · Copy report'
        : 'Ablation ' +
          (this.means.length + 1) +
          '/' +
          schedule.length +
          ' · ' +
          (this.skip ?? 'baseline'),
      '30 settle + 90 measured rAF intervals per block',
      'Baseline ' + (base.reduce((s, x) => s + x, 0) / Math.max(1, base.length)).toFixed(2) + ' ms',
      'Ranked frame savings (ms) · mean   [paired runs]   GL total delta',
      ...this.rows().map(
        ({ name, pair, delta, gpu }) =>
          name.padEnd(21) +
          delta.toFixed(2).padStart(6) +
          '   [' +
          pair.map((x) => x.toFixed(2)).join(', ') +
          ']    ' +
          (gpu?.toFixed(2) ?? '—'),
      ),
      ...(this.atlasInfo ? [this.atlasInfo] : []),
      ...this.waterRuns(),
      'Vsync can hide gains. Deltas are not additive.',
    ].join('\n')
  }
}
const params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null
export const experiment =
  params?.get('perf') === 'ab'
    ? new Comparison(params.get('ab') === 'blit' ? 'blit' : 'cache', calibration())
    : params?.get('perf') === 'ablate'
      ? new Ablation()
      : null
export function omit(name) {
  return experiment?.skip === name
}
