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

test('every exported foundation seals the waterline without deep piers', async () => {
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
    const bases = doc.nodes.find((o) => o.name === 'room').extras.foundations ?? []
    assert.equal(
      bases.length / 4,
      // Split walls under two wired galleries and the stairs. The booth
      // replaces one service platform in Pump Hall.
      [31, 46, 26, 22, 37, 27, 48, 0, 55, 8, 72, 20, 0][n - 1],
      'foundation count ' + n,
    )
    const feet = []
    for (let i = 0; i < bases.length; i += 4) {
      const [x, s, w, l] = bases.slice(i, i + 4)
      for (const dx of [-1, 1])
        for (const ds of [-1, 1]) feet.push([x + (dx * w) / 2, s + (ds * l) / 2])
    }
    if (n === 8)
      for (let j = 0; j < 20; j++) {
        const a = (j * Math.PI) / 10
        for (const d of [-1, 1])
          feet.push([
            15 * Math.sin(a) + d * 2.44 * Math.cos(a),
            16 - 15 * Math.cos(a) + d * 2.44 * Math.sin(a),
          ])
      }
    const vertices = []
    for (const node of doc.nodes) {
      if (node.mesh == null || templates.has(node.name)) continue
      const min = bounds(doc, node).min.y
      if (min >= -0.0005) continue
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
          // The enclosed flume continues outside the last wall.
          assert.ok(point.y >= -0.6 || (n === 4 && point.z < -43), node.name)
          if (node.name === 'Bath' && point.y <= -0.5) vertices.push([point.x, -point.z])
        }
      }
    }
    for (const [x, s] of feet) {
      assert.ok(
        vertices.some(([u, v]) => Math.hypot(u - x, v - s) < 0.045),
        `missing footing in room ${n} at ${x},${s}`,
      )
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
