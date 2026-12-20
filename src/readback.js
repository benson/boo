// PBOs are owned by a channel until the corresponding fence signals.
// Gameplay polls once before submitting any work for the next frame.
// No read may wait for a busy slot or reinterpret a failed fence as ready.
const streams = []
export const transfers = {
  asyncReads: 0,
  boundaries: 0,
  peakLedgerBytes: 0,
  workerReads: 0,
  submit: 0,
  polls: 0,
  misses: 0,
  skipped: 0,
  reads: 0,
  bytes: 0,
  fence: 0,
  map: 0,
  apply: 0,
}
let timing = false
export function measureTransfers() {
  timing = true
}
export function pollCopies() {
  for (const stream of streams) stream.poll()
}
// Place gameplay fences after the last render command. On a tile renderer
// a copy can already have signalled while later work is still in flight.
export function sealCopies() {
  for (const stream of streams) stream.seal()
}

// Water (the first and largest copy), sight and gaze occupy consecutive
// ranges in ONE pack buffer. One fence and one browser round-trip per frame.
let bridge
export function setFeedbackBridge(value) {
  bridge = value
}
let gameplay
export function channel(defer = false) {
  if (defer && gameplay) return gameplay
  let gl,
    head = 0,
    count = 0
  let packet
  const ring = Array.from({ length: 3 }, () => ({ parts: [], size: 0 }))
  function seal() {
    packet = null
    for (let i = 0; i < count; i++) {
      const slot = ring[(head + i) % 3]
      if (slot.fence === undefined) slot.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    }
  }
  function poll() {
    while (count) {
      const slot = ring[head]
      if (slot.fence === undefined) return
      const t = timing ? performance.now() : 0
      const status = slot.fence ? gl.clientWaitSync(slot.fence, 0, 0) : gl.WAIT_FAILED
      if (timing) {
        transfers.polls++
        transfers.fence += performance.now() - t
      }
      if (status === gl.TIMEOUT_EXPIRED) {
        if (timing) transfers.misses++
        return
      }
      if (slot.fence) gl.deleteSync(slot.fence)
      slot.fence = undefined
      head = (head + 1) % 3
      count--
      if (status !== gl.ALREADY_SIGNALED && status !== gl.CONDITION_SATISFIED) {
        gl.deleteBuffer(slot.buffer)
        slot.buffer = null
        for (let i = 0; i < slot.size; i++)
          slot.parts[i].failed?.(new Error('Invalid GPU feedback fence'))
      } else {
        const start = timing ? performance.now() : 0
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer)
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, slot.bytes, 0, slot.used)
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
        const end = timing ? performance.now() : 0
        for (let i = 0; i < slot.size; i++) {
          const part = slot.parts[i]
          part.array.set(part.view)
          part.done(part.array, part.owner)
        }
        if (timing) {
          transfers.reads++
          transfers.bytes += slot.used
          transfers.map += end - start
          transfers.apply += performance.now() - end
        }
      }
      for (let i = 0; i < slot.size; i++) {
        const part = slot.parts[i]
        part.done = part.failed = part.array = part.owner = null
      }
    }
  }
  streams.push({ poll, seal })
  function copy(renderer, width, height, array, owner, done, failed) {
    if (defer && bridge) {
      const queued = bridge.enqueue(renderer, width, array, owner, done)
      // A populated bridge owns gameplay readbacks exclusively. A full
      // ring or a tiny viewport keeps the last completed sample.
      return queued ?? false
    }
    gl ??= renderer.getContext()
    const target = gl.PIXEL_PACK_BUFFER
    if (packet && packet.used + array.byteLength > packet.bytes.length) seal()
    if (!packet) {
      if (count === 3) {
        if (timing) transfers.skipped++
        return false
      }
      packet = ring[(head + count) % 3]
      packet.size = packet.used = 0
      packet.buffer ??= gl.createBuffer()
      const bytes = array.byteLength + (defer ? 136 : 0)
      if (packet.bytes?.length !== bytes) packet.bytes = new Uint8Array(bytes)
      gl.bindBuffer(target, packet.buffer)
      gl.bufferData(target, bytes, gl.STREAM_READ)
      count++
    } else gl.bindBuffer(target, packet.buffer)
    const slot = packet
    const type =
      array instanceof Uint16Array
        ? gl.HALF_FLOAT
        : array instanceof Float32Array
          ? gl.FLOAT
          : gl.UNSIGNED_BYTE
    gl.readPixels(0, 0, width, height, gl.RGBA, type, slot.used)
    gl.bindBuffer(target, null)
    const part = (slot.parts[slot.size++] ??= {})
    if (
      part.view?.buffer !== slot.bytes.buffer ||
      part.view.byteOffset !== slot.used ||
      part.view.length !== array.length ||
      part.view.constructor !== array.constructor
    )
      part.view = new array.constructor(slot.bytes.buffer, slot.used, array.length)
    Object.assign(part, { array, owner, done, failed })
    slot.used += array.byteLength
    if (!defer) seal()
    return true
  }
  copy.poll = poll
  if (defer) gameplay = copy
  return copy
}

// MPM's boundary dispatch can outlive a room or be awaited in isolation by
// a headless test. Keep polling asynchronously even if rAF is suspended.
let boundaryCopy
export function setBoundaryCopy(copy) {
  boundaryCopy = copy
}
const boundary = channel()
export function readBoundary(renderer, width, height, array) {
  if (boundaryCopy) return boundaryCopy(renderer, array)
  return new Promise((resolve, reject) => {
    let pending = true
    const done = () => {
      pending = false
      resolve()
    }
    const fail = (e) => {
      pending = false
      reject(e)
    }
    if (!boundary(renderer, width, height, array, null, done, fail))
      return fail(new Error('Boundary queue full'))
    function check() {
      if (!pending) return
      boundary.poll()
      if (pending) setTimeout(check, 2)
    }
    setTimeout(check, 2)
  })
}
