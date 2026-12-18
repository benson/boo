import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshoptDecoder } from 'meshoptimizer'
import { Box3, Matrix4, Quaternion, Vector3 } from 'three'

function hall(n) {
  const bytes = readFileSync('public/assets/room' + n + '.glb')
  const end = 20 + bytes.readUInt32LE(12)
  return { ...JSON.parse(bytes.subarray(20, end)), bin: bytes.subarray(end + 8) }
}

function bounds(doc, node) {
  const box = new Box3()
  for (const p of doc.meshes[node.mesh].primitives) {
    const { min, max } = doc.accessors[p.attributes.POSITION]
    box.expandByPoint(new Vector3(...min))
    box.expandByPoint(new Vector3(...max))
  }
  return box.applyMatrix4(transform(node))
}

function transform(node) {
  return new Matrix4().compose(
    new Vector3(...(node.translation ?? [])),
    new Quaternion(...(node.rotation ?? [])),
    new Vector3(...(node.scale ?? [1, 1, 1])),
  )
}

test('fixed fittings and shell finish above the ocean in all thirteen exports', async () => {
  await MeshoptDecoder.ready
  const templates = new Set([
    'Rope',
    'Ring',
    'Noodle',
    'Raft',
    'Grille',
    'Pad',
    'Wheel',
    'Bank',
    'Board',
  ])
  for (let n = 1; n <= 13; n++) {
    const doc = hall(n)
    for (const node of doc.nodes) {
      if (node.mesh == null || templates.has(node.name)) continue
      const min = bounds(doc, node).min.y
      if (min >= -0.0005) continue
      // The enclosed slide descends beyond the far wall. Inspect individual
      // vertices there, since one batch spans both sides of the exit.
      assert.equal(n, 4, `room ${n} ${node.name} reaches ${min} m`)
      const matrix = transform(node)
      const point = new Vector3()
      for (const p of doc.meshes[node.mesh].primitives) {
        const a = doc.accessors[p.attributes.POSITION]
        const v = doc.bufferViews[a.bufferView].extensions.EXT_meshopt_compression
        const data = new Uint8Array(v.count * v.byteStride)
        MeshoptDecoder.decodeGltfBuffer(
          data,
          v.count,
          v.byteStride,
          doc.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength),
          v.mode,
        )
        const xyz = new Float32Array(data.buffer)
        for (let i = 0; i < xyz.length; i += 3) {
          point.fromArray(xyz, i).applyMatrix4(matrix)
          assert.ok(point.y >= -0.0005 || point.z < -43, node.name)
        }
      }
    }
  }
})

test('the idle lane lines, inflatables and pontoons draw less than 20 cm', () => {
  for (const [n, name, offset] of [
    [2, 'Rope', 0.18],
    [3, 'Ring', 0.62],
    [3, 'Raft', 0.36],
    [3, 'Noodle', 0.12],
    [6, 'Pad', 0],
  ]) {
    const doc = hall(n)
    const mesh = doc.nodes.find((o) => o.name === name)
    const block = doc.nodes.find((o) => o.extras?.type === name.toLowerCase())
    const keel = block.extras.top - offset + bounds(doc, mesh).min.y
    assert.ok(keel < 0 && keel > -0.2, name)
  }
})

test('moving hard surfaces clear the water through their travel before release', () => {
  for (const [n, name, roll, pitch] of [
    [5, 'Grille', 0, 0],
    [7, 'Bank', 0.36, 0],
    [12, 'Board', 0.195, 0.061],
  ]) {
    const doc = hall(n)
    const box = bounds(
      doc,
      doc.nodes.find((o) => o.name === name),
    )
    const top = Math.min(
      ...doc.nodes.filter((o) => o.extras?.type === name.toLowerCase()).map((o) => o.extras.top),
    )
    for (const a of [roll, -roll])
      for (const b of [pitch, -pitch]) {
        const rotation = new Matrix4().makeRotationX(b).multiply(new Matrix4().makeRotationZ(a))
        assert.ok(top + box.clone().applyMatrix4(rotation).min.y > 0, name)
      }
  }
})
