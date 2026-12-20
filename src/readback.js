// Queue a copy from the currently bound, single-sample RGBA attachment.
// Consume only completed copies. Keep the last valid sample if the GPU
// is behind. No waiting, mapping a busy buffer or unbounded allocations.
const streams = []
export function pollCopies() {
  for (const stream of streams) stream.poll()
}

export function channel() {
  let gl
  const free = [],
    pending = []
  function poll() {
    while (pending.length) {
      const slot = pending[0]
      const status = gl.clientWaitSync(slot.fence, 0, 0)
      if (status === gl.TIMEOUT_EXPIRED) return
      pending.shift()
      gl.deleteSync(slot.fence)
      free.push(slot)
      if (status === gl.WAIT_FAILED) {
        // A lost fence must never authorize a read of an unfinished buffer.
        gl.deleteBuffer(slot.buffer)
        slot.buffer = slot.done = slot.owner = null
        console.warn('Discarding an invalid GPU feedback fence')
        continue
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, slot.array)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
      slot.done(slot.array, slot.owner)
      slot.done = slot.owner = null
    }
  }
  streams.push({ poll })
  function copy(renderer, width, height, array, owner, done) {
    gl ??= renderer.getContext()
    if (pending.length >= 3) return false
    const slot = free.pop() ?? {}
    slot.buffer ??= gl.createBuffer()
    const target = gl.PIXEL_PACK_BUFFER
    gl.bindBuffer(target, slot.buffer)
    // Orphan the store even when the size matches. Chromium otherwise
    // discards its READ shadow on overwrite and can stall on the next map.
    gl.bufferData(target, array.byteLength, gl.STREAM_READ)
    const type =
      array instanceof Uint16Array
        ? gl.HALF_FLOAT
        : array instanceof Float32Array
          ? gl.FLOAT
          : gl.UNSIGNED_BYTE
    gl.readPixels(0, 0, width, height, gl.RGBA, type, 0)
    gl.bindBuffer(target, null)
    slot.array = array
    slot.owner = owner
    slot.done = done
    slot.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    pending.push(slot)
    return true
  }
  return copy
}
