import { PlaneGeometry } from 'three'
import { clipBands, retireDepth, waterRows } from '../src/tiles.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channel, pollCopies } from '../src/readback.js'
import { readMPMTimes, enabled } from '../src/perf.js'

test('MPM copy spans pack end to marker start and rejects missing/negative timestamps', () => {
  const frame = { gpu: {} }
  for (const end of [0n, 2n, 2500000n]) {
    readMPMTimes(frame, ['MPM pack', 'MPM copy'], [1000000n, 2000000n, end, 4000000n])
  }
  assert.equal(frame.gpu['MPM pack'], 3)
  assert.equal(frame.gpu['MPM copy'], 0.5)
  assert.equal(frame.invalidIntervals, 2)
})

test('transient depth retires only on private framebuffers with no depth consumers', () => {
  let bound = null
  const events = []
  const gl = {
    DRAW_FRAMEBUFFER: 36009,
    DEPTH_ATTACHMENT: 36096,
    STENCIL_ATTACHMENT: 36128,
    invalidateFramebuffer: (t, a) => events.push([t, ...a]),
  }
  const renderer = { getRenderTarget: () => bound, getContext: () => gl }
  retireDepth(renderer)
  bound = { depthBuffer: false }
  retireDepth(renderer)
  bound = { depthBuffer: true, depthTexture: {} }
  retireDepth(renderer)
  assert.deepEqual(events, [])
  bound = { depthBuffer: true }
  retireDepth(renderer)
  bound.stencilBuffer = true
  retireDepth(renderer)
  assert.deepEqual(events, [[36009, 36096], [36009, 36096, 36128]])
})

test('ocean culling keeps oblique, displaced edge rows and skips sky-only views', () => {
  const grid = {
    parameters: { widthSegments: 8, heightSegments: 100 },
    setDrawRange(first, count) {
      this.range = [first / 48, (first + count) / 48]
    },
  }
  const clip = (x, y, z, constant) => ({ normal: { x, y, z }, constant })
  const view = (planes, h = 1.8) => waterRows(planes, 100, 11, h, grid)
  assert.equal(view([clip(0, 1, 0, -2)]), false)
  assert.equal(view([clip(0, 1, 0, -2)], 8), true)
  assert.deepEqual(grid.range, [0, 100])
  // z from -70 to -20, with x and crest height widening the visible interval.
  assert.equal(view([clip(1, 0, 1, 70), clip(0, 1, -1, -20)]), true)
  assert.ok(grid.range[0] <= 18 && grid.range[0] >= 17)
  assert.equal(grid.range[1], 83)
  assert.equal(view([clip(0, 0, -1, -105)]), false)
})

test('no timer queries unless requested', () => assert.equal(enabled, false))
test('readback never waits or maps a busy buffer and retires in order', () => {
  let allocated = 0,
    orphaned = 0,
    ready = 0,
    reads = 0,
    fence = 0
  const gl = {
    PIXEL_PACK_BUFFER: 1,
    CONDITION_SATISFIED: 1,
    TIMEOUT_EXPIRED: 2,
    WAIT_FAILED: 3,
    createBuffer() {
      allocated++
      return {}
    },
    bindBuffer() {},
    bufferData() {
      orphaned++
    },
    readPixels(x, y, w, h, fmt, type, offset) {
      assert.equal(offset, 0)
    },
    fenceSync() {
      return ++fence
    },
    deleteSync() {},
    clientWaitSync(n, flags, timeout) {
      assert.equal(timeout, 0)
      return n > ready ? 2 : 1
    },
    getBufferSubData() {
      reads++
    },
  }
  const renderer = { getContext: () => gl }
  const copy = channel()
  const results = []
  function submit(n) {
    return copy(renderer, 1, 1, new Uint8Array(4), n, (_, id) => results.push(id))
  }
  for (let i = 1; i <= 3; i++) assert.ok(submit(i))
  assert.equal(submit(4), false)
  pollCopies()
  assert.equal(reads, 0)
  ready = 2
  pollCopies()
  assert.deepEqual(results, [1, 2])
  submit(5)
  assert.equal(allocated, 3)
  assert.equal(orphaned, 4)
  ready = 4
  pollCopies()
  assert.deepEqual(results, [1, 2, 3, 5])
})

test('lateral water clipping preserves every triangle and restores the full grid for mirrors', () => {
  const mesh = new PlaneGeometry(18, 110, 128, 64)
  const full = mesh.index
  const planes = [{ normal: { x: 1, y: 0, z: 0 }, constant: 0 }]
  const clip = (shared = false) => {
    mesh.setDrawRange(0, full.count)
    return clipBands(planes, 32, 11, 1.8, mesh, shared)
  }
  assert.equal(clip(), true)
  const index = mesh.index
  const version = index.version
  assert.equal(mesh.drawRange.count, 96 * 64 * 6)
  const starts = Array.from({ length: 96 * 64 }, (_, i) => i * 6)
  starts.sort((a, b) => index.array[a] - index.array[b])
  for (const [i, at] of starts.entries()) {
    const source = (Math.floor(i / 96) * 128 + 32 + i % 96) * 6
    assert.deepEqual(index.array.subarray(at, at + 6), full.array.subarray(source, source + 6))
  }
  clip()
  assert.equal(index.version, version)
  planes[0].constant = -12
  assert.equal(clip(), false)
  assert.equal(clip(true), true)
  assert.equal(mesh.index, full)
  assert.equal(mesh.drawRange.count, Infinity)
})
