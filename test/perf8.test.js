import { Texture, Vector3, Vector4, Matrix4 } from 'three'
import { updateHall } from '../src/hall-block.js'
import { upload } from '../src/warm.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { Cadence } from '../src/quality.js'
import { section } from '../src/boundaries.js'
import { feedbackBridge } from '../src/feedback-bridge.js'
import { ahead, chunk } from '../src/idle.js'
import { HitchLog, traceGL, traceDevice, describe } from '../src/hitches.js'

test('60Hz jitter stays in phase and alternating missed vblanks preserve time', () => {
  const c = new Cadence()
  let input = 0,
    output = 0
  for (let i = 0; i < 600; i++) {
    const dt = 1 / 60 + (i % 2 ? 0.0002 : -0.0002)
    input += dt
    const d = c.consume(dt)
    output += d
    assert.equal(d, 1 / 60)
  }
  let min = 1,
    max = 0
  for (let i = 0; i < 600; i++) {
    const dt = (i % 2 ? 2 : 1) / 60
    input += dt
    const d = c.consume(dt)
    output += d
    if (i > 200) {
      min = Math.min(min, d)
      max = Math.max(max, d)
    }
  }
  assert.ok(Math.abs(input - output - c.owed) < 1e-9)
  assert.ok(max - min < 0.004)
  assert.ok(c.owed < 0.02)
})

test('prefetch consumes at most one budget per idle frame and keeps exact bytes', async (t) => {
  let slots = 0,
    frames = 0
  globalThis.requestAnimationFrame = (cb) => {
    frames++
    cb()
  }
  globalThis.requestIdleCallback = (cb) => {
    slots++
    cb()
  }
  t.after(() => {
    delete globalThis.requestAnimationFrame
    delete globalThis.requestIdleCallback
  })
  const data = new Uint8Array(3 * chunk + 65535).map((_, i) => i % 239)
  const ctrl = new AbortController()
  const parts = await ahead(() => new Response(data), ctrl.signal)
  assert.equal(frames, 4)
  assert.equal(slots, 4)
  assert.ok(parts.every((p) => p.length <= chunk))
  assert.deepEqual(new Uint8Array(await new Blob(parts).arrayBuffer()), data)
  ctrl.abort()
  assert.equal(await ahead(() => assert.fail(), ctrl.signal), null)
})

test('partial obstacle uploads exactly reproduce a full mask including retreat and slab crossings', () => {
  const grid = { nx: 100, ns: 178, dx: 0.05, ds: 0.05 }
  const f = { x: 1, y: 0, s: 2, wet: 1, vx: 0, vy: 0 }
  const sea = {
    d: { left: 0 },
    access: { masonry: [{ x: 2, s: 5, w: 1, l: 0.4 }] },
    cables: [{ floats: [f] }],
  }
  const raster = section(sea, grid)
  raster.prime()
  const gpu = raster.data.slice()
  const full = section(sea, grid)
  for (const s of [2, 3.19, 6.41, 6.41, 8, 9, 9]) {
    f.s = s
    full.update()
    if (raster.update()) {
      for (const { left, right, top, bottom } of raster.patches) {
        for (let j = top; j < bottom; j++) {
          const k = (j * grid.nx + left) * 4
          gpu.set(raster.data.subarray(k, k + (right - left) * 4), k)
        }
      }
    }
    assert.deepEqual(gpu, full.data)
  }
})

test('gaze-only frames do not resize or destroy prewarmed water buffers', async (t) => {
  for (const key of ['GPUTextureUsage', 'GPUBufferUsage', 'GPUMapMode']) {
    globalThis[key] = {}
    t.after(() => delete globalThis[key])
  }
  let buffers = 0,
    textures = 0
  const bridge = feedbackBridge(
    {
      lost: new Promise(() => {}),
      createBuffer({ size }) {
        buffers++
        return {
          mapAsync: async () => {},
          getMappedRange: () => new ArrayBuffer(size),
          unmap() {},
          destroy: () => assert.fail(),
        }
      },
      createTexture() {
        textures++
        return { destroy: () => assert.fail() }
      },
      queue: { copyExternalImageToTexture() {}, submit() {} },
      createCommandEncoder() {
        return { copyTextureToBuffer() {}, finish() {} }
      },
    },
    { asyncReads: 0, bytes: 0, apply: 0, submit: 0 },
  )
  const renderer = {
    domElement: { width: 512, height: 512 },
    getRenderTarget: () => ({ texture: {} }),
    setRenderTarget() {},
    setViewport() {},
    render() {},
  }
  bridge.prepare({ nx: 12, ns: 12 })
  let received = 0
  for (let i = 0; i < 15; i++) {
    const data = i % 2 ? new Uint16Array(12 * 12 * 8) : new Uint8Array(100)
    assert.ok(bridge.enqueue(renderer, 5, data, null, () => received++))
    bridge.flush(renderer, {})
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.equal(received, 15)
  assert.equal(buffers, 5)
  assert.equal(textures, 5)
})

test('hitch intervals count uploads, WebGPU and first program/state combinations only once', () => {
  const log = new HitchLog()
  log.reset()
  const fn = () => {}
  const gl = {
    BLEND: 2,
    enable: fn,
    linkProgram: fn,
    useProgram: fn,
    drawElements: fn,
    texSubImage2D: fn,
  }
  const gpu = { createBuffer: fn }
  traceGL(
    gl,
    log,
    () => null,
    () => 'Post',
  )
  traceDevice(gpu, log)
  const program = {}
  gl.linkProgram(program)
  gl.useProgram(program)
  gl.drawElements(4)
  log.tick(40, 1, 40)
  assert.equal(log.frames.length, 0)
  gl.drawElements(4)
  gl.enable(gl.BLEND)
  gl.drawElements(4)
  gl.drawElements(4)
  gl.texSubImage2D(1, 0, 0, 0, 128, 64, 6408, 5121, new Uint8Array(32768))
  gpu.createBuffer({ size: 512 })
  log.tick(83, 1, 123)
  const f = log.frames[0]
  assert.equal(f.bytes, 32768)
  assert.equal(f.created, 1)
  assert.equal(f.events.filter((e) => e.includes('first')).length, 1)
  assert.match(describe(f), /Post first P1.*createBuffer 512B/)
})

test('the hall block pads vec3s and preserves all 32 bits of light masks', () => {
  let data
  const gl = {
    createBuffer: () => ({}),
    bindBuffer() {},
    bufferData() {},
    bindBufferBase() {},
    bufferSubData(_, offset, src) {
      data = src.slice()
    },
  }
  const renderer = { getContext: () => gl, domElement: { addEventListener() {} } }
  const vectors = (n, T) => ({ value: Array.from({ length: n }, () => new T()) })
  const uniforms = {
    shift: vectors(28, Vector3),
    lean: vectors(28, Vector3),
    claw: vectors(16, Vector4),
    eyeshine: vectors(8, Vector4),
    arms: vectors(12, Matrix4),
    suspension: vectors(12, Vector4),
    cells: { value: new Uint32Array(128) },
  }
  uniforms.shift.value[27].set(3, 7, 9)
  uniforms.lean.value[0].x = 11
  uniforms.cells.value[127] = 0xfedcba98
  updateHall(renderer, uniforms)
  assert.equal(data.byteLength, 2752)
  assert.deepEqual(Array.from(data.slice(108, 113)), [3, 7, 9, 0, 11])
  assert.equal(new Uint32Array(data.buffer).at(-1), 0xfedcba98)
})

test('large decoded textures use bounded idle slices, all rows and one final mip generation', async (t) => {
  let frame = 0,
    bytes = 0,
    mip = 0,
    skipped = 0,
    rows = 0
  globalThis.requestAnimationFrame = (cb) => {
    frame++
    bytes = 0
    cb()
  }
  globalThis.requestIdleCallback = (cb) => cb()
  globalThis.ImageBitmap = class {
    width = 1024
    height = 1103
  }
  t.after(() => {
    delete globalThis.requestAnimationFrame
    delete globalThis.requestIdleCallback
    delete globalThis.ImageBitmap
  })
  const gl = {
    pixelStorei(_, n) {
      skipped = n
    },
    texSubImage2D(a, b, x, y, w, h) {
      assert.equal(skipped, rows)
      assert.equal(y, rows)
      rows += h
      bytes += w * h * 4
      assert.ok(w * h * 4 <= chunk && bytes <= chunk * 8)
    },
    generateMipmap() {
      mip++
    },
  }
  const renderer = {
    getContext: () => gl,
    initTexture(tex) {
      assert.equal(tex.source.dataReady, false)
    },
    state: { bindTexture() {}, unbindTexture() {} },
    properties: { get: () => ({ __webglTexture: {} }) },
  }
  const tex = new Texture(new ImageBitmap())
  await upload(renderer, [tex], () => {})
  assert.equal(rows, 1103)
  assert.equal(skipped, 0)
  assert.ok(frame >= 3)
  assert.equal(mip, 1)
  assert.ok(tex.source.dataReady)
})
