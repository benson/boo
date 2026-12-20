import assert from 'node:assert/strict'
import test from 'node:test'
import { Cadence, FrameBudget } from '../src/quality.js'
import { binLight } from '../src/clusters.js'
import { Basin } from '../src/waves.js'
import * as T from 'three'
import { restrictPlanar, aperture } from '../src/planar.js'

test('world cell mask never loses a front-facing rectangle, even across a cell', () => {
  const words = new Uint32Array(128)
  const p = { x: 1.25, y: 3.9, z: -18 }
  for (let i = 0; i < 8; i++) {
    const dir = { x: Math.sin(i), y: -Math.cos(2 * i), z: Math.cos(i) }
    binLight(words, i, p, dir, 16, 48, -8)
    let rejected = 0
    for (let s = 0; s < 16; s++)
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 4; x++) {
          const bit = (words[s * 8 + y] >>> (8 * x + i)) & 1
          if (bit) continue
          rejected++
          for (let k = 0; k < 8; k++) {
            const side =
              (4 * (x + (k & 1)) - 8 - p.x) * dir.x +
              (y + ((k >> 1) & 1) - p.y) * dir.y +
              (-3 * (s + (k >> 2)) - p.z) * dir.z
            assert.ok(side < 0)
          }
        }
    assert.ok(rejected > 0)
  }
})

test('rolled planar camera uses a stencil and restores draw state', () => {
  const camera = new T.PerspectiveCamera(74, 1.8, 0.035, 350)
  camera.position.set(0, -2, -1)
  camera.rotation.z = 0.3
  camera.updateMatrixWorld()
  const scene = new T.Scene()
  const bg = (scene.background = new T.Color())
  let seen = false,
    enabled = false
  const renderer = {
    getRenderTarget: () => ({ width: 600, height: 400 }),
    getClearAlpha() {
      return 1
    },
    getClearColor() {},
    setClearColor() {},
    clear() {},
    state: { buffers: { stencil: { setLocked() {}, setTest() {} } } },
    setScissorTest(v) {
      enabled = v
    },
    setScissor(x, y, w, h) {
      assert.ok(h < 400 && h > 100)
    },
    render() {
      assert.equal(enabled, true)
      assert.equal(aperture.parent, scene)
      seen = true
    },
  }
  restrictPlanar(renderer, scene, camera, 40)
  assert.ok(seen)
  assert.equal(enabled, false)
  assert.equal(scene.background, bg)
  assert.equal(aperture.parent, null)
  assert.equal(renderer.autoClear, true)
})

test('a missed present is amortized and fixed ticks are conserved', () => {
  const c = new Cadence()
  let t = c.consume(1 / 30)
  assert.ok(t < 3 / 120)
  for (let i = 0; i < 60; i++) t += c.consume(1 / 60)
  assert.ok(Math.abs(t - (1 + 1 / 30)) < 1e-9)
  assert.equal(c.consume(2), 0)
  assert.equal(c.owed, 0)
})

test('Auto tolerates a burst, recovers once with sustained headroom and cannot oscillate', () => {
  const b = new FrameBudget()
  for (let i = 0; i < 24; i++) b.sample(16)
  for (let i = 0; i < 72; i++) b.sample(i < 35 ? 33 : 16)
  for (let i = 0; i < 72; i++) b.sample(16)
  assert.equal(b.tier, 'high')
  for (let i = 0; i < 144; i++) b.sample(i % 2 ? 33 : 16)
  assert.equal(b.tier, 'balanced')
  for (let i = 0; i < 2000; i++) b.sample(10)
  assert.equal(b.tier, 'high')
  for (let i = 0; i < 96; i++) b.sample(20)
  for (let i = 0; i < 3000; i++) b.sample(8)
  assert.equal(b.tier, 'balanced')
})

test('stream packets reuse storage without aliasing any pending tick', () => {
  const sea = new Basin(1, 32)
  sea.stream = true
  for (let i = 0; i < 40; i++) {
    sea.count = 1
    sea.inputs[0] = i
    sea.step()
    assert.ok(sea.frames.length <= 12)
    for (let k = 0; k < sea.frames.length; k++) {
      assert.equal(sea.frames[k].inputs[0], i + 1 - sea.frames.length + k)
    }
  }
  assert.equal(sea.packets.length, 12)
})
