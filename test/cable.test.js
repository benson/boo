import test from 'node:test'
import assert from 'node:assert/strict'
import { platform, player, tick } from '../src/game.js'
import { rigCable, stepCable, displaced, footing, radius } from '../src/cable.js'
import { Basin } from '../src/waves.js'
import { paddle, plunge } from '../src/swimming.js'
import { column, L as penetration } from '../src/swell.js'

const line = () => platform({ type: 'rope', w: 0.15, l: 8, top: 0.32 }, 0, 8)
test('elliptical floats balance their mass at draft, sink locally, reverse and settle', () => {
  const b = line(),
    sea = new Basin(2, 16),
    p = player(8)
  rigCable(b)
  assert.equal(b.floats.length, 48)
  assert.ok(Math.abs(displaced(radius - b.y) - 1.05) < 0.001)
  const advance = (n) => {
    for (let i = 0; i < n; i++) stepCable(b, p, sea)
  }
  advance(120)
  const idle = b.y
  assert.ok(idle > 0.28 && idle < 0.29)
  p.grounded = b
  advance(21)
  assert.ok(b.y < -0.01)
  assert.ok(b.floats[23].wet > 7)
  assert.ok(b.floats[16].tilt < -0.05 && b.floats[31].tilt > 0.05)
  assert.ok(b.floats[0].y > 0.15)
  p.grounded = null
  advance(22)
  assert.ok(b.y > idle)
  advance(140)
  assert.ok(Math.abs(b.y - idle) < 0.002)
})
test('running transfers load along the wire, stopping or a hard landing starts swimming', () => {
  for (const [speed, run] of [
    [5.2, true],
    [0, false],
    [8, true],
  ]) {
    const b = line(),
      p = Object.assign(player(6), { vy: -speed, y: 0.29 })
    const keys = new Set(run ? ['KeyW'] : [])
    let lowest = 1
    for (let i = 0; i < 144 && !p.swimming; i++) {
      tick(p, [b], 2, 16, keys, 1 / 120)
      if (p.grounded) {
        assert.equal(p.y, footing(b, p.s, 'y') + radius)
        lowest = Math.min(lowest, p.y)
      }
    }
    if (speed === 5.2) {
      assert.ok(p.s > 10.7 && p.grounded === b && lowest < 0.16)
    } else
      assert.ok(
        p.swimming && p.time < (run ? 0.15 : 0.55),
        JSON.stringify([speed, p.s, p.y, p.time]),
      )
  }
})
test('swept columns integrate exactly across partial emergence, depth and reversal', () => {
  for (const y of [-30, -6, -2.01, -1.99, -0.1, 0.5]) {
    const flux = (column(y + 0.001) - column(y - 0.001)) / 0.002
    assert.ok(Math.abs(flux - Math.min(1, Math.exp((y + 2) / penetration))) < 1e-6)
  }
  assert.equal(column(1) - column(0), 1)
  let sum = 0
  for (let i = 0; i < 80; i++) sum += column(-6 + (i + 1) * 0.1) - column(-6 + i * 0.1)
  assert.ok(Math.abs(sum + column(-6) - column(2)) < 1e-10)
})
test('an idle swimmer is carried by the measured surge and follows its elevation', () => {
  const p = player(18)
  p.sea = new Basin(2, 108)
  p.sea.u.fill(0.64)
  p.sea.w.fill(-0.35)
  p.sea.h.fill(0.42)
  p.y = 0.42 - 1.565
  plunge(p)
  for (let i = 0; i < 240; i++) paddle(p, [], 2, 0, 0, 0, 1 / 120)
  assert.ok(p.x > 0.46 && p.s < 17.78)
  assert.ok(Math.abs(p.y - (0.42 - 1.54)) < 0.14)
})
test('a breaking crown pushes individual floats clear of its measured envelope', () => {
  const b = line(),
    p = player(8),
    sea = new Basin(2, 16)
  rigCable(b)
  for (let i = 0; i < 60; i++) {
    for (let k = 0; k < sea.bed.length; k++) {
      const s = (Math.floor(k / sea.nx) + 0.5) * sea.ds
      sea.bed[k] = 0.012 * i - 0.1 * (s - 8) ** 2
    }
    stepCable(b, p, sea)
  }
  for (const f of b.floats) assert.ok(f.y >= f.bed + radius - 1e-6)
  assert.ok(b.floats[23].y > 0.85 && b.floats[0].y < 0.3)
})
