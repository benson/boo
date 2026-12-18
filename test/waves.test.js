import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Basin, dt, fluidStep, speed, grid, domain } from '../src/waves.js'
import { solve, travelLimit, land } from '../src/buoyancy.js'
import { tiers } from '../src/quality.js'
import { platform, player, crest } from '../src/game.js'

const calm = () => 0
const step = (p, list, n = 1, L = 32) => {
  p.time += dt
  solve(p, list, n, L, n === 10 ? crest : calm)
}
test('a crest reflects at a solid wall but dissipates in the portal', () => {
  const pulse = (x) => {
    const sea = new Basin(11, 50)
    sea.impulse(x, 1.48, 0.44, 6)
    const at = (i, s) => {
      while (sea.time < i * dt - 0.001) sea.step()
      return sea.sample(x, s)
    }
    return [at(42, 0.04), at(78, 1.48), at(300, 1.48)]
  }
  const [wall, echo, rest] = pulse(4)
  const [opening, leak] = pulse(0)
  assert.ok(wall > 0.13 && echo > 0.02 && Math.abs(rest) < 0.002)
  assert.ok(Math.abs(opening) < 0.01 && Math.abs(leak) < 0.003)
})
test('off-centre payload creates list, landing launches waves and hulls separate', () => {
  const hull = (x) => platform({ type: 'raft', w: 1.8, l: 2, top: 0.33 }, x, 12)
  const p = player(12),
    a = hull(0),
    b = hull(1.74),
    c = hull(8)
  p.grounded = a
  p.x = 0.45
  const bodies = [a, b, c]
  for (let i = 0; i < 60; i++) step(p, bodies)
  assert.ok(a.roll < -0.01 && a.y < a.top - 0.01)
  assert.ok(a.x < 0 && b.x > b.x0 && c.x < c.x0)
  land(p, a, 4)
  step(p, bodies)
  assert.ok(p.sea.bursts.length > 0 && Math.min(...p.sea.h) < -0.01)
})
test('suspended deck is unaffected until a crest reaches its keel', () => {
  const p = player(10)
  const tray = platform({ type: 'wet', w: 1.85, l: 2, top: 0.5 }, 0, 10)
  step(p, [tray])
  p.sea.impulse(0.75, 10.78, 0.75, 0.1)
  step(p, [tray])
  assert.equal(tray.y, 0.5)
  p.sea.impulse(0.75, 10.78, 0.75, 12)
  for (let i = 0; i < 5; i++) step(p, [tray])
  assert.ok(tray.y > 0.5 && tray.x < 0 && tray.roll > 0)
})
test('replaying the same pressure, fountain and impact inputs gives identical fields', () => {
  function replay() {
    const p = player(23)
    for (let i = 0; i < 180; i++) {
      p.stare = i / 30
      if (i === 144) p.sea.impact(1, 22, 4)
      step(p, [], 3, 47)
    }
    return p.sea
  }
  const a = replay(),
    b = replay()
  assert.deepEqual(a.h, b.h)
  assert.deepEqual(a.bursts, b.bursts)
  assert.ok(Math.max(...a.h) > 0.15)
})

test('falling spray returns once and excites secondary ripples only on contact', () => {
  const sea = new Basin(11, 25)
  sea.splash(0, 10, 0.08, 3)
  for (let i = 0; i < 20; i++) sea.step()
  assert.equal(Math.max(...sea.h), 0)
  const launched = sea.drops.length
  assert.ok(launched > 0)
  for (let i = 0; i < 31; i++) sea.step()
  assert.ok(sea.drops.length < launched && Math.min(...sea.h) < -0.0005)
  for (let i = 0; i < 30; i++) sea.step()
  assert.equal(sea.drops.length, 0)
  assert.equal(sea.bursts.length, 1)
})
test('a long pressure front precedes breaking chop on the Turnstiles approach', () => {
  const p = player(3.55)
  p.phase = 0
  // Use the actual 18 second approach. A reflected crest can cancel
  // another at a single instant, so compare peak slopes over windows.
  const stages = Array.from({ length: 3 }, () => ({ height: 0, slope: 0 }))
  for (let i = 0; i < 1080; i++) {
    p.stare = i / 180
    step(p, [])
    const { h, dx, nx } = p.sea
    const phase = stages[i < 360 ? 0 : i < 660 ? 1 : 2]
    for (let j = 0; j < h.length; j++) {
      phase.height = Math.max(phase.height, h[j])
      if (j % nx) phase.slope = Math.max(phase.slope, Math.abs(h[j] - h[j - 1]) / dx)
    }
  }
  const [idle, ripple, heave] = stages
  assert.ok(
    idle.height < 0.03 && ripple.height > 0.05 && heave.height > 2 * ripple.height,
    JSON.stringify(stages),
  )
  assert.ok(heave.slope > ripple.slope && ripple.slope > idle.slope, JSON.stringify(stages))
})

function load(n) {
  const file = readFileSync('public/assets/room' + n + '.glb')
  const { nodes } = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
  return {
    length: nodes.find((o) => o.name === 'room').extras.length,
    blocks: nodes
      .filter((o) => o.extras?.type)
      .map((o) => platform(o.extras, o.translation[0], -o.translation[2], n)),
  }
}
// Test all authored transfers even at opposing hard stops. This is
// independent of a particular route replay, tick phase or quality tier.
for (let n = 1; n <= 12; n++)
  test('room ' + n + ' – crest loads and jump budget at all five stages', () => {
    const { blocks, length } = load(n)
    for (const tier of Object.values(tiers)) {
      const { dx, ds } = grid(domain(n, length), tier.grid)
      assert.ok((speed * fluidStep) ** 2 * (1 / dx ** 2 + 1 / ds ** 2) < 1)
    }
    let route = blocks
      .filter(
        (b) =>
          !['towel', 'barrier', 'rim', 'down'].includes(b.type) && (n !== 2 || Math.abs(b.x) < 1),
      )
      .sort((a, b) => a.s - b.s)
    if (n === 8) route = [blocks.at(-2), ...blocks.filter((b) => b.type === 'ledge'), blocks.at(-1)]
    // Preserve nominal footprints, separate from the free simulation.
    const path = route.map((b) => ({ ...b }))
    const p = player(n === 2 ? 28 : n === 3 ? 22 : 10)
    for (const stage of [0, 4.4, 5.05, 5.53, 5.99]) {
      for (let k = 0; k < 45; k++) {
        p.stare += (stage - p.stare) / (45 - k)
        if (k === 30) p.sea.impact(0.7, p.s, 6)
        step(p, blocks, n, length)
        for (const b of p.sea.bodies) {
          const [horizontal, vertical] = travelLimit(b, n)
          assert.ok(Math.hypot(b.rig.dx, b.rig.ds) <= horizontal + 1e-7)
          const excursion =
            Math.abs(b.rig.dz) +
            Math.abs(Math.tan(b.roll)) * (b.w / 2 + 0.3) +
            Math.abs(Math.tan(b.tilt)) * (b.l / 2 + 0.3)
          assert.ok(excursion <= vertical + 1e-7)
        }
      }
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i]
        if ((n === 4 && b.type === 'tile') || b.type === 'stage') continue // ladder dismounts
        const [dx, dy] = travelLimit(a, n),
          [ex, ey] = travelLimit(b, n)
        const rise =
          (['seat', 'ladder'].includes(b.type) ? b.base : b.top) -
          a.top +
          dy +
          ey +
          (a.type === 'rope' ? 0.2 : 0)
        // The pads transfer at the near and far extremes of the orbit.
        const pump = a.type === 'pad' || b.type === 'pad' ? 3.1 : 0
        const span =
          n === 8
            ? Math.hypot(a.s - b.s, a.x - b.x) - Math.min(a.w, a.l) / 2 - Math.min(b.w, b.l) / 2
            : Math.hypot(a.x - b.x, Math.max(0, b.s - a.s - pump - (a.l + b.l) / 2))
        const reach = 2.05 * (1 + Math.sqrt(1 - rise / 1.25))
        assert.ok(reach > span + dx + ex, JSON.stringify({ stage, i, rise, span, reach }))
      }
    }
  })
