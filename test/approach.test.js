import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, stare, gazeRate, advancePatrol } from '../src/game.js'
import { waterSource } from '../src/ocean.js'
import { Basin } from '../src/waves.js'

test('a sustained look takes 15–20 seconds in every flooded hall, even with eye contact', () => {
  for (let n = 1; n <= 12; n++)
    for (const watching of [false, true]) {
      const p = spawn(n)
      const rate = gazeRate(new Uint8Array(100).fill(255), watching)
      for (let frame = 0; frame < 21 * 60 && !p.death; frame++) {
        p.time += 1 / 60
        stare(p, rate, 1 / 60, n)
      }
      assert.ok(p.death && p.time >= 15 && p.time <= 20, JSON.stringify({ n, watching, t: p.time }))
      assert.equal(waterSource(p, n, {}).depth, 0)
    }
})

test('walk away from a rising eye without dragging the body or the pressure front', () => {
  for (let n = 1; n <= 12; n++) {
    const still = spawn(n),
      walking = spawn(n)
    still.s = walking.s = 5
    const basin = new Basin(n, 108)
    let last,
      atTurn,
      loaded = false
    for (let i = 0; i < 30 * 60; i++) {
      for (const p of [still, walking]) {
        p.time += 1 / 60
        advancePatrol(p, n, 1 / 60)
        stare(p, i >= 60 && i < 15 * 60 ? 1 : 0, 1 / 60, n)
      }
      if (i >= 12 * 60 && i < 14 * 60) walking.x += 4 / 60
      const point = waterSource(walking, n, {})
      const fixed = waterSource(still, n, {})
      assert.deepEqual(point, fixed)
      if (last) assert.ok(Math.hypot(point.x - last.x, point.s - last.s) * 60 <= 0.53, 'room ' + n)
      if (i === 12 * 60) atTurn = point
      if (i === 14 * 60) assert.ok(walking.x - (point.x - atTurn.x) > 7.8)
      last = point
      basin.count = 0
      basin.displace(point)
      // The primary impulse must sit directly over the world-space pole.
      if (basin.count) {
        loaded = true
        assert.ok(Math.abs(basin.inputs[0] - fixed.x) < 1e-5)
        assert.ok(Math.abs(basin.inputs[1] - fixed.s) < 1e-5)
      }
    }
    assert.ok(loaded)
  }
})
