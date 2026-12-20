import test from 'node:test'
import assert from 'node:assert/strict'
import { decodeBoundary } from '../src/boundary-bridge.js'
import { uploadLedger } from '../src/mpm.js'
import { area, deposit, patch } from '../src/coupling.js'
import { channel, setFeedbackBridge } from '../src/readback.js'
import catalog from '../src/pipelines.json' with { type: 'json' }

test('opaque RGB boundary import preserves all 32 bits across four zones', () => {
  const input = new Float32Array(area * 8 * 4)
  const bits = new Uint32Array(input.buffer)
  for (let j = 0; j < bits.length; j++) bits[j] = Math.imul(j, 0x9e3779b1)
  const out = new Float32Array(input.length)
  const encoded = new Uint8Array((input.length * 16) / 3).fill(255)
  for (let i = 0; i < bits.length; i++) {
    for (let plane = 0; plane < 4; plane++)
      encoded[Math.floor(i / 3) * 16 + 4 * plane + (i % 3)] = (bits[i] >>> (8 * plane)) & 255
  }
  decodeBoundary(encoded, out)
  assert.deepEqual(new Uint32Array(out.buffer), bits)
})

test('a saturated asynchronous bridge cannot fall through to a PBO', () => {
  const copy = channel(true)
  try {
    setFeedbackBridge({ enqueue: () => null })
    assert.equal(
      copy(
        {
          getContext() {
            assert.fail('unexpected GL readback')
          },
        },
        3,
        3,
        new Uint8Array(36),
      ),
      false,
    )
  } finally {
    setFeedbackBridge(null)
  }
})

test('sparse particle returns match the complete float ledger after movement, gaps and retirement', () => {
  const grid = {
    dx: 0.05,
    ds: 0.05,
    nx: 512,
    ns: 640,
    left: 0,
    mask: new Uint8Array(512 * 640 * 4),
  }
  const origins = Array.from({ length: 4 }, (_, i) => ({ x: 2 + i * 4, s: 2 + i * 4 }))
  const m = {
    packet: new Float32Array(4 * patch * patch * 4),
    tex: {},
    dirty: origins.map(() => ({ left: patch, top: Infinity, right: 0, bottom: 0 })),
  }
  const gpu = m.packet.slice()
  const ledger = new Int32Array(area * 4 * 4)
  let bytes = 0
  const gl = {
    pixelStorei() {},
    texSubImage2D(t, l, x, y, w, h, format, type, src, offset) {
      assert.equal(offset, (y * patch + x) * 4)
      for (let j = 0; j < h; j++) {
        const from = offset + j * 4 * patch
        gpu.set(src.subarray(from, from + 4 * w), from)
      }
      bytes += 16 * w * h
    },
  }
  const renderer = {
    properties: { get: () => ({ __webglTexture: {} }) },
    state: { bindTexture() {}, unbindTexture() {} },
    getContext: () => gl,
  }
  for (const step of [2, -1, 32, 17]) {
    ledger.fill(0)
    if (step >= 0)
      for (let i = 0; i < (step === 17 ? 1 : 4); i++)
        ledger.set([2, -35, 0, 471], (i * area + step * 49) * 4)
    bytes = 0
    const ref = new Float32Array(gpu.length)
    deposit(ref, ledger, origins, { dx: 0.08 }, grid, 1)
    m.hasFlux = deposit(m.packet, ledger, origins, { dx: 0.08 }, grid, 1, m.dirty).changed
    uploadLedger(renderer, m)
    if (!m.hasFlux) assert.equal(bytes, 0)
    else assert.deepEqual(gpu, ref)
    assert.ok(bytes < gpu.byteLength / 4)
  }
})

test('pipeline catalog contains real instanced, stencil, float MRT, point and MSAA states', () => {
  assert.equal(new Set(catalog.map((row) => JSON.stringify(row))).size, catalog.length)
  assert.ok(catalog.some((r) => r[6] && r[1].some((a) => a[7])))
  assert.ok(catalog.some((r) => (r[3][0] & 4) !== 0))
  assert.ok(catalog.some((r) => r[2].filter((a) => a[1] === 34842).length === 3))
  assert.ok(catalog.some((r) => r[4] === 0 && r[1].some((a) => a[0] === 'parcel')))
  assert.ok(catalog.some((r) => r[2].some((a) => a[2] === 4)))
})
