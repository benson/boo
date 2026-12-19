import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { route } from './helpers/route.js'
import { tick, stare, crest } from '../src/game.js'
import { setupAccess } from '../src/ladders.js'
import { grip } from '../src/swimming.js'
import { waterSource } from '../src/ocean.js'

test('Light Hall entry rescues clear the submerged buttresses on both sides', () => {
  const { ladders, masonry } = pool(11)
  const entry = ladders.filter((l) => l.b.s < 0)
  assert.equal(entry.length, 2)
  for (const l of entry) {
    const g = grip(l)
    for (const b of masonry) {
      const along = (b.x - g.x) * l.dx
      if (along > 0 && along < 2.1)
        assert.ok(Math.abs(b.s - g.s) > b.l / 2 + 0.48, 'blocked ascent')
    }
  }
})

const swim = new Set(['KeyW'])
const idle = new Set()
function pool(n) {
  const bytes = readFileSync('public/assets/room' + n + '.glb')
  const { nodes } = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
  const { p, blocks, length } = route(n)
  const access = setupAccess(blocks, n, nodes.find((o) => o.name === 'room').extras.foundations)
  p.sea.access = access
  function step(input) {
    tick(p, blocks, n, length, input, 1 / 120)
    stare(p, 0, 1 / 120, n)
  }
  return { p, step, ...access }
}
for (let n = 1; n <= 12; n++)
  test('room ' + n + ' – rescue coverage, fall, surface and climb', () => {
    const { p, ladders } = pool(n)
    const d = p.sea.d
    const targets = ladders.map(grip)
    for (let x = d.left + 0.25; x < d.right; x += 0.5) {
      for (let s = 0.25; s < d.length; s += 0.5) {
        if (d.round && Math.hypot(x, s - 16) > 14.18) continue
        // At stroke speed this leaves at least four seconds for orientation.
        assert.ok(
          targets.some((g) => Math.hypot(g.x - x, g.s - s) < 14),
          `No exit near ${x},${s}`,
        )
      }
    }
    // Start afresh for each ladder so each moving hull goes through its
    // real buoyancy cycle and all sides of the service galleries are tried.
    for (let index = 0; index < ladders.length; index++) {
      const { p, ladders: fresh, step } = pool(n)
      const l = fresh[index]
      const g = grip(l)
      Object.assign(p, {
        x: g.x + 1.35 * l.dx,
        s: g.s + 1.35 * l.ds,
        y: 0.25,
        vy: -3,
        grounded: null,
        yaw: Math.atan2(l.dx, -l.ds),
      })
      for (let i = 0; i < 75; i++) step(idle)
      assert.ok(p.swimming && p.stare > 0 && !p.death)
      assert.ok(p.vy < 0 && p.y < -1.3, 'entry carries the swimmer under')
      for (let i = 0; i < 450; i++) step(idle)
      // The reference model uses a prescribed breaker in the Wave Pool.
      const surface = p.sea.sample(p.x, p.s) + (n === 10 ? crest(p.time, p.s) : 0)
      // On a falling breaker the swimmer can briefly ride above equilibrium.
      const freeboard = p.y + 1.65 - surface
      assert.ok(
        (freeboard > -0.25 && freeboard < (n === 10 ? 0.65 : 0.43)) ||
          Math.abs(p.y + 1.75 - p.roof) < 1e-6,
        JSON.stringify({ index, surface, y: p.y, roof: p.roof, vy: p.vy }),
      )
      for (let i = 0; i < 960 && !p.grounded && !p.death; i++) step(swim)
      assert.ok(
        !p.death && !p.escape && !p.swimming && p.grounded === l.b,
        JSON.stringify([p.x, p.s, p.y, g]),
      )
      step(idle)
      assert.ok(p.grounded === l.b)
    }
  })

test('looking away cannot stop pursuit in water, contact occurs under the swimmer', () => {
  for (const hot of [0, 5.5]) {
    const { p, step } = pool(2)
    Object.assign(p, { x: 6, s: 82, y: 0, vy: -3, stare: hot, grounded: null })
    for (let i = 0; !p.death && i < 2000; i++) step(swim)
    assert.ok(p.death && Math.abs(p.swimTime - (hot ? 5.5 : 15.5)) < 0.025)
    const source = waterSource(p, 2, {})
    assert.ok(
      source.depth < 0.01 && Math.hypot(source.x - p.x, source.s - p.s) < 0.7,
      JSON.stringify(source),
    )
  }
})
