import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { section } from '../src/boundaries.js'
import { sourceRect } from '../src/tiles.js'
import { Ablation } from '../src/ablate.js'
import { field } from '../src/surface.js'
import {
  fixtures,
  shafts,
  fixed,
  illuminate,
  litSlices,
  derivatives,
  microSlope,
  interfaceLight,
} from '../src/lighting.js'

test('upload mask only when the final encoded state changes, including vacated rows', () => {
  const float = { x: 0, s: 3, level: 0, y: 0, wet: 1, vx: 0.4, vy: 0 }
  const sea = { d: { left: -5 }, cables: [{ floats: [float] }] }
  const m = section(sea, { nx: 100, ns: 120, dx: 0.1, ds: 0.1 })
  function update(expected) {
    const before = m.data.slice()
    assert.equal(m.update(), expected)
    assert.equal(
      before.some((v, i) => v !== m.data[i]),
      expected,
    )
  }
  update(true)
  update(false)
  float.vy = 1
  update(true)
  float.s = 10
  update(true)
  assert.ok(!m.data.subarray(0, 6000 * 4).some(Boolean))
  update(false)
  float.wet = 0
  update(true)
  assert.deepEqual(m.data, m.base)
  update(false)
})

test('cropped opaque source contains the entire ray march even when the near plane cuts the pool', () => {
  const camera = new T.PerspectiveCamera(60, 16 / 9, 0.035, 350)
  const rect = new T.Vector4()
  const world = new T.Vector3()
  let cropped = 0,
    checked = 0
  for (const y of [1, 6, 16, 32]) {
    for (const z of [-23, 8, 28]) {
      camera.position.set(-3, y, z)
      camera.lookAt(0, 0, -24)
      camera.rotateZ(0.27)
      camera.updateMatrixWorld()
      const m = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      sourceRect(rect, m, 48, 1.8, camera.near, 1280, 720)
      if (rect.z < 1280 || rect.w < 720) cropped++
      for (let s = 0; s <= 48; s += 2)
        for (let x = -11; x <= 11; x += 2)
          for (let i = 0; i < 24; i++) {
            const h = i % 2 ? 6.124 : 1.2
            world
              .set(x + h * Math.cos(i), i % 2 ? 1.8 + h : -1.8 - h, -s + h * Math.sin(i))
              .applyMatrix4(m)
            if (Math.max(Math.abs(world.x), Math.abs(world.y), Math.abs(world.z)) > 1) continue
            const u = (world.x + 1) * 640,
              v = (world.y + 1) * 360
            assert.ok(u >= rect.x && u <= rect.x + rect.z && v >= rect.y && v <= rect.y + rect.w)
            checked++
          }
    }
  }
  assert.ok(cropped > 0 && checked > 1000)
})

test('lamp records share positions across the permanent, moving and submerged draws', () => {
  const lamp = [1, 2, -4, 0.5, 0, 0, 0, 0, 0.5, 1, 1, 1, 50]
  const marker = { userData: { length: 32, emitters: lamp } }
  const hall = { getObjectByName: (n) => (n === 'room' ? marker : null) }
  const deck = { x0: 0, s0: 7, x: 0, s: 7, w: 1, l: 1, y: 0.5, top: 0.5 }
  fixtures(hall, 1, [], [deck], [{ dx: 1, ds: 0, reach: 0.2, along: 0, b: deck }])
  const a = shafts.geometry.attributes.source.data,
    b = fixed.geometry.attributes.source.data
  assert.equal(a.array, b.array)
  assert.equal(a.meshPerAttribute, 11)
  assert.equal(b.meshPerAttribute, 9)
  assert.equal(shafts.geometry.instanceCount, 22)
  assert.equal(fixed.geometry.instanceCount, 18)
  assert.equal(a.array[7], 0)
  assert.equal(a.array[19], 1)
  fixtures(hall, 11, [], [], [])
  assert.equal(fixed.geometry.attributes.source.data.array[7], 1)
})

test('camera motion reuses the whole volume and tray motion repaints only the moving row', () => {
  const lamp = [1, 2, -4, 0.5, 0, 0, 0, 0, 0.5, 1, 1, 1, 50]
  const hall = {
    getObjectByName: (n) => (n === 'room' ? { userData: { length: 32, emitters: lamp } } : null),
  }
  const deck = { x0: 0, s0: 7, x: 0, s: 7, w: 1, l: 1, y: 0.5, top: 0.5, roll: 0, tilt: 0 }
  fixtures(hall, 1, [deck], [deck], [{ dx: 1, ds: 0, reach: 0.2, along: 0, b: deck }])
  const calls = [],
    slices = []
  const renderer = {
    capabilities: { maxTextureSize: 16384 },
    getClearColor: (c) => c,
    getClearAlpha: () => 1,
    setClearColor() {},
    setRenderTarget(t) {
      this.target = t
    },
    setScissorTest() {},
    render(mesh) {
      calls.push(mesh)
      if (mesh === shafts) slices.push(litSlices())
      if (mesh === fixed && this.target.scissorTest)
        assert.deepEqual(this.target.scissor.toArray(), [0, 366, 672, 366])
    },
  }
  const scene = new T.Scene(),
    camera = new T.Camera()
  field.heights.value = { image: { width: 448, height: 732 } }
  field.ripples.value = { image: { width: 1032, height: 1685 } }
  const light = () => illuminate(renderer, scene, camera, { grid: 448, shadows: 40 }, 1)
  light()
  for (const pass of [derivatives, microSlope, fixed, shafts, interfaceLight])
    assert.ok(calls.includes(pass))
  calls.length = 0
  camera.position.x = 3
  light()
  assert.equal(calls.length, 0)
  deck.y += 0.125
  light()
  assert.deepEqual(calls, [fixed, shafts, interfaceLight])
  calls.length = 0
  light()
  assert.equal(calls.length, 0)
  camera.position.y = 2
  light()
  light()
  camera.position.y = -1
  light()
  assert.deepEqual(calls, [shafts, interfaceLight, shafts, interfaceLight])
  assert.deepEqual(slices, [12, 12, 8, 12])
  field.heights.value = field.ripples.value = null
})

test('water diagnostic counters belong to measured intervals, excluding settle frames', () => {
  const run = new Ablation()
  let t = 1
  run.tick(t, false)
  while (!run.done) {
    const b = run.sample()
    if (b) {
      b.ticks += 2
      if (run.skip !== 'Water + foam') b.uploads++
      if (run.skip !== 'Light atlas') b.atlas++
    }
    run.tick((t += 20), false)
  }
  assert.equal(run.waterRuns().length, 6)
  for (const s of run.waterRuns()) {
    assert.match(s, /180 ticks due.*90 atlas updates/)
    assert.match(s, s.startsWith('Water skipped') ? /, 0 mask uploads/ : /, 90 mask uploads/)
  }
})
