// Capture the animal through the water at fixed approach stages (stare
// seconds), looking straight down from the deck. Headless; no input events.
// node tools/creature-distance.mjs [room] -> SHOTS dir (default art/turnstiles/build/distance)
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  server: { host: '127.0.0.1', open: false },
  plugins: [
    {
      name: 'distance-probe',
      transform(code, id) {
        if (id.endsWith('/src/main.js'))
          return (
            code.replaceAll('requestAnimationFrame(frame)', '(!started && requestAnimationFrame(frame))') +
            `
      window.check={start(target){pending={target};return capture(true)},render,renderer,
        get room(){return room},get p(){return p}}
    `
          )
      },
    },
  ],
})
await server.listen()
const out = process.env.SHOTS || 'art/turnstiles/build/distance'
mkdirSync(out, { recursive: true })
const browser = await chromium.launch({
  headless: true,
  channel: 'chrome',
  args: ['--enable-gpu', '--disable-frame-rate-limit', '--disable-gpu-vsync'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto(server.resolvedUrls.local[0] + '?room=1')
  await page.waitForFunction(() => !document.querySelector('#play').disabled)
  const n = Number(process.argv[2] || 2)
  await page.evaluate((n) => window.check.start(n), n)
  await page.waitForTimeout(3000)
  for (const stare of [0, 3.2, 3.8, 4.4, 5, 5.6]) {
    const url = await page.evaluate(([stare, VIEW]) => {
      const { p, render, renderer } = window.check
      Object.assign(p, { pitch: Number(VIEW[0]), yaw: Number(VIEW[1]), stare, time: 40 })
      if (VIEW[2]) Object.assign(p, { x: Number(VIEW[2]), s: Number(VIEW[3]) })
      for (let i = 0; i < 4; i++) render()
      return renderer.domElement.toDataURL('image/png')
    }, [stare, (process.env.VIEW || '-0.55,0.9').split(',')])
    writeFileSync(`${out}/stare-${stare.toFixed(1)}.png`, Buffer.from(url.split(',')[1], 'base64'))
  }
  console.log(errors.length ? errors : 'no errors')
} finally {
  await browser.close()
  await server.close()
}
