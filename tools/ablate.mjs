// Exercise the real rAF path, without driving the desktop or clipboard.
import { createServer } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const ab = process.env.AB
const compare = ab && process.env.AB_DIFF === '1'
const server = await createServer({
  server: { host: '127.0.0.1', open: false, watch: null, hmr: false },
  plugins: compare
    ? [
        {
          name: 'frozen-ab-frame',
          transform(code, id) {
            if (id.endsWith('/src/main.js'))
              return (
                code +
                '\nwindow.frozenFrame=(pitch)=>{p.pitch=pitch;render();return renderer.domElement}'
              )
          },
        },
      ]
    : [],
})
await server.listen()
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1556, height: 1083 },
    deviceScaleFactor: 2,
  })
  if (process.env.MAC === '1') {
    const session = await page.context().newCDPSession(page)
    await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  }
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e)
    errors.push(e)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('INVALID')) {
      console.error(m.text().slice(0, 400))
      errors.push(m.text())
    }
  })
  await page.goto(
    server.resolvedUrls.local[0] +
      (ab ? '?perf=ab&ab=' + ab : '?perf=ablate') +
      (process.env.ASYNC_FEEDBACK ? '&asyncFeedback' : ''),
  )
  if (compare) {
    // Wait for natural tray motion to settle. Hold simulation, time and
    // camera fixed while swapping only the selected implementation.
    await page.waitForFunction(
      () =>
        window.booPerf?.experiment?.rows.some((r) => r.direct === 0) &&
        !window.booPerf.experiment.calibrating,
      null,
      { timeout: 180000 },
    )
    const results = await page.evaluate(() => {
      const run = window.booPerf.experiment
      run.done = true
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      function pixels(pitch, alternate) {
        Object.defineProperty(run, 'alternate', { value: alternate, configurable: true })
        const frame = window.frozenFrame(pitch)
        canvas.width = frame.width
        canvas.height = frame.height
        ctx.drawImage(frame, 0, 0)
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data
      }
      return [-0.38, -1.03].map((pitch) => {
        pixels(pitch, false)
        const a = pixels(pitch, false),
          b = pixels(pitch, true)
        let total = 0,
          large = 0
        for (let i = 0; i < a.length; i++)
          if (i % 4 !== 3) {
            const d = Math.abs(a[i] - b[i])
            total += d
            if (d > 8) large++
          }
        return { pitch, mean: total / (0.75 * a.length), fraction: large / (0.75 * a.length) }
      })
    })
    console.log(ab, results)
    if (errors.length || results.some((r) => r.mean > 0.05 || r.fraction > 0.002))
      throw Error('A/B image mismatch')
  } else {
    await page.waitForFunction(() => window.booPerf?.experiment?.done, null, { timeout: 600000 })
    const report = await page.evaluate(() => window.booPerf.text())
    console.log(report)
    // Estimate fragment load after tile clipping, independent of timer-query
    // support. Scan the original quads at pixel centres outside measurement.
    const atlas = await page.evaluate(async () => {
      const { shafts, lighting, litSlices } = await import('./src/lighting.js')
      const { field } = await import('./src/surface.js')
      const { width, height } = field.ripples.value.image
      const { x: left, y: w, z: l } = lighting.bounds.value
      const pixels = lighting.volume.value.image.width / 4,
        rows = lighting.volume.value.image.height / 4
      return {
        width,
        height,
        left,
        w,
        l,
        pixels,
        slices: litSlices(),
        rows,
        data: [...shafts.geometry.attributes.source.data.array],
      }
    })
    console.log('Estimated contributing fragments per atlas refresh', coverage(atlas))
    if (
      errors.length ||
      !report.includes(ab ? 'A/B complete' : 'Ablation complete') ||
      (!ab && !report.includes('Upscale')) ||
      !report.includes('448')
    )
      throw Error('Invalid ablation')
  }
} finally {
  await browser.close()
  await server.close()
}
function coverage({ width, height, left, w, l, pixels, rows, slices, data: a }) {
  const counts = []
  const mix = (a, b, t) => a + (b - a) * t
  for (let i = 0; i < slices; i++) {
    const d = 2 * (Math.exp(i * 0.45) - 1),
      sx = (w + d * 0.83) / pixels,
      sy = (l + d * 0.83) / rows
    let count = 0
    for (let k = 0; k < a.length; k += 12) {
      const h = Math.max(0.1, a[k + 1]),
        f = a[k + 1] < 0.5 ? 0.39 : 0.63
      const cx = a[k] + a[k + 4] * f * (h * 1.45 + d) - left - w / 2,
        cy = a[k + 2] + a[k + 6] * f * (h * 1.45 + d) - l / 2
      const t = Math.min(1, Math.max(0, h - 0.3))
      const spread = Math.hypot(a[k + 4], a[k + 6]) >= 0.65 ? 1 - t * t * (3 - 2 * t) : 0
      const size = 0.36 + Math.min(1.35, h * 0.12) + d * 0.065
      const x = 3.8 * (size + a[k + 8] * 0.48 + 0.72 * spread),
        y = 3.8 * (size + a[k + 9] * 0.48 + 0.86 * spread)
      const r = a[k + 10],
        s = a[k + 11]
      const corners = [
        [x, y],
        [-x, y],
        [-x, -y],
        [x, -y],
      ].map(([u, v]) => [
        (cx + r * u - s * v) / sx + pixels / 2,
        (cy + s * u + r * v) / sy + rows / 2,
      ])
      for (let j = 0.5; j < rows; j++) {
        let lo = pixels,
          hi = 0
        for (let m = 0; m < 4; m++) {
          const [a, b] = corners[m],
            [c, d] = corners[(m + 1) % 4]
          if ((b <= j && d <= j) || (b > j && d > j)) continue
          const edge = Math.ceil(mix(a, c, (j - b) / (d - b)) - 0.5)
          lo = Math.min(lo, edge)
          hi = Math.max(hi, edge)
        }
        count += Math.max(0, Math.min(pixels, hi) - Math.max(0, lo))
      }
    }
    counts.push(count)
  }
  return {
    surface: counts[0],
    deeper: counts.slice(1).reduce((a, b) => a + b, 0),
    rippleGrid: [width, height],
  }
}
