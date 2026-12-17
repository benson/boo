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

  test(`Room 1-${n} keeps moving props, lighting attributes and the submerged mesh`, () => {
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
    const { min, max } = doc.accessors[mesh('Undertow').primitives[0].attributes.POSITION]
    assert.ok(max[2] - min[2] >= 200)
    assert.ok(max[1] < -3)
  })
}
