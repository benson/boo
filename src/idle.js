import { startup } from './startup.js'

// Bound speculative work to one slice per animation frame. The idle
// deadline can expire on a saturated laptop, so allow a bounded timeout.
export const chunk = 256 * 1024
export function idleFrame(signal) {
  return new Promise((resolve) => {
    let raf, idle
    function done() {
      signal?.removeEventListener('abort', cancel)
      resolve()
    }
    function cancel() {
      cancelAnimationFrame(raf)
      if (idle != null) cancelIdleCallback(idle)
      done()
    }
    if (signal?.aborted) return resolve()
    signal?.addEventListener('abort', cancel, { once: true })
    raf = requestAnimationFrame(() => {
      if (globalThis.requestIdleCallback) idle = requestIdleCallback(done, { timeout: 50 })
      else done()
    })
  })
}

export async function ahead(load, signal) {
  await idleFrame(signal)
  if (signal.aborted) return null
  startup.trace?.events.push('prefetch request')
  const response = await load()
  const reader = response.body.getReader()
  const parts = []
  let left = chunk
  while (!signal.aborted) {
    const { done, value } = await reader.read()
    if (done) break
    for (let offset = 0; offset < value.byteLength;) {
      if (!left) {
        await idleFrame(signal)
        if (signal.aborted) return null
        left = chunk
      }
      const n = Math.min(left, value.byteLength - offset)
      parts.push(value.subarray(offset, offset + n))
      startup.trace?.events.push('prefetch ' + n + 'B')
      offset += n
      left -= n
    }
  }
  return signal.aborted ? null : parts
}
