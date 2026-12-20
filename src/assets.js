import { ahead } from './idle.js'
export function asset(name) {
  return import.meta.env.BASE_URL + 'assets/' + name + '?v=' + __ASSET_VERSIONS__[name]
}

const packed = import.meta.env?.PROD && !!globalThis.DecompressionStream
let next

async function request(name, priority, signal) {
  const url = asset(name)
  const response = await fetch(packed ? url.replace('.glb?', '.glb.bin?') : url, {
    priority,
    // Build-hashed URLs change whenever the corresponding bytes change.
    cache: packed ? 'force-cache' : 'default',
    signal,
  })
  if (!response.ok) throw new Error('Cannot load ' + name + ' (' + response.status + ')')
  return response
}

// Only one upcoming GLB. Keep the compressed bytes, never schedule image
// decode, meshopt work, scene construction or GPU uploads during gameplay.
export function prefetch(name) {
  if (next?.name === name) return
  next?.controller.abort()
  next = null
  if (!name || navigator.connection?.saveData) return
  const controller = new AbortController()
  const bytes = ahead(() => request(name, 'low', controller.signal), controller.signal).catch(
    () => null,
  )
  next = { name, controller, bytes }
}

export async function model(loader, name, priority = 'auto') {
  let data
  if (next?.name === name) {
    const pending = next
    next = null
    const parts = await pending.bytes
    if (parts) data = new Blob(parts)
  }
  if (!data && !packed) return loader.loadAsync(asset(name))
  const response = data ? new Response(data) : await request(name, priority)
  const bytes = packed
    ? await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : await response.arrayBuffer()
  return loader.parseAsync(bytes, '')
}
