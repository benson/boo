import { locate } from '../src/mpm.js'
import { budgets } from '../src/coupling.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { route } from './helpers/route.js'
import { setupAccess } from '../src/ladders.js'
import { stare } from '../src/game.js'
import { advanceGrab, corridor, clearance } from '../src/grab.js'
import { solve } from '../src/buoyancy.js'

function pool(n) {
  const r = route(n)
  const f = readFileSync('public/assets/room' + n + '.glb')
  r.p.sea.access = setupAccess(
    r.blocks,
    n,
    JSON.parse(f.subarray(20, 20 + f.readUInt32LE(12))).nodes.find((o) => o.name === 'room').extras
      .foundations,
  )
  return r
}

test('a vertical exit into water is reachable from each landing in the twelve wet rooms', () => {
  for (let n = 1; n <= 12; n++) {
    const { p, blocks } = pool(n)
    for (const b of blocks) {
      if (['barrier', 'ladder', 'slide', 'down'].includes(b.type)) continue
      Object.assign(p, { x: b.x, s: b.s, y: b.y, grounded: b })
      const path = corridor(p, p.sea, blocks)
      const msg = [n, b.type, b.x, b.s].join(' ')
      assert.ok(path && path.free > 0.38, msg)
      const x = p.x + path.d * path.dx,
        s = p.s + path.d * path.ds
      for (const q of blocks)
        if (q.y <= p.y + 2.3 && !['towel', 'down'].includes(q.type))
          assert.ok(clearance(q, x, s) > 0.3, msg)
    }
  }
})
function setup(n) {
  const { p, blocks, length } = pool(n)
  const b =
    n === 2
      ? blocks.find((b) => b.x === 4 && b.s === 33)
      : blocks.find((b) => b.type === 'beam' && b.s === 14)
  Object.assign(p, {
    x: b.x,
    s: b.s,
    y: b.y,
    grounded: b,
    pitch: -1,
    yaw: n === 5 ? 1.3 : 0,
    stare: 4.24,
  })
  p.sea.stream = true
  function step() {
    if (p.death) p.death += 1 / 60
    else p.time += 1 / 60
    solve(p, blocks, n, length, () => 0)
  }
  return { p, b, step }
}
for (const n of [2, 5])
  test(
    'deck ' + n + ' sheds water before lock, pulls over the lip, then immerses the camera',
    () => {
      const { p, b, step } = setup(n)
      let wet = false,
        bent = false,
        immersed = false,
        sawWindow = false,
        down = false
      for (let i = 0; i < 830; i++) {
        if (!p.death) stare(p, 1, 1 / 60, n)
        step()
        const g = p.grab
        if (!p.death && g?.rain.length) wet = true
        if (b.rig && Math.abs(b.roll) > 0.06) bent = true
        if (!p.death) continue
        if (p.y < b.y - 0.25) assert.ok(clearance(b, p.x, p.s) > 0.27)
        if (p.y + 1.65 < 0) {
          immersed = true
          if (p.pitch > 1) sawWindow = true
          if (sawWindow && p.pitch < -1) down = true
        }
        if (g?.end <= p.death) break
      }
      assert.ok(wet && immersed && sawWindow && down)
      assert.ok(n !== 5 || bent)
      assert.ok(p.death < 8 && p.grab.end <= p.death)
    },
  )
test('leaving the reach and dropping gaze both evade the lock', () => {
  for (const dodge of [true, false]) {
    const { p, step } = setup(2)
    p.stare = 5.69
    for (let i = 0; i < 180; i++) step()
    const { x, s } = p.grab
    p.yaw += 0.9
    if (dodge) p.x += 1.16
    step()
    assert.equal(p.grab.x, x)
    assert.equal(p.grab.s, s)
    assert.ok(p.stare <= (dodge ? 4.15 : 5.69))
    for (let i = 0; i < 410; i++) {
      stare(p, 0, 1 / 60)
      step()
    }
    assert.equal(p.grab, null)
    assert.equal(p.death, 0)
  }
})
test('a swimming catch starts below, holds position and pulls down without crossing a deck', () => {
  const { p, blocks } = pool(1)
  Object.assign(p, { x: -3, s: 7, y: -1.65, swimming: true, death: 0.001 })
  for (let i = 0; i < 294; i++) {
    p.death += 1 / 60
    advanceGrab(p, p.sea, blocks)
    if (i === 0) assert.ok(p.grab.joints.every((q) => q.y < 0))
    assert.equal(p.x, -3)
    assert.equal(p.s, 7)
  }
  assert.ok(p.y < -4 && p.grab.end > p.death)
})

test('the same world-locked limb drives displacement and boundary particles during lift', () => {
  const left = setup(2),
    right = setup(2)
  const m = { config: budgets[2], origins: [] }
  let moved = false
  for (let i = 0; i < 230; i++) {
    left.p.stare = right.p.stare = 4.3 + i / 190
    right.p.yaw = i === 0 ? 0 : Math.sin(i * 0.06)
    left.step()
    right.step()
    const { sea, grab } = left.p
    assert.deepEqual(sea.arm, right.p.sea.arm)
    if (grab.hit && Math.abs(grab.hit.vy) > 1) {
      assert.ok(sea.frames.at(-1).arm.every(Number.isFinite))
      locate(m, sea, left.p)
      assert.ok(m.origins.some((o) => o.feed))
      moved = true
      break
    }
  }
  assert.ok(moved)
})
