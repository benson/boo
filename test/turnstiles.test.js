import { metresPerUnit, swim, turnPeriod, follow, detailMask } from '../src/ocean.js'
import { Object3D, Vector3 } from 'three'
import { MeshoptDecoder } from 'meshoptimizer'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const props = [[], ['Rope'], ['Raft', 'Ring', 'Noodle', 'Spray'], ['Flume', 'Glass']]
for (const n of [1, 2, 3, 4]) {
  const bytes = readFileSync(`public/assets/room${n}.glb`)
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))

  test(`Room 1-${n} has no submerged landing or floor beneath the water`, async () => {
    await MeshoptDecoder.ready
    const bin = bytes.subarray(28 + bytes.readUInt32LE(12))
    function decode(id) {
      const accessor = doc.accessors[id]
      const view = doc.bufferViews[accessor.bufferView].extensions.EXT_meshopt_compression
      const { byteOffset, byteLength, byteStride, count, mode } = view
      const data = new Uint8Array(count * byteStride)
      MeshoptDecoder.decodeGltfBuffer(
        data,
        count,
        byteStride,
        bin.subarray(byteOffset, byteOffset + byteLength),
        mode,
      )
      const Type = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array }[
        accessor.componentType
      ]
      return new Type(data.buffer)
    }

    // The shell and fittings use world coordinates. Ignore the flume exit
    // beyond the far wall and the downward-facing ends of the supports.
    const end = n === 4 ? 43 : doc.nodes.find((o) => o.name === 'room').extras.length
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    for (const node of doc.nodes.filter((o) => ['Bath', 'Detail'].includes(o.name))) {
      for (const { attributes, indices } of doc.meshes[node.mesh].primitives) {
        if (doc.accessors[attributes.POSITION].min[1] >= 0) continue
        const p = decode(attributes.POSITION),
          ix = decode(indices)
        for (let i = 0; i < ix.length; i += 3) {
          a.fromArray(p, ix[i] * 3)
          if (a.y >= -0.001 || -a.z > end) continue
          b.fromArray(p, ix[i + 1] * 3)
          c.fromArray(p, ix[i + 2] * 3)
          const normal = b.sub(a).cross(c.sub(a))
          assert.ok(normal.y <= 0.99 * normal.length(), `Submerged face at ${a.toArray()}`)
        }
      }
    }
  })

  test(`Room 1-${n} embeds its surface, lighting and water maps`, () => {
    assert.ok(bytes.length < 25_000_000)
    const { bounce, waves, focus } = doc.scenes[0].extras
    const image = (id) => doc.images[doc.textures[id].extensions.EXT_texture_webp.source]
    assert.equal(image(bounce).name, 'bounce')
    assert.equal(image(focus).name, 'focus')
    assert.equal(new Set(waves.map((id) => image(id).name)).size, 2)
    const finishes = new Set()
    for (const m of doc.materials) {
      if (!m.extras?.finish) continue
      const key = m.extras.finish
      finishes.add(key)
      assert.equal(image(m.pbrMetallicRoughness.baseColorTexture.index).name, key)
      assert.equal(image(m.normalTexture.index).name, key + '-n')
      assert.equal(image(m.pbrMetallicRoughness.metallicRoughnessTexture.index).name, key + '-orm')
    }
    const expected = ['enamel', 'ivory', 'wet', 'cast']
    if (n === 1) expected.push('grout')
    assert.deepEqual(finishes, new Set(expected))
  })

  test(`Room 1-${n} keeps moving props and lighting attributes without a local creature`, () => {
    const mesh = (name) => doc.meshes[doc.nodes.find((n) => n.name === name).mesh]
    for (const name of props[n - 1]) assert.ok(mesh(name).primitives.length)
    const baked = ['Bath', 'Detail', 'Wayfinding']
    if (n === 1) baked.push('Caps')
    if (n === 4) baked.push('Flume')
    for (const name of baked) {
      const bake = ['Bath', 'Caps'].includes(name) ? 'TEXCOORD_1' : '_IRRADIANCE'
      for (const { attributes } of mesh(name).primitives)
        assert.equal(
          doc.accessors[attributes[bake]].count,
          doc.accessors[attributes.POSITION].count,
        )
    }
    assert.equal(
      doc.nodes.some((node) => node.name === 'Undertow'),
      false,
    )
  })
}

const asset = readFileSync('public/assets/leviathan.glb')
const animal = JSON.parse(asset.subarray(20, 20 + asset.readUInt32LE(12)))
const bounds = animal.meshes.flatMap((m) =>
  m.primitives.map((p) => animal.accessors[p.attributes.POSITION]),
)
const jaw = Math.max(...bounds.map((b) => b.max[2]))

test('the shared browser model retains its wet eyes, closed mouth, mantle, arms and kilometre scale', () => {
  assert.ok(asset.length < 6_000_000)
  for (const name of [
    'Hide',
    'Fold',
    'Mouth',
    'Eye',
    'Iris',
    'Mantle',
    'Arm',
    'Sucker',
    'Scar',
    'Shell',
  ])
    assert.ok(animal.meshes.find((m) => m.name === name)?.primitives.length)
  for (const name of ['Eye', 'Iris']) {
    const material = animal.materials.find((m) => m.name === name)
    assert.ok(material)
    assert.ok(!material.emissiveFactor?.some((v) => v > 0))
  }
  assert.ok((jaw - Math.min(...bounds.map((b) => b.min[2]))) * metresPerUnit > 1000)
})

test('the compressed close model retains the anatomy and adds recessed cup detail', () => {
  const data = readFileSync('public/assets/leviathan-near.glb')
  const near = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  assert.ok(data.length < 10_000_000)
  assert.ok(near.extensionsRequired.includes('EXT_meshopt_compression'))
  for (const mesh of animal.meshes) {
    const { name } = mesh
    const p = near.meshes.find((m) => m.name === name).primitives[0]
    const { POSITION, NORMAL, _CUP } = p.attributes
    assert.equal(near.accessors[POSITION].count, near.accessors[NORMAL].count)
    if (name === 'Sucker' || name === 'Shell')
      assert.equal(near.accessors[_CUP].count, near.accessors[POSITION].count)
    if (['Eye', 'Fold', 'Arm', 'Sucker', 'Hide'].includes(name))
      assert.ok(
        near.accessors[p.indices].count > 5 * animal.accessors[mesh.primitives[0].indices].count,
      )
  }
})

test('broadside, close eye and shaft views select independent regions with hysteresis', () => {
  assert.equal(detailMask(new Vector3(25, 6, -4), 3), 0)
  assert.equal(detailMask(new Vector3(7, 7, 5)), 1)
  assert.equal(detailMask(new Vector3(0, -21, -24)), 2)
  assert.equal(detailMask(new Vector3(0, -7, -14)), 3)
  const edge = new Vector3(14, 0, 0)
  assert.equal(detailMask(edge, 1), 1)
  assert.equal(detailMask(edge, 0), 0)
  edge.set(0, -25, -24)
  assert.equal(detailMask(edge, 2), 2)
  assert.equal(detailMask(edge, 0), 0)
})

test('the animal turns over five minutes and drifts slowly between stares', () => {
  const model = new Object3D()
  const eye = new Vector3()
  swim(model, eye, 0, 0)
  const initial = model.rotation.y
  const rest = model.position.clone()
  swim(model, eye, 0, 1)
  assert.ok(model.position.distanceTo(rest) < 6.5)
  swim(model, eye, 0, 52)
  assert.ok(model.position.x > 200)
  assert.equal(turnPeriod, 300)
  swim(model, eye, 0, turnPeriod)
  assert.ok(Math.abs(model.rotation.y - initial - 2 * Math.PI) < 1e-6)
})

test('the eye tracks an overhead player only within its turning range', () => {
  const model = new Object3D()
  model.scale.setScalar(metresPerUnit)
  model.rotation.z = Math.PI / 2
  model.updateMatrixWorld()
  assert.equal(follow(model, new Vector3(0, 400, 170)), true)
  assert.equal(follow(model, new Vector3(0, -400, 170)), false)
})

test('approach is reversible and the leading jaw reaches water level at full stare', async () => {
  const model = new Object3D()
  model.scale.setScalar(metresPerUnit)
  const eye = new Vector3(90, 2, -17)
  function poseAt(t) {
    swim(model, eye, t, 3)
    return model.position.clone()
  }
  const rest = poseAt(0)
  assert.deepEqual(rest, poseAt(2.4))
  const midway = poseAt(4.2)
  assert.ok(rest.y < midway.y && midway.y < poseAt(5.1).y)
  const top = poseAt(6)
  // Find the leading vertex in the actual GLB and check contact after turning.
  const a = bounds.find((b) => b.max[2] === jaw)
  const view = animal.bufferViews[a.bufferView]
  const { byteOffset, byteLength, count, byteStride, mode } =
    view.extensions.EXT_meshopt_compression
  const base = 28 + asset.readUInt32LE(12) + byteOffset
  const data = new Uint8Array(count * byteStride)
  await MeshoptDecoder.ready
  MeshoptDecoder.decodeGltfBuffer(
    data,
    count,
    byteStride,
    asset.subarray(base, base + byteLength),
    mode,
  )
  const points = new Float32Array(data.buffer)
  const lip = new Vector3()
  for (let i = 0; i < points.length; i += 3) if (points[i + 2] > lip.z) lip.fromArray(points, i)
  assert.ok(model.localToWorld(lip).distanceTo(new Vector3(eye.x, 0, eye.z)) < 0.01)
  assert.ok(top.distanceTo(poseAt(5.9)) < 1)
  assert.ok(rest.distanceTo(poseAt(2.5)) < 1)
  assert.ok(Math.abs(top.y + jaw * metresPerUnit) < 0.15)
  assert.deepEqual(poseAt(4.2), midway)
  assert.deepEqual(poseAt(1), rest)
  assert.equal(model.scale.x, metresPerUnit)
})
