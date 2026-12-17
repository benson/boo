// Keep all maps (including the nonstandard light and wave inputs) in one request.
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'

const read = (file) => readFileSync(new URL('build/' + file, import.meta.url))
const creature = process.argv[2] === 'creature'
const bytes = read(creature ? 'near.glb' : 'shell.glb')
const end = 20 + bytes.readUInt32LE(12)
const doc = JSON.parse(bytes.subarray(20, end))
const bin = bytes.subarray(end + 8)
const chunks = []
let offset = 0
function append(buffer, pad = 0) {
  const start = offset
  const padding = Buffer.alloc((4 - (buffer.length % 4)) % 4, pad)
  chunks.push(buffer, padding)
  offset += buffer.length + padding.length
  return start
}

await MeshoptEncoder.ready
const compression = 'EXT_meshopt_compression'
const webp = 'EXT_texture_webp'
for (const key of ['extensionsUsed', 'extensionsRequired']) {
  doc[key] = [...(doc[key] || []), compression, ...(creature ? [] : [webp])]
}
doc.buffers[0].extensions = { [compression]: { fallback: true } }
doc.buffers.unshift({ byteLength: 0 })
for (const [index, view] of doc.bufferViews.entries()) {
  const accessor = doc.accessors.find((a) => a.bufferView === index)
  const data = bin.subarray(view.byteOffset || 0, (view.byteOffset || 0) + view.byteLength)
  const byteStride = data.byteLength / accessor.count
  const mode = view.target === 34963 ? 'TRIANGLES' : 'ATTRIBUTES'
  const compressed = MeshoptEncoder.encodeGltfBuffer(data, accessor.count, byteStride, mode)
  view.buffer = 1
  view.extensions = {
    [compression]: {
      buffer: 0,
      byteOffset: append(compressed),
      byteLength: compressed.length,
      byteStride,
      count: accessor.count,
      mode,
    },
  }
}

if (!creature) {
  // These colors carry per-corner diffuse lighting, separate from surface albedo.
  for (const mesh of doc.meshes)
    for (const { attributes } of mesh.primitives) {
      if (attributes.COLOR_0 !== undefined) {
        attributes._IRRADIANCE = attributes.COLOR_0
        delete attributes.COLOR_0
      }
    }
  doc.images = []
  doc.textures = []
  const ids = new Map()
  function map(name) {
    if (!ids.has(name)) {
      const data = read(name + '.webp')
      const source = doc.images.length
      const bufferView = doc.bufferViews.length
      doc.bufferViews.push({ buffer: 0, byteOffset: append(data), byteLength: data.length })
      doc.images.push({ bufferView, mimeType: 'image/webp', name })
      ids.set(name, doc.textures.length)
      doc.textures.push({ extensions: { [webp]: { source } } })
    }
    return ids.get(name)
  }
  for (const mat of doc.materials) {
    const key = mat.extras?.finish
    if (!key) continue
    const pbr = mat.pbrMetallicRoughness
    pbr.baseColorTexture = { index: map(key) }
    pbr.metallicRoughnessTexture = { index: map(key + '-orm') }
    pbr.roughnessFactor = 1
    mat.occlusionTexture = { index: map(key + '-orm') }
    mat.normalTexture = { index: map(key + '-n') }
  }
  doc.scenes[0].extras = {
    bounce: map('bounce'),
    focus: map('focus'),
    waves: [map('ripple0'), map('ripple1')],
  }
}
doc.buffers[0].byteLength = offset
const body = Buffer.concat(chunks)
chunks.length = 0
offset = 0
append(Buffer.from(JSON.stringify(doc)), 32)
const json = Buffer.concat(chunks)
const words = (...values) => Buffer.from(new Uint32Array(values).buffer)
const out = Buffer.concat([
  words(0x46546c67, 2, 28 + json.length + body.length, json.length, 0x4e4f534a),
  json,
  words(body.length, 0x004e4942),
  body,
])
const name = creature ? 'leviathan-near' : 'room' + (process.argv[2] || 1)
writeFileSync(new URL(`../../public/assets/${name}.glb`, import.meta.url), out)
console.log(out.length, 'bytes', doc.images?.length ?? 0, 'textures')
for (const mesh of doc.meshes)
  console.log(
    mesh.name,
    mesh.primitives.reduce((n, p) => n + doc.accessors[p.indices].count / 3, 0),
    'triangles',
  )
