import { Basin, dt } from '../src/waves.js'
import { route } from './helpers/route.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Group, PerspectiveCamera, MathUtils, Vector3, Raycaster } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { readFile } from 'node:fs/promises'
import { buildCorners } from '../src/corners.js'
import { encounters, peek } from '../src/peekers.js'

// Wide enough to see beyond 70 degrees, independent of frustum culling.
function view(state, angle, time, index = 0, blocked = false, distance = 5) {
  const camera = new PerspectiveCamera(74, Math.abs(angle) > 52 ? 4 : 16 / 9, 0.035, 350)
  const site = state.sites[index]
  camera.position.copy(site.hand ? site.handPoint : site.point)
  const { yaw } = state.sites[index]
  camera.position.z += distance * Math.cos(yaw)
  camera.position.x += distance * Math.sin(yaw)
  camera.rotation.y = yaw + MathUtils.degToRad(angle)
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

test('all thirteen rooms admit only peripheral spawns in the front cone', () => {
  for (let n = 1; n <= 13; n++) {
    for (const angle of [0, 34, 71, 140, 180]) assert.equal(spawn(n, angle, 0.8).active, null)
    for (const angle of [-69, 36, 55]) assert.equal(spawn(n, angle, 0.8).active.amount, 1)
  }
})

test('turn rate is directional and independent of frame rate', () => {
  for (const fps of [30, 60, 120]) {
    for (const speed of [-15, 3, 9, 41]) {
      const state = spawn(1, 48, 0.8)
      for (let i = 1; i <= Math.ceil(fps * 0.12); i++)
        view(state, 48 - (speed * i) / fps, 0.6 + i / fps)
      if (speed > 0) assert.equal(state.active, null)
      else assert.equal(state.active.amount, 1)
    }
  }
})

test('snap and slow turns both leave the centre clear before 25 degrees', () => {
  const state = spawn(1, 36, 0.8)
  assert.equal(view(state, 29, 0.85), null)
  assert.equal(view(spawn(1, 46, 0.8), 0, 0.61), null)
})

test('first available frame after streaming has no previous turn to react to', () => {
  const state = encounters(1, () => 0)
  const site = view(state, 45, 1.25)
  assert.ok(Math.abs(site.end - site.start - 0.3) < 1e-6)
  assert.equal(view(state, 45, 1.4).amount, 1)
})

test('the exposure budget includes the lean and return, even after a long frame', () => {
  for (const random of [0, 0.5, 1]) {
    const state = encounters(3, () => random)
    for (let i = 0; !state.active && i < 90; i++) view(state, 50, i / 60)
    const { start, end } = state.active
    assert.ok(Math.abs(end - start - (0.3 + 0.6 * random)) < 1e-6)
    assert.equal(view(state, 50, start + 0.15).amount, 1)
    assert.equal(view(state, 50, start + 0.91), null)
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
    assert.equal(view(retry, 45, cooldown + 0.3, 1), null)
    assert.equal(view(retry, 45, cooldown + 0.41, 1).index, 1)
  }
})

test('any stare blocks new appearances and cuts an active one immediately', () => {
  const state = encounters(5, () => 0)
  for (let i = 0; i < 10; i++) assert.equal(view(state, 48, i / 10, 0, true), null)
  assert.ok(view(state, 48, 1.1))
  assert.equal(view(state, 48, 1.12, 0, true), null)
})

test('a single rare waterline variant per zone cannot repeat on retry', () => {
  for (const n of [2, 6, 10]) {
    const state = encounters(n, () => 0)
    state.sites = state.sites.filter((s) => s.pose === 'Water')
    assert.ok(view(state, 44, 0.1))
    assert.equal(state.history.water, true)
    const retry = encounters(n, () => 0, { ...state.history, previous: 0, remaining: 0 })
    retry.sites = retry.sites.filter((s) => s.pose === 'Water')
    assert.equal(view(retry, 45, 0.1), null)
    assert.equal(encounters(n, () => 0.2).waterEligible, false)
  }
})

test('turning toward a bather starts a physical dive without following the camera or popping out', () => {
  const sea = new Basin(2, 107)
  const state = encounters(2, () => 0)
  state.sites = state.sites.filter((s) => s.pose === 'Water')
  const site = view(state, 46, 0.1)
  const body = (sea.bather = site.body)
  assert.ok(body.rise >= 0.6 && body.rise <= 1)
  const { x, s, yaw } = body
  for (let i = 1; i <= 40; i++) {
    sea.step()
    view(state, 46, 0.1 + i * dt)
  }
  assert.equal(body.stop, null)
  const t = body.age
  assert.equal(view(state, 44, 0.1 + 41 * dt), site)
  assert.equal(body.stop.age, t)
  for (let i = 1; i <= 24; i++) {
    sea.step()
    view(state, 0, 0.1 + (41 + i) * dt)
    if (i < 14) assert.equal(state.active, site)
    assert.deepEqual([body.x, body.s, body.yaw], [x, s, yaw])
  }
  assert.ok(body.done)
  assert.equal(sea.bather, null)
  assert.equal(state.active, null)
  assert.ok(state.history.remaining > 40)
})

test('every hall has two to four solid corners with supported feet and front-facing sightlines', () => {
  for (let n = 1; n <= 13; n++) {
    const { blocks } = route(n)
    const state = encounters(n, () => 0.8)
    const dry = state.sites.filter((s) => s.cover)
    assert.ok(dry.length >= 2 && state.sites.length <= 4)
    for (const site of dry) {
      const { x, y, z } = site.local(-0.42, 0, -0.4)
      if (!site.side)
        assert.ok(
          blocks.some(
            (b) =>
              b.y === y && Math.abs(x - b.x) + 0.14 < b.w / 2 && Math.abs(z + b.s) + 0.16 < b.l / 2,
          ),
          'footing in room ' + n,
        )
      state.sites = [site]
      for (const d of [-5, 2.45, 12.05]) {
        for (let i = 1; i <= 9; i++) assert.equal(view(state, 45, i / 10, 0, false, d), null)
      }
    }
  }
})

test('the exported covers hide the torso but leave the cap and grip exposed, with soles on a deck or ledge', async () => {
  const bytes = await readFile('public/assets/corners.glb')
  const { scene: kit } = await new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  )
  const body = new Box3().setFromObject(kit.getObjectByName('Gaunt'))
  assert.ok(Math.abs(body.min.y) < 0.001)
  const ray = new Raycaster()
  for (let n = 1; n <= 13; n++) {
    const room = { n, hall: new Group(), blocks: [], encounters: encounters(n) }
    buildCorners(room, kit)
    room.hall.updateMatrixWorld(true)
    for (const site of room.encounters.sites) {
      if (!site.cover) continue
      const [x, s, y = 0.5] = site.view
      const eye = new Vector3(x, y + 1.65, -s)
      const label = n + ' / ' + site.cover
      const blocked = (point) => {
        ray.set(eye, point.clone().sub(eye).normalize())
        ray.far = point.distanceTo(eye) - 0.001
        return ray.intersectObject(room.hall).length > 0
      }
      assert.ok(blocked(site.local(-0.36, 1.22 + site.lift, -0.4)), label)
      assert.ok(!blocked(site.point) && !blocked(site.handPoint), label)
      if (site.side) {
        ray.far = 1
        for (const foot of [-0.326, -0.514]) {
          ray.set(site.local(foot, 0.3, -0.4), new Vector3(0, -1, 0))
          const [hit] = ray.intersectObject(room.hall)
          assert.ok(hit && Math.abs(hit.point.y - site.y) < 0.001, label)
        }
      }
    }
  }
})

test('no new sighting during either turning direction, even at an eligible angle', () => {
  for (const dir of [-1, 1]) {
    const state = encounters(1, () => 0)
    for (let i = 0; i < 45; i++) assert.equal(view(state, 43 + dir * i * 0.15, i / 60), null)
    assert.ok(view(state, 43 + dir * 44 * 0.15, 1).hand)
  }
  assert.equal(spawn(1, 45, 0.8).active.hand, false)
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
