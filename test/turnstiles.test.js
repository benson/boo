import { metresPerUnit, swim } from '../src/ocean.js'
import { Object3D, Vector3 } from 'three'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const props = [[], ['Rope'], ['Raft', 'Ring', 'Noodle', 'Spray'], ['Flume', 'Glass']]
for (const n of [1, 2, 3, 4]) {
  const bytes = readFileSync(`public/assets/room${n}.glb`)
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))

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

test('the shared browser model retains its eyes, teeth, fins and kilometre scale', () => {
  assert.ok(asset.length < 6_000_000)
  for (const name of ['Hide', 'Web', 'Iris', 'Ivory', 'Gum', 'Throat', 'Keel'])
    assert.ok(animal.meshes.find((m) => m.name === name)?.primitives.length)
  assert.ok((jaw - Math.min(...bounds.map((b) => b.min[2]))) * metresPerUnit > 1000)
})

test('approach is reversible and the leading jaw reaches water level at full stare', () => {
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
  assert.equal(top.x, eye.x)
  assert.equal(top.z, eye.z)
  assert.ok(Math.abs(top.y + jaw * metresPerUnit) < 0.15)
  assert.deepEqual(poseAt(4.2), midway)
  assert.deepEqual(poseAt(1), rest)
  assert.equal(model.scale.x, metresPerUnit)
})
