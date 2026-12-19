import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, MathUtils } from 'three'
import { encounters, peek } from '../src/peekers.js'

// Wide enough to see beyond 70 degrees, independent of frustum culling.
function view(state, angle, time, index = 0, blocked = false) {
  const camera = new PerspectiveCamera(74, Math.abs(angle) > 52 ? 4 : 16 / 9, 0.035, 350)
  camera.position.copy(state.sites[index].point)
  camera.position.z += 5
  camera.rotation.y = MathUtils.degToRad(angle)
  camera.updateMatrixWorld()
  return peek(state, camera, time, blocked)
}

function spawn(n = 1, angle = 45, random = 0) {
  const state = encounters(n, () => random)
  // Isolate this site's angle from other valid sightings in the same view.
  state.sites = state.sites.slice(0, 1)
  for (let i = 0; i <= 6; i++) view(state, angle, i / 10)
  return state
}

test('all twelve pool rooms admit only peripheral spawns in the front cone', () => {
  for (let n = 1; n <= 12; n++) {
    for (const angle of [0, 34, 71, 140, 180]) assert.equal(spawn(n, angle, 0.8).active, null)
    for (const angle of [-69, 36, 55]) assert.equal(spawn(n, angle, 0.8).active.amount, 1)
  }
})

test('turn rate is directional and independent of frame rate', () => {
  for (const fps of [30, 60, 120]) {
    for (const speed of [-15, 39, 41]) {
      const state = spawn(1, 48, 0.8)
      for (let i = 1; i <= Math.ceil(fps * 0.12); i++)
        view(state, 48 - (speed * i) / fps, 0.6 + i / fps)
      if (speed > 40) assert.equal(state.active, null)
      else assert.equal(state.active.amount, 1)
    }
  }
})

test('snap and slow turns both leave the centre clear before 25 degrees', () => {
  const state = spawn(1, 36, 0.8)
  assert.equal(view(state, 29, 0.85), null)
  assert.equal(view(spawn(1, 46, 0.8), 0, 0.61), null)
})

test('the exposure budget includes both fades, even after a long frame', () => {
  for (const random of [0, 0.5, 1]) {
    const state = encounters(3, () => random)
    for (let i = 0; !state.active && i < 90; i++) view(state, 50, i / 60)
    const { start, end } = state.active
    assert.ok(Math.abs(end - start - (0.3 + 0.5 * random)) < 1e-6)
    assert.equal(view(state, 50, start + 0.15).amount, 1)
    assert.equal(view(state, 50, start + 0.81), null)
  }
})

test('room cooldown covers both spots and retries, then requires a different spot', () => {
  for (const random of [0, 1]) {
    const state = encounters(2, () => random)
    for (let i = 0; !state.active && i <= 5; i++) view(state, 45, i / 10)
    const { end } = state.sites[0]
    view(state, 45, end)
    const cooldown = 45 + 75 * random
    assert.ok(Math.abs(state.history.remaining - cooldown) < 1e-6)
    const retry = encounters(2, () => 0, state.history)
    assert.equal(view(retry, 45, cooldown - 0.1, 1), null)
    assert.equal(view(retry, 45, cooldown + 0.1, 0), null)
    assert.equal(view(retry, 45, cooldown + 0.3, 1).index, 1)
  }
})

test('any stare blocks new appearances and cuts an active one immediately', () => {
  const state = encounters(5, () => 0)
  for (let i = 0; i < 10; i++) assert.equal(view(state, 48, i / 10, 0, true), null)
  assert.ok(view(state, 48, 1.1))
  assert.equal(view(state, 48, 1.12, 0, true), null)
})

test('two authored encounters per zone share the room cooldown and survive retries only once', () => {
  for (const n of [1, 3, 7, 8, 9, 12]) {
    const state = encounters(n, () => 0)
    const special = state.sites.at(-1)
    assert.notEqual(special.pose, 'Water')
    state.sites = [special]
    view(state, 44, 0.1)
    assert.equal(view(state, 44, 0.25), special)
    assert.equal(state.history.special, true)
    assert.ok(state.history.remaining > 44)
    assert.equal(view(state, 44, 0.26, 0, true), null)
    // A water sighting intervened and its cooldown has elapsed.
    const retry = encounters(n, () => 0, { ...state.history, previous: 0, remaining: 0 })
    retry.sites = retry.sites.slice(-1)
    for (let i = 1; i <= 9; i++) assert.equal(view(retry, 45, i / 10), null)
  }
})

test('an obstructed spawn consumes neither a sighting nor its cooldown', () => {
  const state = encounters(1, () => 0)
  state.sites.length = 1
  const c = new PerspectiveCamera(74, 16 / 9, 0.035, 350)
  c.position.copy(state.sites[0].point)
  c.position.z += 5
  c.rotation.y = Math.PI / 4
  c.updateMatrixWorld()
  for (let i = 0; i < 20; i++)
    assert.equal(
      peek(state, c, i / 10, false, () => false),
      null,
    )
  assert.equal(state.history.remaining, 0)
  assert.equal(state.history.previous, -1)
  assert.ok(peek(state, c, 2.1, false, () => true))
})
