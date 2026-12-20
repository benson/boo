import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { Ablation, groups } from '../src/ablate.js'
import { partition } from '../src/cells.js'
import { ladderLOD } from '../src/ladders.js'
import { channel, sealCopies } from '../src/readback.js'

test('rail hysteresis prevents alternation on either side of 2.6 pixels', () => {
  assert.equal(ladderLOD(2.35, false), true)
  assert.equal(ladderLOD(2.6, true), true)
  assert.equal(ladderLOD(2.6, false), false)
  assert.equal(ladderLOD(2.85, true), false)
})

test('paired rAF estimates cancel a linear drift and discard settle frames', () => {
  const run = new Ablation()
  let now = 1
  run.tick(now, false)
  for (let k = 0; k < 20; k++) run.tick((now += 30), false)
  run.tick((now += 100), true)
  run.tick((now += 5000), false)
  assert.equal(run.frame, 0)
  let n = 0
  while (!run.done) {
    const delta = run.skip ? groups.indexOf(run.skip) + 1 : 0
    const sample = run.sample()
    if (sample) {
      sample.ms += 20 - delta
      sample.count++
    }
    const step = run.frame < 30 ? 100 : 30 + run.means.length / 4 - delta
    run.tick((now += step), false)
    assert.ok(++n <= 5400)
  }
  assert.equal(n, 5400)
  assert.equal(run.rows().length, groups.length)
  run.rows().forEach(({ name, delta, pair, gpu }, i) => {
    assert.equal(name, groups.at(-1 - i))
    assert.deepEqual(pair, [delta, delta])
    assert.equal(delta, groups.length - i)
    assert.equal(gpu, delta)
  })
})

test('one sealed packet shares a fence across all three typed reads, ignores failed fences', () => {
  let status = 1,
    maps = 0,
    bound
  const offsets = [],
    allocated = [],
    result = []
  const gl = {
    TIMEOUT_EXPIRED: 1,
    WAIT_FAILED: 2,
    ALREADY_SIGNALED: 3,
    CONDITION_SATISFIED: 4,
    createBuffer() {
      const b = {}
      allocated.push(b)
      return b
    },
    bindBuffer(_, b) {
      bound = b
    },
    bufferData(_, size) {
      bound.bytes = new Uint8Array(size)
    },
    readPixels(x, y, w, h, f, type, offset) {
      offsets.push(offset)
      bound.bytes.fill(offset + 1, offset, offset + w * h * (offset ? 4 : 8))
    },
    fenceSync() {
      return {}
    },
    deleteSync() {},
    deleteBuffer() {},
    clientWaitSync(f, flags, timeout) {
      assert.equal(timeout, 0)
      return status
    },
    getBufferSubData(_, offset, bytes, start, length) {
      assert.equal(status, 3)
      maps++
      bytes.set(bound.bytes.subarray(offset, offset + length), start)
    },
  }
  const renderer = { getContext: () => gl }
  const copy = channel(true)
  const queue = () => {
    const apply = (data) => result.push(data[0])
    copy(renderer, 1, 1, new Uint16Array(4), null, apply)
    copy(renderer, 3, 3, new Uint8Array(36), null, apply)
    copy(renderer, 5, 5, new Uint8Array(100), null, apply)
    copy.poll()
    sealCopies()
  }
  queue()
  copy.poll()
  assert.equal(maps, 0)
  assert.deepEqual(offsets, [0, 8, 44])
  status = 2
  copy.poll()
  assert.deepEqual(result, [])
  status = 3
  for (let i = 0; i < 4; i++) {
    queue()
    copy.poll()
  }
  assert.equal(allocated.length, 4) // failed buffer retired, three rotating slots
  assert.equal(maps, 4)
  assert.deepEqual(result, [257, 9, 45, 257, 9, 45, 257, 9, 45, 257, 9, 45])
})

test('alternating nested planar views reuse separate GPU indices', () => {
  const geometry = new T.PlaneGeometry(300, 300, 120, 80)
  const mesh = new T.Mesh(geometry)
  partition(mesh, new T.Vector3(0.1, 0.1, 2), 96)
  const eye = new T.OrthographicCamera(-5, 5, 10, -10, 0.1, 100)
  const left = {},
    right = {}
  function render(key, y) {
    eye.cellKey = key
    eye.position.set(0, y, 20)
    eye.updateMatrixWorld()
    mesh.onBeforeRender(null, null, eye)
    return geometry.index
  }
  const a = render(left, -60)
  const version = a.version
  const b = render(right, 60)
  assert.notEqual(a, b)
  assert.equal(render(left, -60), a)
  assert.equal(a.version, version)
  assert.equal(render(right, 60), b)
})

for (const angular of [0, 0.012])
  test('camera-specific spans cover movement and yaw with angular guard ' + angular, () => {
    const geometry = new T.PlaneGeometry(300, 300, 120, 80)
    const indices = geometry.index.array.slice()
    const mesh = new T.Mesh(geometry)
    partition(mesh, new T.Vector3(0.1, 0.1, 2), 96, angular)
    const cameras = [
      new T.PerspectiveCamera(64, 1.6, 0.1, 300),
      new T.OrthographicCamera(-5, 5, 10, -10, 0.1, 100),
    ]
    const point = new T.Vector3()
    const clip = new T.Frustum()
    const proj = new T.Matrix4()
    for (const delta of [0, 0.01, 0.36, 1, 30, 0])
      for (const camera of cameras) {
        camera.position.set(delta, 0, 20)
        camera.rotation.y = delta * 0.03
        camera.updateMatrixWorld()
        mesh.onBeforeRender(null, null, camera)
        const n = geometry.drawRange.count
        assert.ok(n > 0 && n < indices.length)
        const used = new Set(geometry.index.array.subarray(0, n))
        clip.setFromProjectionMatrix(
          proj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        )
        for (let i = 0; i < geometry.attributes.position.count; i++) {
          point.fromBufferAttribute(geometry.attributes.position, i)
          if (clip.containsPoint(point)) assert.ok(used.has(i))
        }
      }
  })
