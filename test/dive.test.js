import { test } from 'node:test'
import assert from 'node:assert/strict'
import { player, tick } from '../src/game.js'
import { basinFor } from '../src/buoyancy.js'
import { plunge } from '../src/swimming.js'
const dt = 1 / 120
const keys = new Set()
function run(p, time, ...buttons) {
  const input = new Set(buttons)
  for (let i = 0; i < time * 120; i++) tick(p, [], 1, 32, input, dt)
}
for (const y of [1, 2, 3])
  test('feet-first drop from ' + y + ' m slows before returning to the surface', () => {
    const p = player(9)
    p.y = y
    let low = 0,
      turn,
      slow,
      emerged
    for (let i = 0; i < 720; i++) {
      tick(p, [], 1, 32, keys, dt)
      if (!p.swimming) continue
      const head = p.y + 1.65
      if (head < low) {
        low = head
        turn = p.swimTime
      }
      if (p.vy > -1) slow ??= p.swimTime
      if (low < -0.8 && head > 0) emerged ??= p.swimTime
    }
    assert.ok(Math.abs(p.entrySpeed - Math.sqrt(19 * y)) < 0.12)
    assert.ok(slow >= 0.5 && slow < 1 && turn < 1.2)
    assert.ok(low < -0.88 && low > -2)
    assert.ok(emerged < 5 && Math.abs(p.y + 1.565) < 0.09)
  })
function submerged() {
  const p = player(7)
  basinFor(p, 1, 32, [])
  p.sea.stream = true
  p.y = -4
  plunge(p)
  p.entering = false
  p.diving = true
  return p
}
test('underwater strokes give a sustained cruise with momentum and drag', () => {
  const p = submerged()
  run(p, 1, 'KeyW')
  const start = p.s
  let high = 0,
    low = 2
  for (let i = 0; i < 720; i++) {
    run(p, dt, 'KeyW')
    high = Math.max(high, p.vs)
    low = Math.min(low, p.vs)
  }
  assert.ok((p.s - start) / 6 > 1 && (p.s - start) / 6 < 1.5 && high - low > 0.3)
  const v = p.vs
  run(p, 0.1)
  assert.ok(p.vs > 0 && p.vs < v)
  run(p, 1)
  assert.ok(p.vs < 0.25 && p.vy > 0 && p.vy < 0.3)
})
test('pitch steers forward and backward, strafe stays horizontal, dive and ascend override pitch', () => {
  const p = submerged()
  p.pitch = -1.3
  run(p, 1, 'KeyW')
  assert.ok(p.vy < -0.6 && p.s > 7)
  run(p, 1, 'KeyS')
  assert.ok(p.vy > 0.6)
  run(p, 1, 'KeyD')
  assert.ok(p.vx > 0.7)
  run(p, 1, 'KeyA')
  assert.ok(p.vx < -0.7)
  for (const down of ['KeyC', 'ControlLeft', 'ControlRight']) {
    const q = submerged()
    run(q, 1, down)
    assert.ok(q.vy < -0.65)
    run(q, 1, 'Space')
    assert.ok(q.vy > 0.65)
  }
})
test('air runs out after 38 s and forces ascent even when holding dive', () => {
  const p = submerged()
  p.sea.access = { masonry: [{ x: 0, s: 7, w: 2, l: 2 }], ladders: [] }
  run(p, 35)
  assert.ok(p.air > 0 && p.air < 0.1 && !p.gasp && p.y + 1.75 <= -0.56)
  run(p, 4, 'ControlLeft')
  assert.ok(p.gasp && p.vy > 0)
  p.sea.access.masonry = []
  run(p, 7)
  assert.ok(p.y > -1.65 && p.air > 0.5 && !p.gasp)
})
test('diving into the real hide ends a swim', () => {
  const p = submerged()
  p.sea.bed.fill(-2.55)
  run(p, 0.6, 'KeyC')
  assert.ok(p.death)
})


test('vertical legs contact the hide before a horizontal diver at the same eye height', () => {
  for (const diving of [false, true]) {
    const p = submerged()
    p.diving = diving
    p.sea.bed.fill(-3.4)
    run(p, dt)
    assert.equal(!!p.death, !diving)
  }
})
