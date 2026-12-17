import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawn, atExit, tick, platform, stare, pumpClock } from '../src/game.js'
import { startRoom } from '../src/levels.js'

function route(n) {
  const glb = readFileSync('public/assets/room' + n + '.glb')
  assert.ok(glb.length < 25000000)
  const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  const blocks = nodes
    .filter((o) => o.extras?.type)
    .map((o) => platform(o.extras, o.translation[0], -o.translation[2]))
  const length = nodes.find((o) => o.name === 'room').extras.length
  const p = spawn(n)
  function step(run = false, slow = false) {
    const keys = new Set()
    if (run) keys.add('KeyW')
    if (slow) keys.add('ShiftLeft')
    tick(p, blocks, n, length, keys, 1 / 120)
    assert.ok(!p.death && p.time < 90, JSON.stringify(p))
  }
  function walk(x, s, slow = false) {
    while (Math.hypot(x - p.x, s - p.s) > 0.04) {
      p.yaw = -Math.atan2(x - p.x, s - p.s)
      step(true, slow)
    }
  }
  function jump(x, s, type) {
    assert.ok(p.grounded)
    p.buffer = 0.1
    walk(x, s)
    while (!p.grounded) step()
    assert.equal(p.grounded.type, type)
  }
  step()
  return { step, walk, jump, p, blocks, finish: () => assert.ok(atExit(p, n, length)) }
}

test('Filter Gallery: save CP2, balance and clear each dropping grille', () => {
  const { walk, jump, p, finish } = route(5)
  walk(0, 1.5)
  assert.equal(p.grounded.type, 'towel')
  walk(0, 4.6)
  const xs = [0, 0.91, -0.38, -0.92]
  for (let i = 0; i < 4; i++) {
    walk(xs[i], 7.1 + 8 * i, true)
    if (i === 3) break
    jump(xs[i], 10 + 8 * i, 'grille')
    jump(xs[i + 1], 13.7 + 8 * i, 'beam')
  }
  jump(0, 35.1, 'tile')
  walk(0, 41.1)
  finish()
})

test('Pump Hall: wait for each circuit, ride through the wake and disembark', () => {
  const { walk, jump, p, blocks, step, finish } = route(6)
  assert.equal(pumpClock(8), pumpClock(11))
  walk(0, 3.6)
  for (const b of blocks.filter((b) => b.type === 'pad')) {
    while (!(b.x < 0 && b.s < b.s0 - 2.3 && b.x > -1.42)) step()
    jump(0, b.s0 - 3.1, 'pad')
    const x = p.x
    while (b.s < b.s0) step()
    assert.ok(p.x > x + 1)
    while (b.s < b.s0 + 2.95) step()
    jump(0, b.s0 + 5.33, 'tile')
  }
  walk(0, 40.1)
  finish()
})

test('Changing Rooms: bench to tipping locker to shower divider, three banks', () => {
  const { walk, jump, p, blocks, step, finish } = route(7)
  walk(0, 3.65)
  for (const b of blocks.filter((b) => ['bench', 'bank', 'partition'].includes(b.type))) {
    jump(b.x + (b.type === 'bank' ? 0.22 : 0), b.s, b.type)
    if (b.type === 'bank') {
      for (let i = 0; i < 30; i++) step()
      assert.ok(p.grounded.roll < -0.05)
    }
  }
  jump(0, 36.6, 'tile')
  walk(0, 42.1)
  finish()
})

test('Drain Shaft: descend all nineteen angled ledges to the Deep End portal', () => {
  const { walk, jump, p, blocks, finish } = route(8)
  for (const b of blocks.filter((b) => b.type === 'ledge')) {
    jump(b.x, b.s, 'ledge')
    assert.equal(p.grounded, b)
  }
  jump(0, 2.6, 'threshold')
  walk(0, -1.2)
  finish()
})

test('Plant links and four-second exposure', () => {
  assert.equal(startRoom('?room=2'), 5)
  for (let i = 1; i <= 4; i++) {
    const n = startRoom('?room=2-' + i)
    assert.equal(n, i + 4)
    const p = spawn(n)
    stare(p, 1, 2, n)
    stare(p, 0, 1, n)
    stare(p, 1, 2.24, n)
    assert.equal(p.death, 0)
    stare(p, 1, 0.02, n)
    assert.ok(p.death)
  }
})

test('a dropped grille takes its rider into the water', () => {
  const { walk, jump, blocks, p } = route(5)
  walk(0, 6.9)
  jump(0, 10, 'grille')
  const grille = p.grounded
  for (let i = 0; i < 180 && !p.death; i++) tick(p, blocks, 5, 39, new Set(), 1 / 120)
  assert.ok(grille.drop > 0.53 && p.death)
})

test('zone entrances and exits are distinct even where the shaft portals overlap', () => {
  assert.ok(atExit({ s: 72, ride: 1 }, 4, 72))
  assert.equal(atExit(spawn(8), 8, 32), false)
  assert.equal(atExit({ s: -2, y: 12.1, grounded: { type: 'threshold' } }, 8, 32), false)
})
