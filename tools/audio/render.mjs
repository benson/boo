// node tools/audio/render.mjs <room> <scenario> <out.wav>
// Starts vite, renders a scripted run offline in Chromium, writes a WAV.
import { createRequire } from 'node:module'
const { chromium } = createRequire(import.meta.url)('playwright')
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'

const scenarios = {
  // Room 1: walk in, jump the gaps, pause, stare until the room goes quiet,
  // look away, then step off into the water.
  run1: [
    [['walk', 3], ...[0.3, 1.4, 0.4, -0.9, -1.5, -0.2].map((x, i) => ['jump', 6.95 + i * 3.65, x]), ['wait', 6], ['stare', 5.4], ['look', 6], ['fall', 3]],
    48,
  ],
  idle1: [[['wait', 60]], 60],
  pa1: [[['wait', 100]], 100],
  pa2: [[['wait', 60]], 60],
  idle: [[['walk', 2], ['wait', 30]], 30],
  still: [[['wait', 25]], 25],
  door: [[['walk', 6.6], ['walk', 7.6], ['wait', 22]], 26],
  // Room 4: chairs, the ladder, then the slide down through the glass.
  run4: [[['walk', 5.2], ['jump', 9.2, 0.65], ['jump', 13.2], ['jump', 17], ['wait', 1], ['ride'], ['wait', 20]], 32],
  // Room 2: along the lane ropes (creeping on them, jumping between).
  run2: [
    [['walk', 3.8, -0.36], ...[0, 1, 2, 3].flatMap((i) => [['creep', 9.37 + 10 * i, i % 2 ? 0.36 : -0.36], ['jump', 13.65 + 10 * i, i % 2 ? -0.36 : 0.36]]), ['wait', 3], ['fall', 3]],
    48,
  ],
  // Room 3: rafts, rings and noodles.
  run3: [
    [['walk', 2.9], ...[0, 1, 2, 3].map((i) => ['jump', 6.5 + i * 3.6]), ...[[23.05, 0], [27.1, 0.45], [31.5, 0.5], [35.63, -0.2], [39.91, -0.98], [44.21, 0]].map(([s, x]) => ['jump', s, x]), ['wait', 4]],
    40,
  ],
  stare1: [[['wait', 2], ['stare', 7]], 14],
  // Fall in off the deck, tread a moment, swim to a ladder and climb out.
  swim1: [[['walk', 5.6], ['swim', 16, 3], ['wait', 1.5], ['walk', 7.3], ['wait', 5]], 18],
  // Fall in and stay in until the thing below takes you.
  // Fall in, dive and hold your breath until it runs out, then swim for a ladder.
  dive: [[['walk', 5.6], ['wait', 1.5], ['dive', 14], ['swim', 14, 2], ['wait', 3]], 30],
  drown: [[['walk', 5.6], ['wait', 25]], 26],
}
const [room = 1, name = 'run1', out = '/tmp/boo-render.wav', muted = ''] = process.argv.slice(2)
const server = await createServer({ root: process.cwd(), base: '/', server: { port: 5199 }, logLevel: 'error' })
await server.listen()
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] })
const page = await browser.newPage()
page.on('console', (m) => console.log('[page]', m.text()))
page.on('pageerror', (e) => console.log('[error]', e.message))
await page.goto('http://localhost:5199/tools/audio/render.html' + (process.env.TRACE ? '?trace' : ''))
await page.waitForFunction(() => window.ready)
const [script, seconds] = scenarios[name]
const b64 = await page.evaluate(([n, s, sec, m]) => window.render(n, s, sec, m), [Number(room), script, seconds, muted ? muted.split(',') : []])
const pcm = Buffer.from(b64, 'base64')
const head = Buffer.alloc(44)
head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVEfmt ', 8)
head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22)
head.writeUInt32LE(48000, 24); head.writeUInt32LE(48000 * 4, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34)
head.write('data', 36); head.writeUInt32LE(pcm.length, 40)
writeFileSync(out, Buffer.concat([head, pcm]))
console.log('wrote', out, (pcm.length / 192000).toFixed(1) + 's')
await browser.close()
await server.close()
