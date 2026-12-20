import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channel, pollCopies } from '../src/readback.js'
import { enabled } from '../src/perf.js'

test('no timer queries unless requested', () => assert.equal(enabled, false))
test('readback never waits or maps a busy buffer and retires in order', () => {
  let allocated = 0,
    orphaned = 0,
    ready = 0,
    reads = 0,
    fence = 0
  const gl = {
    PIXEL_PACK_BUFFER: 1,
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
