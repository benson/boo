import test from 'node:test'
import assert from 'node:assert/strict'
import { Bather, slices, sweepBather, side } from '../src/bather.js'
import { Basin, dt, grid } from '../src/waves.js'
import { tiers } from '../src/quality.js'
import { rigCable, stepCable } from '../src/cable.js'
import { locate } from '../src/mpm.js'
import { budgets } from '../src/coupling.js'

function immersed(y) {
  return slices.reduce((v, q) => v + q.area * Math.max(0, Math.min(q.top, -y) - q.bottom), 0)
}
for (const [name, tier] of Object.entries(tiers))
  test(name + ' • the GPU tile returns all swept volume, including the film', () => {
    const sea = new Basin(2, 107)
    const body = new Bather(-3.25, 49, 0.43, 0)
    const geometry = { ...grid(sea.d, tier.grid), left: sea.d.left }
    const initial = immersed(body.y)
    let integral = 0,
      wet = 0
    for (let i = 0; i < 100 && !body.done; i++) {
      if (i === 53) body.withdraw()
      const dive = body.step(sea, dt)
      const { tile } = sweepBather(dive, geometry)
      assert.equal(tile.length, side * side * 2)
      for (let k = 0; k < tile.length; k += 2) integral += tile[k] * geometry.dx * geometry.ds
      const expected = immersed(body.y) - initial - body.pose.water
      assert.ok(Math.abs(integral - expected) < 1e-8)
      wet = Math.max(wet, body.pose.water)
    }
    assert.ok(body.done && wet > 0.0001)
    assert.equal(body.pose.water, 0)
    assert.ok(Math.abs(integral) < 1e-8)
  })

test('a turn can interrupt a rise without teleporting the bather', () => {
  for (const t of [0.15, 0.38, 0.74, 0.92]) {
    const sea = new Basin(6, 38),
      body = new Bather(-3.12, 23, 0, 0)
    while (body.age < t) body.step(sea, dt)
    if (t > 0.8) assert.ok(body.age >= 0.6 && body.y > -0.04)
    const start = body.age
    body.withdraw()
    while (!body.done && body.age < 1.6) {
      body.step(sea, dt)
      assert.ok(Math.abs(body.vy) < 3.1)
    }
    assert.ok(body.age - start >= 0.25 && body.age - start <= 0.4)
    assert.ok(body.y < -0.6)
  }
})

test('a startling plunge leaves a travelling wake, moves the cable and settles without idle zones', () => {
  function run(active) {
    const sea = new Basin(2, 107)
    const m = { config: budgets[0], origins: [] }
    const p = { x: -4, s: 52.21 }
    const lane = { x0: -4, s0: 48, s: 48, l: 8 }
    rigCable(lane)
    if (active) sea.bather = new Bather(-3.25, 49, 0, 0)
    let wake = 0,
      rock = 0,
      feed = false
    for (let i = 0; i < 200; i++) {
      if (i === 48) sea.bather?.withdraw()
      sea.step()
      stepCable(lane, p, sea)
      locate(m, sea, p)
      if (!active || i > 155) assert.ok(!m.origins.some((o) => o.feed))
      feed ||= m.origins.some((o) => o.feed)
      if (i > 70 && i < 125) {
        assert.equal(sea.bather, null)
        wake += sea.sample(-4, 49, sea.v) ** 2
        rock = Math.max(rock, ...lane.floats.map((f) => Math.abs(f.vy)))
      }
    }
    return { wake, rock, feed }
  }
  const idle = run(false),
    plunge = run(true)
  assert.ok(!idle.feed && plunge.feed)
  assert.ok(plunge.wake > idle.wake + 0.0001)
  assert.ok(plunge.rock > idle.rock + 0.0001)
})
