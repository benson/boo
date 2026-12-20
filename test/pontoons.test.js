import { test } from 'node:test'
import assert from 'node:assert/strict'
import { route } from './helpers/route.js'
import { basinFor, land, solve } from '../src/buoyancy.js'
import { section, hulls } from '../src/boundaries.js'
import { grid, dt } from '../src/waves.js'
import { retryPoint } from '../src/game.js'

function tank(n) {
  const { p, blocks, length } = route(n)
  const sea = basinFor(p, n, length, blocks)
  const boats = sea.bodies.filter((b) => b.dock)
  function step() {
    p.time += dt
    solve(p, blocks, n, length, () => 0)
  }
  return { p, sea, boats, step }
}

for (const n of [1, 2, 3, 4]) {
  test('1-' + n + ' uses immersed twin hulls with room for full bridle travel', () => {
    const { boats, sea, step } = tank(n)
    assert.equal(boats.length, [0, 6, 27, 4, 1][n])
    assert.ok(sea.bodies.every((b) => !b.rig.hung))
    for (let i = 0; i < 30; i++) step()
    for (const b of boats) {
      const [a, c] = hulls(b)
      assert.ok(a.x < 0 && c.x > 0 && b.draft > 0 && b.draft < 0.5)
      assert.ok(Math.abs(b.rig.mass - 1000 * (a.keel - b.y) * 2 * a.l * a.w) < 0.01)
      assert.ok(b.members.every((m) => m.rig === b.rig))
      const gap = b.w / 2 + b.rig.travel + 0.09
      assert.ok(b.x - gap > sea.d.left && b.x + gap < sea.d.right)
      for (const q of boats) {
        if (q === b) continue
        assert.ok(
          Math.max(Math.abs(q.x - b.x) - (q.w + b.w) / 2, Math.abs(q.s - b.s) - (q.l + b.l) / 2) >
            b.rig.travel + q.rig.travel,
        )
      }
    }
    for (let i = 0; i < 100; i++) {
      sea.h.fill(0.15)
      sea.u.fill(1.6)
      sea.w.fill(-1)
      step()
    }
    for (const b of boats) {
      assert.ok(b.rig.dz > 0.04)
      const drift = Math.hypot(b.rig.dx, b.rig.ds)
      assert.ok(drift > 0.03 && drift <= b.rig.travel + 1e-6)
    }
  })
}

test('a wet landing dips and rolls the near corner, displaces water and recovers', () => {
  const { p, sea, boats, step } = tank(1)
  const b = boats[0],
    deck = b.members[0]
  const raster = section(sea, grid(sea.d, 192))
  raster.update()
  Object.assign(p, { x: b.x + 0.57, s: b.s - 0.49, grounded: deck })
  land(p, deck, 4.8)
  step()
  raster.update()
  let displaced = 0
  for (let i = 0; i < raster.data.length; i += 4) {
    if (raster.data[i + 1] !== 255) continue
    displaced += (256 * raster.data[i + 2] + raster.data[i + 3] - 32768) / 8192
  }
  assert.ok(displaced > 0)
  for (let i = 0; i < 14; i++) step()
  assert.ok(deck.roll < -0.008 && deck.tilt < -0.008)
  assert.ok(deck.top - deck.y > 0.026 && deck.top - deck.y < 0.078)
  assert.ok(Math.max(...sea.h) > 0.0001)
  p.grounded = null
  for (let i = 0; i < 180; i++) step()
  assert.ok(Math.abs(deck.y - deck.top) < 0.004)
})

test('rope ends follow the moving fairleads, retries keep the authored berth', () => {
  const { sea, boats, step } = tank(2)
  const tied = sea.cables.flatMap((b) => b.ends).filter((e) => e.deck)
  assert.equal(tied.length, 54)
  const b = boats.find((q) => q.s === 53 && q.x === 0)
  b.rig.vs = 0.32
  b.rig.vz = -0.31
  step()
  step()
  for (const e of tied.filter((e) => e.deck.rig === b.rig)) {
    assert.ok(e.y < 0.17 && e.s > e.s0)
    assert.deepEqual(retryPoint(2, e.deck), { x: 0, s: 53, y: 0.5, crossing: 25 })
  }
})
