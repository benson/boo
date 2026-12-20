// A is the shipped path. Compare B to the mean of its two A neighbours
// to reject a linear drift. Only attribute a gap at similar GPU speed.
const median = (xs) => {
  const a = xs.slice().sort((x, y) => x - y)
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2
}
const percent = (x) => (x * 100).toFixed(1) + '%'
export function evidence(rows, feature) {
  const gaps = []
  for (let i = 1; i + 1 < rows.length; i += 2) {
    const triple = rows.slice(i - 1, i + 2)
    if (
      feature === 'cache' &&
      (triple[0].direct > 6 || triple[2].direct > 6 || triple[1].direct !== 60)
    )
      continue
    const c = triple.map((r) => r.cal)
    if (Math.max(...c) > 1.15 * Math.min(...c)) continue
    gaps.push((0.5 * (triple[0].ms + triple[2].ms)) / triple[1].ms - 1)
  }
  const n = Math.max(2, Math.floor(rows.length / 4))
  const early = rows.slice(0, n),
    late = rows.slice(-n)
  const drift = (key) => median(late.map((r) => r[key])) / median(early.map((r) => r[key])) - 1
  const gpu = drift('cal'),
    game = drift('ms')
  const gap = gaps.length ? median(gaps) : null
  const reliable = gaps.length >= 4
  const regressed =
    reliable && gap > 0.1 && gaps.filter((g) => g > 0.05).length >= gaps.length * 0.75
  const slowed = gpu > 0.2 && game > 0.15
  const suspect = feature === 'cache' ? 'direct cache' : 'refraction blit'
  const verdict = []
  if (slowed)
    verdict.push(
      'Both calibration and game slowed. This supports general GPU slowdown, consistent with heat or competing work.',
    )
  if (regressed)
    verdict.push(
      'The ' +
        suspect +
        ' repeatedly ran slower at similar calibration times. This supports a feature regression.',
    )
  if (!reliable) verdict.push('Too few comparable blocks to judge the ' + suspect + '.')
  else if (!regressed)
    verdict.push(
      'No consistent large penalty from the ' + suspect + ' at similar calibration times.',
    )
  if (!slowed && !regressed) verdict.push('Neither cause is established by this run.')
  return { gpu, game, gap, count: gaps.length, verdict: verdict.join(' ') }
}
export class Comparison {
  constructor(feature, probe, duration = 120000) {
    this.feature = feature
    this.probe = probe
    this.duration = duration
    this.rows = []
    this.elapsed = 0
    this.reset()
  }
  reset() {
    this.frame = 0
    this.sum = 0
    this.previous = null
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
  }
  get alternate() {
    return this.rows.length % 2 === 1
  }
  sample() {
    return this.previous !== null && this.frame >= 20 ? this.bucket : null
  }
  // Return true exactly when the caller should submit another game frame.
  tick(now, hidden, renderer) {
    if (this.done) return false
    if (hidden) {
      this.cancelled = true
      this.reset()
      return false
    }
    if (this.calibrating) return false
    if (this.previous === null) {
      this.previous = now
      this.start = now
      return true
    }
    if (++this.frame > 20) this.sum += now - this.previous
    this.previous = now
    if (this.frame < 80) return true
    this.calibrating = true
    this.cancelled = false
    const sent = performance.now()
    this.probe
      .measure(renderer)
      .then((cal) => {
        if (this.cancelled) return
        this.elapsed += now - this.start + (performance.now() - sent)
        this.rows.push({
          ms: this.sum / 60,
          cal,
          direct: this.bucket.direct,
          variant: this.alternate ? 'B' : 'A',
        })
        this.done = this.elapsed >= this.duration && this.rows.length >= 12 && !this.alternate
      })
      .catch((e) => {
        this.error = String(e)
        this.done = true
      })
      .finally(() => {
        this.calibrating = false
        this.reset()
      })
    return false
  }
  format() {
    if (this.error) return 'A/B failed · ' + this.error
    const labels =
      this.feature === 'cache'
        ? 'A cached · B refresh moving row every frame'
        : 'A blit · B colour and depth shader'
    const status = [
      this.done
        ? 'A/B complete · Copy report'
        : 'A/B ' + Math.floor(this.elapsed / 1000) + ' s · block ' + (this.rows.length + 1),
      labels,
      '20 settle + 60 measured rAF intervals per block',
    ]
    if (!this.done) return status.join('\n')
    const rows = this.rows,
      result = evidence(rows, this.feature)
    for (const v of ['A', 'B']) {
      const times = rows.filter((r) => r.variant === v).map((r) => r.ms)
      status.push(v + ' median ' + median(times).toFixed(2) + ' ms')
    }
    status.push(
      this.rows.length + ' blocks · ' + Math.round(this.elapsed / 1000) + ' s · Balanced',
      'Early to late · calibration ' + percent(result.gpu) + ' · game ' + percent(result.game),
      'Matched A vs B gap ' +
        (result.count ? percent(result.gap) : 'unavailable') +
        ' · ' +
        result.count +
        ' comparisons',
      ...result.verdict.split(/(?<=\.) /),
      'Calibration includes submission and fence latency. Vsync can mask differences.',
      'Block   frame ms   calibration ms/draw   direct updates / 60',
      ...rows.map(
        (r, i) => `${i + 1} ${r.variant}   ${r.ms.toFixed(2)}   ${r.cal.toFixed(3)}   ${r.direct}`,
      ),
    )
    return status.join('\n')
  }
}
