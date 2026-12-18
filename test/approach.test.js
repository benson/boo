import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn, stare, gazeRate, advancePatrol } from '../src/game.js'
import { waterSource, expression } from '../src/ocean.js'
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

test('recognition blink and refocus follow the stare even late in a room', () => {
  for (const start of [0, 8.5, 52.2]) {
    const p = spawn(2)
    p.time = start
    let frame = 0
    function advance(seconds, rate = 1) {
      while (frame < Math.round(60 * seconds)) {
        p.time = start + ++frame / 60
        stare(p, rate, 1 / 60, 2)
      }
      return expression(p.time, p.stare, p.time - (p.blinkAt ?? p.time))
    }
    assert.equal(advance(11).lid, 0)
    const open = advance(12.1)
    assert.ok(open.lid < 0.01)
    assert.ok(advance(13).lid > 0.5)
    const closed = advance(13.8)
    assert.equal(closed.lid, 1)
    const reopening = advance(14.8)
    assert.ok(reopening.lid > 0.5 && reopening.lid < 1)
    const glance = advance(16.1)
    assert.equal(glance.lid, 0)
    assert.ok(glance.shift > 0.18)
    const settled = advance(17.5)
    assert.ok(Math.abs(settled.shift) < 0.004)
    assert.ok(settled.dilation > open.dilation + 0.6)
    assert.equal(p.death, 0)
  }
})

test('glancing away cannot rewind the lid or restart the blink', () => {
  const p = spawn(1)
  Object.assign(p, { time: 40, stare: 3.79 })
  stare(p, 1, 0.1)
  assert.equal(p.blinkAt, 40)
  p.time += 1
  stare(p, 0, 1)
  p.time += 1
  stare(p, 1, 1)
  assert.equal(p.blinkAt, 40)
  p.time += 11
  stare(p, 0, 11)
  assert.equal(p.blinkAt, undefined)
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
      // The displaced volume must sit directly over the world-space pole.
      if (basin.volumes[3]) {
        loaded = true
        assert.ok(Math.abs(basin.volumes[0] - fixed.x) < 1e-5)
        assert.ok(Math.abs(basin.volumes[1] - fixed.s) < 1e-5)
      }
    }
    assert.ok(loaded)
  }
})
