import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { partition, reserveCells, seesCoping } from '../src/cells.js'
import { clipBands } from '../src/tiles.js'

test('water bands share every edge and restore full geometry for a surge or secondary view', () => {
  const cols = 80,
    rows = 898,
    count = cols * rows * 6
  const mesh = new T.PlaneGeometry(18, 110, cols, rows)
  const original = mesh.index
  const eye = new T.PerspectiveCamera(65, 1.6, 0.1, 300)
  eye.position.set(0, 2, 2)
  const draw = (camera, shared = false) => {
    mesh.setDrawRange(0, count)
    clipBands([], 90, 11, 1.8, mesh, shared, camera, 812)
    return mesh.drawRange.count
  }
  const n = draw(eye)
  assert.ok(n < count / 2)
  const index = mesh.index
  const version = index.version
  assert.equal(draw(eye), n)
  assert.equal(index.version, version)
  // Restore row-major order for comparison. Every original pair of
  // triangles must still be present with the same winding.
  const offsets = Array.from({ length: n / 6 }, (_, i) => i * 6)
  offsets.sort((a, b) => index.array[a] - index.array[b])
  const strides = new Set()
  let row = 0
  for (let i = 0; i < offsets.length; i += cols) {
    const start = offsets[i]
    const step = (index.array[start + 1] - index.array[start]) / (cols + 1)
    strides.add(step)
    for (let x = 0; x < cols; x++) {
      const a = row * (cols + 1) + x,
        b = a + step * (cols + 1)
      const offset = offsets[i + x]
      assert.deepEqual([...index.array.subarray(offset, offset + 6)], [a, b, a + 1, b, b + 1, a + 1])
    }
    row += step
  }
  assert.equal(row, rows)
  assert.deepEqual(strides, new Set([1, 2, 4]))
  draw(eye, true)
  assert.equal(mesh.index, original)
  assert.equal(draw(null), count)
  assert.deepEqual(mesh.index.array.slice().sort(), original.array.slice().sort())
})

test('a deep cell can leave the eye view without leaving the solver or a dry port', () => {
  const geometry = new T.PlaneGeometry(300, 300, 120, 80)
  const mesh = new T.Mesh(geometry)
  mesh.position.y = -30
  mesh.updateMatrixWorld()
  partition(mesh, new T.Vector3(0.1, 0.1, 2), 48, 0.012)
  const cam = new T.OrthographicCamera(-200, 200, 200, -200, 0.1, 300)
  cam.position.z = 20
  cam.updateMatrixWorld()
  const full = geometry.index.count
  const [reserved] = reserveCells(geometry, [cam])
  assert.deepEqual(reserveCells(geometry, [cam]), [])
  cam.cellFloor = -45
  mesh.onBeforeRender(null, null, cam)
  assert.equal(geometry.index, reserved)
  const n = geometry.drawRange.count
  assert.ok(n > full / 2 && n < 0.7 * full)
  const used = new Set(geometry.index.array.subarray(0, n))
  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) + mesh.position.y >= cam.cellFloor) assert.ok(used.has(i))
  }
  cam.cellFloor = null
  mesh.onBeforeRender(null, null, cam)
  assert.equal(geometry.drawRange.count, full)
})

test('the inset tiles are hidden only from below, accounting for tray tilt and translation', () => {
  const bed = new T.Vector3(1, 0.5, -12),
    zero = new T.Vector3()
  const eye = new T.Vector3(1, -1, 0)
  assert.equal(seesCoping(eye, bed, zero, zero), false)
  eye.y = 0.65
  assert.equal(seesCoping(eye, bed, zero, zero), true)
  eye.y = -0.1
  assert.equal(seesCoping(eye, bed, zero, zero), false)
  assert.equal(seesCoping(eye, bed, zero, new T.Vector3(0, -0.05, 0)), true)
  assert.equal(seesCoping(eye, bed, new T.Vector3(0, -0.3, 0), zero), true)
})

test('a rebuilt view list never rewrites the buffer drawn last', () => {
  const geometry = new T.PlaneGeometry(300, 300, 120, 80)
  const mesh = new T.Mesh(geometry)
  partition(mesh, new T.Vector3(0.1, 0.1, 2), 96)
  const eye = new T.OrthographicCamera(-5, 5, 10, -10, 0.1, 100)
  const seen = []
  for (const y of [-60, 0, 60, -60]) {
    eye.position.set(0, y, 20)
    eye.updateMatrixWorld()
    mesh.onBeforeRender(null, null, eye)
    assert.ok(!seen.length || geometry.index !== seen.at(-1))
    seen.push(geometry.index)
  }
  assert.equal(new Set(seen).size, 3)
})
