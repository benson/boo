import test from 'node:test'
import assert from 'node:assert/strict'
import { DataTexture, Mesh, MeshBasicMaterial, PlaneGeometry, PerspectiveCamera } from 'three'
import { textures, upload, warmBatch } from '../src/warm.js'
import { Startup, complete, drained } from '../src/startup.js'

test('Auto ignores warm-up, uploads and three seconds after each reveal', () => {
  const meter = new Startup()
  for (const room of [1, 2, 1]) {
    meter.begin(room)
    assert.equal(meter.eligible(90000), false)
    meter.reveal(90000)
    assert.equal(meter.eligible(92999), false)
    assert.equal(meter.eligible(93000), true)
  }
})

test('startup report excludes transitions, counts visible links, and retains the five longest gaps in the first minute', () => {
  const meter = new Startup()
  let calls = 0
  const gl = {
    linkProgram() {
      calls++
    },
  }
  meter.watch(gl)
  meter.begin(1)
  gl.linkProgram()
  meter.reveal(100)
  for (let i = 1; i <= 6; i++) meter.tick(100 + i * i)
  meter.begin(2)
  gl.linkProgram()
  meter.tick(40000)
  meter.reveal(40500)
  meter.tick(40530)
  gl.linkProgram()
  meter.tick(60101)
  const r = meter.report()
  assert.equal(r.reveal, 100)
  assert.deepEqual(
    r.hitches.map((h) => h.gap),
    [30, 11, 9, 7, 5],
  )
  assert.equal(calls, 3)
  assert.equal(r.links, calls)
  assert.deepEqual(
    r.late.map((l) => l.room),
    [2],
  )
})

test('link and GPU completion poll across frames without blocking the driver', async (t) => {
  let frames = 0,
    deleted = false
  t.after(() => delete globalThis.requestAnimationFrame)
  globalThis.requestAnimationFrame = (cb) => queueMicrotask(() => cb(++frames))
  const programs = [0, 1, 3].map((i) => ({ isReady: () => frames >= i }))
  const progress = []
  await complete({ info: { programs } }, (f) => progress.push(f))
  assert.equal(progress.at(-1), 1)
  assert.equal(frames, 3)
  await drained({
    WAIT_FAILED: -1,
    TIMEOUT_EXPIRED: 1,
    flush() {},
    fenceSync: () => 10,
    clientWaitSync(id, flags, timeout) {
      assert.deepEqual([id, flags, timeout], [10, 0, 0])
      return frames < 5 ? 1 : 2
    },
    deleteSync() {
      deleted = true
    },
  })
  assert.equal(frames, 5)
  assert.ok(deleted)
})

test('upload lightmaps once, yield between large images and rehydrate disposed room bakes', async (t) => {
  let frame = 0
  t.after(() => delete globalThis.requestAnimationFrame)
  globalThis.requestAnimationFrame = (cb) => queueMicrotask(() => cb(++frame))
  const map = new DataTexture(null, 1024, 1024)
  const lightMap = new DataTexture(null, 2048, 2048)
  map.needsUpdate = lightMap.needsUpdate = true
  const material = new MeshBasicMaterial({ map, lightMap })
  const room = [{ material }, { material }, { material: { uniforms: { again: { value: map } } } }]
  const sent = [],
    progress = []
  await upload(
    {
      initTexture() {
        sent.push(frame)
      },
    },
    textures(room),
    (f) => progress.push(f),
  )
  assert.deepEqual(sent, [0, 1])
  assert.deepEqual(progress, [0.5, 1])
  assert.deepEqual(textures(room), [])
  lightMap.dispose()
  assert.deepEqual(textures(room), [lightMap])
})

test('warm draws upload separate meshes and spare indices without changing live ranges', async (t) => {
  const material = new MeshBasicMaterial()
  const meshes = [1, 2].map((size) => new Mesh(new PlaneGeometry(size, size), material))
  const [a, b] = meshes.map((o) => o.geometry)
  const original = a.index
  const spare = original.clone()
  meshes[0].warmIndices = [spare]
  a.setDrawRange(3, 3)
  const draws = []
  const program = { isReady: () => true }
  const noop = () => {}
  const renderer = {
    getContext: () => ({ fenceSync: noop, flush: noop, clientWaitSync: () => 1, deleteSync: noop }),
    setRenderTarget: noop,
    setScissorTest: noop,
    compile: noop,
    properties: { get: () => ({ currentProgram: program }) },
    info: { programs: [program] },
    render(stage) {
      for (const item of stage.children) draws.push(item.geometry.index)
    },
  }
  globalThis.document = { querySelector: () => ({}) }
  globalThis.requestAnimationFrame = queueMicrotask
  t.after(() => {
    delete globalThis.document
    delete globalThis.requestAnimationFrame
  })
  await warmBatch(renderer, new PerspectiveCamera(), [['16', meshes]], 0, 1)
  assert.deepEqual(new Set(draws), new Set([original, b.index, spare]))
  assert.equal(draws.length, 3)
  assert.equal(a.index, original)
  assert.deepEqual(a.drawRange, { start: 3, count: 3 })
})
