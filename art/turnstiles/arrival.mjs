// Run after regenerating room 1 or the distance sculpt. Keep the same
// topology, collision extras and lightmap charts in the entrance download.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const assets = new URL('../../public/assets/', import.meta.url)
const extension = 'EXT_meshopt_compression'
const words = (...a) => Buffer.from(new Uint32Array(a).buffer)
function pack(name) {
  const file = new URL(name + '.glb', assets)
  const glb = readFileSync(file)
  const end = 20 + glb.readUInt32LE(12)
  const doc = JSON.parse(glb.subarray(20, end))
  if (doc.asset.extras?.arrival) return
  const bin = glb.subarray(end + 8)
  const chunks = []
  let size = 0
  function append(bytes) {
    const offset = size
    chunks.push(bytes, Buffer.alloc(-bytes.length & 3))
    size += (bytes.length + 3) & ~3
    return offset
  }
  const keys = new Map()
  for (const m of doc.meshes)
    for (const p of m.primitives)
      for (const [semantic, id] of Object.entries(p.attributes)) keys.set(id, semantic)
  for (const [id, a] of doc.accessors.entries()) {
    const view = doc.bufferViews[a.bufferView]
    const old = view.extensions?.[extension]
    const stride = view.byteLength / a.count
    const src = old || view
    const bytes = bin.subarray(src.byteOffset || 0, (src.byteOffset || 0) + src.byteLength)
    const data = Buffer.alloc(view.byteLength)
    if (old) MeshoptDecoder.decodeGltfBuffer(data, a.count, stride, bytes, old.mode)
    else bytes.copy(data)
    // Bound position error to 0.25 mm per axis in the hall. Preserve
    // float accessors so one shader and one parser work for all rooms.
    if (a.componentType === 5126) {
      const k = keys.get(id)
      const precision =
        k === 'NORMAL' ? 256 : k === 'POSITION' ? 2048 : k === 'TEXCOORD_1' ? 8192 : 4096
      const values = new Float32Array(data.buffer, data.byteOffset, data.length / 4)
      const round = (v) => Math.round(v * precision) / precision || 0
      for (let i = 0; i < values.length; i++) values[i] = round(values[i])
      if (a.min) {
        a.min = a.min.map(round)
        a.max = a.max.map(round)
      }
    } else if (keys.get(id) === '_IRRADIANCE') {
      const values = new Uint16Array(data.buffer, data.byteOffset, data.length / 2)
      for (let i = 0; i < values.length; i++)
        values[i] = Math.min(65535, Math.round(values[i] / 64) * 64)
    }
    const mode = view.target === 34963 ? 'TRIANGLES' : 'ATTRIBUTES'
    const encoded = MeshoptEncoder.encodeGltfBuffer(data, a.count, stride, mode)
    view.buffer = 1
    view.extensions = {
      [extension]: {
        buffer: 0,
        byteOffset: append(encoded),
        byteLength: encoded.length,
        byteStride: stride,
        mode,
        count: a.count,
      },
    }
  }
  for (const image of doc.images || []) {
    const v = doc.bufferViews[image.bufferView]
    let bytes = bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)
    if (!['bounce', 'focus', 'ripple0', 'ripple1'].includes(image.name)) {
      bytes = execFileSync(
        'python',
        [
          '-c',
          `import io,sys
from PIL import Image
im=Image.open(io.BytesIO(sys.stdin.buffer.read()))
im.thumbnail((768,768),Image.Resampling.LANCZOS)
im.save(sys.stdout.buffer,'WEBP',quality=82)`,
        ],
        { input: bytes },
      )
    }
    v.byteOffset = append(bytes)
    v.byteLength = bytes.length
  }
  if (doc.buffers.length === 1) {
    doc.buffers[0].extensions = { [extension]: { fallback: true } }
    doc.buffers.unshift({})
    doc.extensionsUsed = doc.extensionsRequired = [extension]
  }
  doc.asset.extras = { arrival: true }
  doc.buffers[0].byteLength = size
  const json = Buffer.from(JSON.stringify(doc))
  const header = Buffer.concat([json, Buffer.alloc(-json.length & 3, 32)])
  const result = Buffer.concat([
    words(0x46546c67, 2, 28 + header.length + size, header.length, 0x4e4f534a),
    header,
    words(size, 0x004e4942),
    ...chunks,
  ])
  writeFileSync(file, result)
  console.log(name, glb.length, '->', result.length)
}
pack('room1')
pack('leviathan')
