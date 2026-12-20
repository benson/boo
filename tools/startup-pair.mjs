// Run after npm run build. Fresh headless profile, allow the second
// navigation to reuse Chromium's normal HTTP and ANGLE caches.
import { preview } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await preview({ preview: { host: '127.0.0.1', open: false } })
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] })
try {
  const page = await browser.newPage({
    viewport: { width: 1556, height: 1083 },
    deviceScaleFactor: 2,
  })
  const driver = await page.context().newCDPSession(page)
  await driver.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => {
    if (m.type() === 'error' || m.text().includes('INVALID_')) errors.push(m.text())
  })
  for (const label of ['fresh', 'repeat']) {
    await page.goto(server.resolvedUrls.local[0] + '?perf&quality=balanced&asyncFeedback')
    await page.waitForFunction(() => window.booPerf?.report().startup.reveal, null, {
      timeout: 120000,
    })
    await page.waitForTimeout(2000)
    const data = await page.evaluate(() => {
      const { startup, pipelines } = window.booPerf.report()
      return {
        stages: startup.stages,
        assets: startup.assets,
        first: startup.firstFrame,
        reveal: startup.reveal,
        late: startup.late,
        cold: pipelines.cold,
        replayed: pipelines.replayed,
      }
    })
    console.log(label, JSON.stringify(data))
    if (errors.length || !data.replayed || data.cold.length || data.late.length)
      throw Error(errors.join('\n') || 'Unwarmed production state')
    await page.goto('about:blank')
  }
} finally {
  await browser.close()
  server.httpServer.close()
}
