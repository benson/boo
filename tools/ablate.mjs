// Exercise the real rAF path, without driving the desktop or clipboard.
import { createServer } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  server: { host: '127.0.0.1', open: false, watch: null, hmr: false },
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
      '?perf=ablate' +
      (process.env.ASYNC_FEEDBACK ? '&asyncFeedback' : ''),
  )
  await page.waitForFunction(() => window.booPerf?.experiment?.done, null, { timeout: 600000 })
  const report = await page.evaluate(() => window.booPerf.text())
  console.log(report)
  if (
    errors.length ||
    !report.includes('Ablation complete') ||
    !report.includes('Upscale') ||
    !report.includes('448')
  )
    throw Error('Invalid ablation')
} finally {
  await browser.close()
  await server.close()
}
