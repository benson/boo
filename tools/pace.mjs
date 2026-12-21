// Cold Room 1, real frame loop, no input or pointer capture.
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { coldChrome } from './cold.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  server: { host: '127.0.0.1', open: false, watch: null, hmr: false },
  plugins: [
    {
      name: 'cadence-probe',
      transform(code, id) {
        if (id.endsWith('/src/main.js'))
          return (
            code + '\nwindow.ride=async()=>{pending={target:1};await capture(true);p.pitch=-.38;}' +
            (process.env.LOOK ? '\nwindow.look=()=>setInterval(()=>{p.yaw+=0.02;p.pitch=-.38+.3*Math.sin(performance.now()/900)},16)' : '')
          )
      },
    },
  ],
})
await server.listen()
const browser = await coldChrome(chromium, {
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu'],
})
try {
  const page = await browser.newPage({ viewport: { width: Number(process.env.VW ?? 1556), height: Number(process.env.VH ?? 1083) } })
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.RATE ?? 4) })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  if (process.env.HITCHES) page.on('console', (m) => m.text().startsWith('[perf]') && console.log(m.text()))
  // Hold the post-title models back so they land mid-room, as on a slow link.
  if (process.env.LATE)
    await page.route(/(leviathan-near|dermis|afterhours|corners)\.(glb|png)/, async (route) => {
      await new Promise((r) => setTimeout(r, Number(process.env.LATE) * 1000))
      await route.continue()
    })
  const diagnostic = process.env.PLAIN ? '' : '&perf' + (process.env.PERF ? '=' + process.env.PERF : '')
  await page.goto(
    server.resolvedUrls.local[0] + '?room=1&quality=balanced&asyncFeedback' + diagnostic,
  )
  await page.waitForFunction(() => window.cold.reveal, null, { timeout: 180000 })
  if (!process.env.PERF) await page.evaluate(() => window.ride())
  if (process.env.LOOK) await page.evaluate(() => window.look())
  await page.waitForTimeout(Number(process.env.WAIT ?? 12.5) * 1000)
  const data = await page.evaluate(() => ({
    log: window.cold,
    report: window.booPerf?.text() ?? 'No profiler',
  }))
  const gaps = data.log.gaps.sort((a, b) => a - b)
  console.log(data.report)
  console.log({
    frames: gaps.length,
    median: gaps[Math.floor(gaps.length * 0.5)],
    p95: gaps[Math.floor(gaps.length * 0.95)],
    max: gaps.at(-1),
    over40: gaps.filter((g) => g > 40).length,
  })
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser.close()
  await server.close()
}
