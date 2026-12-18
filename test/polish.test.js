import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Vector3 } from 'three'
import { spawn, tick, retryPoint, gazeRate } from '../src/game.js'
import { passUnder, metresPerUnit } from '../src/ocean.js'
import { route } from './helpers/route.js'

test('the two local retries land on dry supports without inheriting a fall', () => {
  for (const n of [2, 8]) {
    const { blocks, length } = route(n)
    const safe = blocks.filter((b) => retryPoint(n, b))
    assert.equal(safe.length, n === 2 ? 3 : 1)
    for (const b of safe) {
      const p = Object.assign(spawn(n), retryPoint(n, b))
      assert.equal(p.stare + p.death + p.vy, 0)
      for (let i = 0; i < 120; i++) tick(p, blocks, n, length, new Set(), 1 / 120)
      assert.equal(p.grounded, b)
      assert.ok(!p.death)
    }
  }
})

test('the exit aprons support the player and preserve the far end of each deck', () => {
  for (const n of [2, 5]) {
    const { blocks, length } = route(n)
    const end = blocks.find((b) => b.type === 'tile' && b.lip)
    const p = spawn(n)
    p.s = length - 4.48
    tick(p, blocks, n, length, new Set(), 1 / 120)
    assert.equal(p.grounded, end)
    assert.ok(Math.abs(end.s + end.l / 2 - length - 6) < 1e-5)
  }
})

test('the gaze probe ignores a faint, filtered sliver at centre', () => {
  const samples = new Uint8Array(100).fill(255)
  samples[48] = 21
  assert.equal(gazeRate(samples, true), 0)
  samples[48] = 255
  assert.equal(gazeRate(samples, true), 1.06)
})

test('a slow pass waits for the deck, then brings the cornea through the surface without changing scale', () => {
  for (const room of [2, 6, 12]) {
    const { p, blocks, length } = route(room)
    for (let i = 0; i < 240; i++) tick(p, blocks, room, length, new Set(), 1 / 120)
    assert.equal(p.crossing, 0)
    p.s = 3
    tick(p, blocks, room, length, new Set(), 1 / 120)
    assert.ok(p.crossing > 0)
    const model = new Object3D()
    model.scale.setScalar(metresPerUnit)
    p.crossing = room === 2 ? 13 : room === 6 ? 7 : 4.5
    assert.equal(passUnder(model, room, p), 1)
    const pos = model.position.clone()
    const facing = model.quaternion.clone()
    p.crossing += 1 / 60
    passUnder(model, room, p)
    assert.ok(model.position.distanceTo(pos) < 0.2)
    assert.ok(model.quaternion.angleTo(facing) < 0.002)
    p.stare = 6
    assert.equal(passUnder(model, room, p), 0)
    const pole = model.localToWorld(new Vector3(0, 0, 12))
    assert.ok(Math.abs(pole.y - 1.35) < 0.01)
    assert.equal(model.scale.x, metresPerUnit)
    p.stare = 0
    p.crossing -= 1 / 60
    passUnder(model, room, p)
    assert.ok(model.position.distanceTo(pos) < 1e-6)
  }
})

test('each eye pass eases off the trigger and carries through the whole arc', () => {
  for (const room of [2, 6, 12]) {
    const model = new Object3D()
    const p = spawn(room)
    const last = new Vector3()
    const rotation = model.quaternion.clone()
    let travel = 0,
      closest = -Infinity
    for (let i = 0; i <= 70 * 60; i++) {
      p.crossing = i / 60
      passUnder(model, room, p)
      if (i) {
        const step = model.position.distanceTo(last)
        assert.ok(step < (i === 1 ? 0.0001 : 0.8 / 60))
        assert.ok(rotation.angleTo(model.quaternion) < 0.0004)
        travel += step
        closest = Math.max(closest, model.position.y)
      }
      last.copy(model.position)
      rotation.copy(model.quaternion)
    }
    // Keep the full arc, with the near end in the 4–6 m visibility range.
    assert.ok(travel > 15 && travel < 20)
    assert.ok(Math.abs(closest + 16.15) < 0.001)
    assert.ok(Math.abs(model.position.y + 23.75) < 0.001)
  }
})

test('the full crossing is visible through slide glass for at least five seconds', () => {
  const { p, blocks, length } = route(4)
  p.s = 18
  p.ride = 0.001
  let visible = 0
  while (p.s < length && p.time < 15) {
    tick(p, blocks, 4, length, new Set(), 1 / 120)
    if (p.s >= 42) visible += 1 / 120
  }
  assert.ok(p.s >= length)
  assert.ok(visible > 5)
})
