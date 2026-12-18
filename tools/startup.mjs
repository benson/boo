// Cold production load. Requires npm run build and Playwright on NODE_PATH.
import { preview } from 'vite'
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await preview({ preview: { host: '127.0.0.1', open: false } })
const browser = await chromium.launch({ headless: true, channel: 'chrome', args: ['--enable-gpu'] })
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', console.error)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 50,
    downloadThroughput: 2500000,
    uploadThroughput: 625000,
  })
  await page.addInitScript(() => {
    new MutationObserver(() => {
      if (!window.ready && document.querySelector('#play:enabled')) window.ready = performance.now()
    }).observe(document, { subtree: true, attributes: true, childList: true })
  })
  await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
  const shots = process.env.SHOTS
  if (shots) await page.screenshot({ path: shots + '/loading.png' })
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 })
  console.log(
    await page.evaluate(() => ({
      readyMs: Math.round(window.ready),
      assets: performance
        .getEntriesByType('resource')
        .filter((r) => r.responseEnd <= window.ready)
        .map((r) => [r.name.split('/').pop(), r.transferSize, Math.round(r.responseEnd)]),
    })),
  )
  if (shots) {
    await page.waitForTimeout(1550)
    await page.screenshot({ path: shots + '/title.png' })
    await page.waitForTimeout(4400)
    await page.screenshot({ path: shots + '/drift.png' })
  }
} finally {
  await browser.close()
  await server.close()
}
