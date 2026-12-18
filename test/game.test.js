import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { player, tick, stare, platform, gazeRate } from '../src/game.js'

const step = 1 / 120
function route(n) {
  const bytes = readFileSync('public/assets/room' + n + '.glb')
  const { nodes } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
  const blocks = nodes
    .filter((b) => b.extras?.type)
    .map((b) => platform(b.extras, b.translation[0], -b.translation[2], n))
  const length = nodes.find((b) => b.name === 'room').extras.length
  const p = player(n === 1 ? -4 : -2)
  function move(to, x = 0, jump = false, slow = false) {
    if (jump) {
      // Release movement to land near the centre on shorter transfers.
      for (let i = 0; !p.grounded && i < 48; i++) tick(p, blocks, n, length, new Set(), step)
      assert.ok(p.grounded, JSON.stringify({ to, x, p }))
      p.buffer = 0.1
    }
    const keys = new Set(['KeyW'])
    if (slow) keys.add('ShiftLeft')
    const start = p.time
    while (p.s < to - 0.001) {
      if (!p.ride) p.yaw = -Math.atan2(x - p.x, Math.max(0.35, to - p.s))
      tick(p, blocks, n, length, keys, step)
      if (p.death || p.time - start > 12)
        assert.fail(JSON.stringify({ to, x, s: p.s, y: p.y, swimming: p.swimming }))
    }
  }
  return { p, move, length }
}
test('Turnstiles – walk through gate and jump each gap', () => {
  const { move, length } = route(1)
  move(3)
  for (const [i, x] of [0.3, 1.4, 0.4, -0.9, -1.5, -0.2].entries()) move(6.95 + i * 3.65, x, true)
  move(length + 2, 0, true)
})
test('Lap Pool – ten ropes and nine transfers', () => {
  const { move, length } = route(2)
  move(3.8, -0.36)
  for (let i = 0; i < 10; i++) {
    const x = i % 2 ? 0.36 : -0.36
    move(9.37 + 10 * i, x)
    move(13.65 + 10 * i, i === 9 ? 0 : -x, true)
  }
  move(length + 2)
})
test('ropes and rafts ride the actual readback current and slope independently of stare', () => {
  const p = player(11)
  const rope = platform({ type: 'rope', w: 0.15, l: 8, top: 0.32 }, 0, 38)
  const raft = platform({ type: 'raft', w: 1.8, l: 2, top: 0.33 }, 0, 44)
  const input = new Set()
  function sample() {
    p.y = 5
    p.vy = 0
    tick(p, [rope, raft], 2, 108, input, step)
  }
  for (let i = 0; i < 120; i++) sample()
  assert.ok(Math.abs(rope.x) < 0.006)
  assert.ok(Math.abs(raft.y - raft.top) < 0.007)
  assert.ok(Math.abs(raft.tilt) < 0.001)
  let drift = 0,
    tilt = 0
  for (let i = 0; i < 720; i++) {
    p.sea.stream = true
    p.sea.u.fill(0.42)
    for (let j = 0; j < p.sea.h.length; j++)
      p.sea.h[j] = 0.01 * ((j % p.sea.nx) * p.sea.dx + p.sea.d.left)
    sample()
    drift = Math.max(drift, Math.hypot(rope.x, rope.s - rope.s0))
    tilt = Math.max(tilt, Math.abs(raft.roll))
  }
  assert.ok(drift > 0.01 && tilt > 0.001, JSON.stringify({ drift, tilt }))
})

test('Kiddie Fountains – stairs, low drop, both rings, noodles and rafts', () => {
  const { move, length } = route(3)
  move(2.9)
  for (let i = 0; i < 4; i++) move(6.5 + i * 3.6, 0, true)
  for (const [s, x] of [
    [23.05, 0],
    [27.1, 0.45],
    [31.5, 0.5],
    [35.63, -0.2],
    [39.91, -0.98],
    [44.21, 0],
  ])
    move(s, x, true)
  move(length + 2, 0, true)
})
test('Slide Tower – three chairs, ladder, slide and exit', () => {
  const { move, p, length } = route(4)
  move(5.2)
  move(9.2, 0.65, true)
  move(13.2, 0, true)
  move(17, 0, true)
  move(length)
  assert.ok(p.ride && p.y < -10)
})
test('only centred creature coverage counts, with extra danger under the eye', () => {
  const samples = new Uint8Array(100).fill(255)
  assert.equal(gazeRate(samples, false), 1)
  assert.equal(gazeRate(samples, true), 1.06)
  samples[48] = 0
  assert.equal(gazeRate(samples, true), 0)
  samples.fill(0)
  samples[48] = 128
  assert.ok(gazeRate(samples, false) > 0 && gazeRate(samples, false) < 0.04)
})

test('exposure accumulates proportionally, drains only at zero and attacks at six', () => {
  const p = player()
  stare(p, 1 / 3, 19)
  stare(p, 0, 1)
  assert.equal(p.stare, 1.75)
  stare(p, 1, 13.4)
  assert.equal(p.death, 0)
  stare(p, 1, 0.1)
  assert.ok(p.death)
})

test('the tide carries through a glance away before retreating', () => {
  const p = player()
  for (let i = 0; i < 600; i++) stare(p, 1, step)
  const height = p.tide
  const meter = p.stare
  assert.ok(height < meter && height > 1.2)
  for (let i = 0; i < 18; i++) stare(p, 0, step)
  assert.ok(p.tide > height && p.stare < meter)
  for (let i = 0; i < 240; i++) stare(p, 0, step)
  assert.ok(p.tide < height && p.tideVelocity < 0)
})

test('ground speed, instant stop, slow walk, coyote jump and buffered landing', () => {
  const floor = platform({ type: 'tile', top: 0.5, w: 4, l: 4 }, 0, 0)
  const p = player(0)
  const run = (frames, ...codes) => {
    for (let i = 0; i < frames; i++) tick(p, [floor], 1, 30, new Set(codes), step)
  }
  run(1, 'KeyW')
  assert.equal(p.vs, 4)
  run(1)
  assert.equal(p.vs, 0)
  run(1, 'KeyW', 'ShiftRight')
  assert.equal(p.vs, 1.6)
  p.s = 2.29
  run(8, 'KeyW')
  assert.equal(p.grounded, null)
  p.buffer = 0.1
  run(1, 'KeyS')
  assert.ok(p.vy > 4.79)
  run(114, 'KeyS')
  assert.ok(p.vy < 0)
  p.buffer = 0.1
  run(11)
  assert.ok(p.vy > 4.3)
})

test('falling below the surface starts swimming and an expired coyote jump cannot rescue it', () => {
  const p = player(0)
  p.coyote = 0.08
  for (let i = 0; i < 48; i++) {
    if (i === 12) p.buffer = 0.1
    tick(p, [], 1, 30, new Set(), step)
    if (p.death) break
  }
  assert.ok(p.swimming && !p.death && !p.coyote && p.y <= -0.05)
})

test('a full-speed jump peaks 1.25 m up and carries 4.1 m on level ground', () => {
  const floor = platform({ type: 'tile', top: 0.5, w: 4, l: 20 }, 0, 0)
  const p = player(0)
  p.grounded = floor
  p.buffer = 0.1
  const keys = new Set(['KeyW'])
  let peak = 0
  for (let i = 0; i < 150; i++) {
    tick(p, [floor], 1, 30, keys, step)
    peak = Math.max(peak, p.y - floor.top)
    if (p.grounded) break
  }
  assert.equal(p.grounded, floor)
  assert.ok(Math.abs(peak - 1.25) < 0.001)
  assert.ok(Math.abs(p.s - 4.1) < 4 * step + 0.0001)
})
