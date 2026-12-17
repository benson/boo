import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { player, tick, stare, platform } from '../src/game.js'

const step = 1 / 120
function route(n) {
  const bytes = readFileSync('public/assets/room' + n + '.glb')
  const { nodes } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
  const blocks = nodes
    .filter((b) => b.extras?.type)
    .map((b) => platform(b.extras, b.translation[0], -b.translation[2]))
  const length = nodes.find((b) => b.name === 'room').extras.length
  const p = player(n === 1 ? -4 : -2)
  function move(to, x = 0, jump = false, slow = false) {
    if (jump) p.buffer = 0.1
    const keys = new Set(['KeyW'])
    if (slow) keys.add('ShiftLeft')
    const start = p.time
    while (p.s < to - 0.001) {
      if (!p.ride) p.yaw = -Math.atan2(x - p.x, Math.max(0.35, to - p.s))
      tick(p, blocks, n, length, keys, step)
      if (p.death || p.time - start > 12) assert.fail(JSON.stringify({ to, x, p }))
    }
  }
  return { p, move, length }
}
test('Turnstiles – walk through gate and jump each gap', () => {
  const { move, length } = route(1)
  move(3.8)
  for (const [i, x] of [0.3, 1.4, 0.4, -0.9, -1.5, -0.2].entries()) move(7.45 + i * 3.65, x, true)
  move(length + 2, 0, true)
})
test('Lap Pool – ten ropes, including the wake', () => {
  const { move, length } = route(2)
  move(3.8, -0.36)
  for (let i = 0; i < 10; i++) {
    const x = i % 2 ? 0.36 : -0.36
    move(11.4 + 10 * i, x, false, true)
    move(13.65 + 10 * i, i === 9 ? 0 : -x, true)
  }
  move(length + 2)
})
test('Kiddie Fountains – stairs, low drop, both rings, noodles and rafts', () => {
  const { move, length } = route(3)
  move(3.5)
  for (let i = 0; i < 3; i++) move(5.17 + i * 1.5, 0, true)
  move(9.15, 0, true)
  move(9.22, 0, false, true)
  for (const [s, x] of [
    [12.45, 0],
    [15.96, 0.45],
    [18.94, 0.5],
    [21.77, -0.2],
    [25, -0.65],
    [27.55, 0],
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
test('exposure accumulates proportionally, drains only at zero and attacks at six', () => {
  const p = player()
  stare(p, 1 / 3, 6)
  stare(p, 0, 1)
  assert.equal(p.stare, 1.4)
  stare(p, 1, 4.5)
  assert.equal(p.death, 0)
  stare(p, 1, 0.11)
  assert.ok(p.death)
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
  assert.ok(p.vy > 6)
  run(66, 'KeyS')
  assert.ok(p.vy < 0)
  p.buffer = 0.1
  run(11)
  assert.ok(p.vy > 6)
})

test('falling below the surface kills and an expired coyote jump cannot rescue it', () => {
  const p = player(0)
  p.coyote = 0.08
  for (let i = 0; i < 30; i++) {
    if (i === 12) p.buffer = 0.1
    tick(p, [], 1, 30, new Set(), step)
    if (p.death) break
  }
  assert.ok(p.death && p.y <= -0.05)
})
