// Run with Playwright on NODE_PATH or installed locally. No input events,
// pointer lock or audio. Exercise the live GLBs, physics, camera and gaze.
import { createServer } from 'vite'
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const server = await createServer({
  server: { host: '127.0.0.1', open: false },
  plugins: [
    {
      name: 'route-probe',
      transform(code, id) {
        if (id.endsWith('/src/main.js'))
          return (
            code +
            `
      import {crest} from './game.js'
      window.check={change,render,renderer,tick,stare,atExit,crest,get room(){return room},get p(){return p}}
    `
          )
      },
    },
  ],
})
await server.listen()
const out = process.env.SHOTS || 'art/turnstiles/build/review'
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
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.location().url.endsWith('favicon.ico')) errors.push(m.text())
  })
  await page.goto(server.resolvedUrls.local[0] + '?room=1')
  await page.waitForFunction(() => !document.querySelector('#play').disabled)
  const rooms = process.argv.slice(2).map(Number)
  for (const n of rooms.length ? rooms : Array.from({ length: 13 }, (_, i) => i + 1)) {
    const { shots, ...report } = await page.evaluate(run, {
      n,
      stride: Number(process.env.STRIDE || 2),
    })
    for (const [name, data] of Object.entries(shots))
      writeFileSync(
        out + '/' + String(n).padStart(2, '0') + '-' + name + '.png',
        Buffer.from(data.split(',')[1], 'base64'),
      )
    console.log(n, JSON.stringify(report))
    if (report.gaps?.some((g) => g < 0.45)) throw Error('Insufficient horizontal margin')
    if (errors.length || report.error) throw Error([...errors, report.error].join('\n'))
  }
} finally {
  await browser.close()
  await server.close()
}

async function run({ n, stride }) {
  const { change, tick, stare, render, renderer, atExit, crest } = window.check
  await change(n)
  const { room, p } = window.check,
    { blocks, length } = room
  const shots = {},
    gaps = []
  const gl = renderer.getContext()
  let frames = 0,
    steps = 0,
    peak = 0,
    launch,
    spent = 0
  const take = (name, pitch = p.pitch, yaw = p.yaw) => {
    const old = [p.pitch, p.yaw]
    Object.assign(p, { pitch, yaw })
    render()
    shots[name] = renderer.domElement.toDataURL()
    ;[p.pitch, p.yaw] = old
  }
  const step = (run = false, slow = false) => {
    const was = p.grounded
    const takeoff = p.buffer > 0 && was ? { x: p.x, s: p.s, y: p.y } : null
    const keys = new Set()
    if (run) keys.add('KeyW')
    if (slow) keys.add('ShiftLeft')
    tick(p, blocks, n, length, keys, 1 / 120)
    if (takeoff && !p.grounded && p.vy > 0) launch = takeoff
    if (launch && p.ladder) {
      if (p.ladder.type === 'down') throw Error('Jumped onto a descent')
      // The tower climbs three metres automatically once the next ladder catches.
      gaps.push(+(4.1 - Math.hypot(p.x - launch.x, p.s - launch.s)).toFixed(2))
      launch = null
    }
    if (p.grounded && launch) {
      // Horizontal budget at landing height minus distance from takeoff
      // to nearest point of the target surface. Ignore capsule overhang.
      const b = p.grounded,
        a = b.angle || 0,
        x = b.x - launch.x,
        s = b.s - launch.s
      const dx = Math.max(0, Math.abs(x * Math.cos(a) + s * Math.sin(a)) - b.w / 2)
      const ds = Math.max(0, Math.abs(s * Math.cos(a) - x * Math.sin(a)) - b.l / 2)
      const distance = b.type === 'ring' ? Math.hypot(x, s) - 0.99 : Math.hypot(dx, ds)
      const range = 2.05 * (1 + Math.sqrt(Math.max(0, 1 - (p.y - launch.y) / 1.25)))
      if (p.y - launch.y > 1.25) throw Error('Unreachable landing')
      gaps.push(+(range - distance).toFixed(2))
      launch = null
    }
    if (n === 6 && p.time >= 9 && p.time < 9 + 1 / 120) take('stall', -0.93, -0.1)
    if (++steps % stride === 0) {
      const t = performance.now()
      const rate = render()
      if (!p.ride) stare(p, rate, stride / 120, n)
      peak = Math.max(peak, p.stare)
      // Synchronize the GPU periodically even in views with no gaze readback.
      if (frames % 30 === 0) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      spent += performance.now() - t
      frames++
    }
    if (p.death || p.time > 95) throw Error('blocked at ' + [p.x, p.s, p.y, p.time, p.stare])
  }
  const walk = (x, s, slow = false) => {
    while (Math.hypot(x - p.x, s - p.s) > 0.04) {
      p.yaw = -Math.atan2(x - p.x, s - p.s)
      step(true, slow)
    }
  }
  const jump = (x, s) => {
    if (!p.grounded) throw Error('missing support at ' + p.s)
    p.buffer = 0.1
    walk(x, s)
    while (!p.grounded) step()
  }
  const go = (s, x = 0, leap = false, slow = false) => {
    if (leap) {
      while (!p.grounded) step()
      p.buffer = 0.1
    }
    while (p.s < s - 0.001) {
      if (!p.ride) p.yaw = -Math.atan2(x - p.x, Math.max(0.35, s - p.s))
      step(true, slow)
    }
  }
  const path = (...types) => blocks.filter((b) => types.includes(b.type))
  try {
    p.pitch = n === 12 ? -0.48 : n === 8 ? -0.32 : n === 13 ? 0 : -0.19
    step()
    if (n === 1) {
      go(3)
      take('gate')
      for (const [i, x] of [0.3, 1.4, 0.4, -0.9, -1.5, -0.2].entries()) go(6.95 + i * 3.65, x, true)
      go(length + 2, 0, true)
    }
    if (n === 2) {
      go(3.8, -0.36)
      take('lanes')
      for (let i = 0; i < 10; i++) {
        const x = i % 2 ? 0.36 : -0.36
        go(9.37 + 10 * i, x, false, true)
        if (i === 2) take('crossing', -0.93, 0)
        go(13.65 + 10 * i, i === 9 ? 0 : -x, true)
        if (i === 2) {
          while (!p.grounded) step()
          p.pitch = -1.03
          p.yaw = -0.69
          const start = p.time
          for (const [value, label] of [
            [1.8, 'notice'],
            [4, 'silence'],
            [5.25, 'rising'],
          ]) {
            while (p.stare < value) {
              step()
              if (p.time - start > 10) throw Error('Gaze did not build at ' + p.stare)
            }
            take(label)
          }
          p.pitch = 0
          while (p.stare > 0) step()
          p.pitch = -0.19
        }
      }
      go(length + 2)
    }
    if (n === 3) {
      go(2.9)
      for (let i = 0; i < 4; i++) go(6.5 + i * 3.6, 0, true)
      take('floats', -0.48)
      for (const [s, x] of [
        [23.05, 0],
        [27.1, 0.45],
        [31.5, 0.5],
        [35.63, -0.2],
        [39.91, -0.98],
        [44.21, 0],
      ]) {
        go(s, x, true)
        if (s === 23.05) take('toys', -0.71, 0)
      }
      go(length + 2, 0, true)
    }
    if (n === 4) {
      go(5.2)
      take('climb', 0)
      go(9.2, 0.65, true)
      go(13.2, 0, true)
      go(17, 0, true)
      go(49)
      take('tunnel')
      go(60)
      take('glass')
      go(length)
    }
    if (n === 5) {
      walk(0, 4.6)
      take('gallery')
      const xs = [0, 0.91, -0.38, -0.92]
      for (let i = 0; i < 4; i++) {
        walk(xs[i], 7.1 + 8 * i, true)
        if (i < 3) {
          jump(xs[i], 10 + 8 * i)
          jump(xs[i + 1], 13.7 + 8 * i)
        }
      }
      jump(0, 35.1)
    }
    if (n === 6) {
      walk(0, 3.6)
      take('pumps')
      for (const b of path('pad')) {
        while (!(b.x < 0 && b.s < b.s0 - 2.3 && b.x > -1.42)) step()
        jump(0, b.s0 - 3.1)
        while (b.s < b.s0) step()
        if (b.s0 === 9) take('wake', -0.75, -0.25)
        while (b.s < b.s0 + 2.95) step()
        jump(0, b.s0 + 5.33)
      }
    }
    if (n === 7) {
      walk(0, 3.65)
      take('lockers')
      for (const b of path('bench', 'bank', 'partition')) {
        jump(b.x + (b.type === 'bank' ? 0.22 : 0), b.s)
        if (b.type === 'bank') for (let i = 0; i < 30; i++) step()
      }
      jump(0, 36.6)
    }
    if (n === 8) {
      take('shaft')
      for (const b of path('ledge')) {
        jump(b.x, b.s)
        if (b.s > 26 && b.x > 7) take('oculus', -0.18, 0.74)
        if (b.s > 28 && b.x > 3) take('arms', -0.04, 0.78)
      }
      jump(0, 2.6)
      walk(0, -1.2)
    }
    if (n >= 9 && n <= 11) {
      walk(0, 3.6)
      take('path')
      for (const b of path('marker', 'wash', 'refuge', 'shadow')) {
        if (b.type === 'wash')
          while (crest(p.time + 1.16, b.s) > 0.1 || crest(p.time + 1.5, b.s) > 0.16) step()
        jump(b.x, b.s)
        if (b.type === 'wash') walk(b.x, b.s + 0.34)
        if (b.s >= 19 && b.s < 22) take('middle', -0.38, 0)
      }
      jump(0, length - 3.65)
    }
    if (n === 12) {
      walk(0, 3.6)
      take('dive')
      for (const [i, b] of path('board').entries()) {
        jump(b.x, b.s - 1.1)
        walk(b.x, b.s + 1.3)
        if (i === 1 || i === 3) {
          if (i === 1) take('ladder', -0.9)
          while (!p.ladder) step(true)
          while (p.ladder) step()
          walk(b.x, b.s + 3.35)
        }
      }
      jump(0, length - 3.65)
    }
    if (n === 13) {
      take('bench')
      walk(0, 7)
      while (p.door < 0.64) step()
      take('threshold')
      while (p.door < 14) step()
      take('ocean', -0.1)
      walk(0, 8.06)
      while (!atExit(p, n, length)) step()
    }
    if (n >= 5 && n <= 12 && n !== 8) walk(0, length + 2.1)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    if (!atExit(p, n, length) || gl.getError()) throw Error('exit or GL failure')
    return { shots, gaps, frames, fps: Math.round((frames * 1000) / spent), peak: +peak.toFixed(2) }
  } catch (e) {
    return { shots, error: e.message }
  }
}
