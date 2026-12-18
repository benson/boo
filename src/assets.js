export function asset(name) {
  return import.meta.env.BASE_URL + 'assets/' + name + '?v=' + __ASSET_VERSIONS__[name]
}

export async function model(loader, name, priority = 'auto') {
  if (!import.meta.env.PROD || !globalThis.DecompressionStream) return loader.loadAsync(asset(name))
  const response = await fetch(asset(name).replace('.glb?', '.glb.bin?'), { priority })
  if (!response.ok) throw new Error('Cannot load ' + name + ' (' + response.status + ')')
  const bytes = await new Response(
    response.body.pipeThrough(new DecompressionStream('gzip')),
  ).arrayBuffer()
  return loader.parseAsync(bytes, '')
}
