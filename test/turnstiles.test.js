import { windowView, metresPerUnit, swim, turnPeriod, follow, lidAt, dart } from '../src/ocean.js'
import { PerspectiveCamera, Object3D, Vector3 } from 'three'
import { MeshoptDecoder } from 'meshoptimizer'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('observation glass preserves world parallax during a strafe and turn', () => {
  const model = new Object3D()
  model.position.set(32, -19, 96)
  model.rotation.set(-Math.PI / 2, 0, 0.48)
  model.updateMatrixWorld()
  for (const shaft of [true, false]) {
    const camera = new PerspectiveCamera(74, 16 / 9, 0.035, 350)
    camera.position.set(0, shaft ? 7 : 0, shaft ? -26 : -51)
    const mapped = new PerspectiveCamera()
    const target = new Vector3(1, 0, -9)
    let point
    const initial = camera.position.clone()
    for (const x of [0, 0.4, 1]) {
      camera.position.x = x
      camera.rotation.y = -x * 0.2
      camera.updateMatrixWorld()
      windowView(mapped, camera, model, shaft, 0)
      point ??= target.clone().applyMatrix4(mapped.matrixWorld)
      const visible = point.clone().project(mapped)
      const expected = target.clone().add(initial).project(camera)
      assert.ok(Math.abs(visible.x - expected.x) < 1e-6 && Math.abs(visible.y - expected.y) < 1e-6)
    }
  }
})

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
        const docks = attributes._DOCK != null && decode(attributes._DOCK)
        const p = decode(attributes.POSITION),
          ix = decode(indices)
        for (let i = 0; i < ix.length; i += 3) {
          a.fromArray(p, ix[i] * 3)
          if (a.y >= -0.001 || -a.z > end) continue
          b.fromArray(p, ix[i + 1] * 3)
          c.fromArray(p, ix[i + 2] * 3)
          // A real keel has upward-facing mould seams and chamfers. Permit
          // only tagged parts inside the exported runner or its narrow line.
          const tag = docks && -docks[ix[i]]
          if (tag) {
            const deck = doc.nodes.find((o) => o.extras?.dock === tag % 100 && o.extras.waterplane)
            const [x, s, w, l, draft, beam] = deck.extras.waterplane
            if (tag > 100) {
              assert.ok(a.y >= -0.91 && Math.abs(a.z + s) < l / 2 && b.distanceTo(c) < 1.6)
            } else {
              assert.ok(
                a.y >= -draft - 0.012 &&
                  Math.abs(a.z + s) < l / 2 + 0.04 &&
                  Math.abs(Math.abs(a.x - x) - (w - beam) / 2) < beam / 2 + 0.11,
                a.toArray().join(','),
              )
            }
            continue
          }
          const normal = b.sub(a).cross(c.sub(a))
          // The narrow stainless rungs now continue through the waterline.
          if (n === 1 && Math.abs(a.x - 7.2) < 0.06 && normal.length() < 0.08) continue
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
const pole = Math.max(...bounds.map((b) => b.max[2]))
test('room-wide globe, animated margins and kilometre-scale shelf', () => {
  assert.ok(asset.length < 6_000_000)
  for (const name of ['Eye', 'Lid', 'Strata', 'Vault']) {
    const mesh = animal.meshes.find((m) => m.name === name)
    const attrs = mesh.primitives[0].attributes
    const geo = animal.accessors[attrs.POSITION]
    if (name === 'Eye') {
      assert.equal((geo.max[0] - geo.min[0]) * metresPerUnit, 24)
      assert.equal(geo.max[2], pole)
      assert.ok(!animal.materials.find((m) => m.name === name).emissiveFactor?.some((v) => v > 0))
    }
    if (name === 'Lid') assert.equal(animal.accessors[attrs._RIM].count, geo.count)
    if (name === 'Strata') assert.ok(geo.max[0] - geo.min[0] > 3500)
    if (name === 'Vault') assert.ok(geo.min[2] < -1400)
  }
})
test('streamed shelf adds relief while globe and lid keep fixed tessellation', () => {
  const data = readFileSync('public/assets/leviathan-near.glb')
  const near = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)))
  assert.ok(data.length < 10_000_000)
  assert.ok(near.extensionsRequired.includes('EXT_meshopt_compression'))
  for (const mesh of animal.meshes) {
    const p = near.meshes.find((m) => m.name === mesh.name).primitives[0]
    const { POSITION, NORMAL } = p.attributes
    assert.equal(near.accessors[POSITION].count, near.accessors[NORMAL].count)
    const coarse = animal.accessors[mesh.primitives[0].indices].count
    const fine = near.accessors[p.indices].count
    if (['Eye', 'Lid'].includes(mesh.name)) assert.equal(fine, coarse)
    else assert.ok(fine > 5 * coarse)
  }
})
test('lid closes for seconds while an eye dart takes over a second', () => {
  assert.equal(lidAt(8), 0)
  assert.ok(lidAt(9.4) > 0.5 && lidAt(9.4) < 0.7)
  assert.equal(lidAt(10.75), 1)
  assert.ok(lidAt(12.5) > 0.4)
  assert.equal(lidAt(14.7), 0)
  assert.ok(dart(5.75 * 2.55) - dart(5.1 * 2.55) < -0.22)
  assert.ok(Math.abs(dart(8.4 * 2.55)) < 0.004)
})
test('the animal turns over nine minutes and drifts slowly between stares', () => {
  const model = new Object3D()
  const pose = (time) => swim(model, 1, { time, death: 0, stare: 0 })
  pose(0)
  const initial = model.rotation.z
  const rest = model.position.clone()
  pose(1)
  assert.ok(model.position.distanceTo(rest) < 6.5)
  pose(100)
  assert.ok(model.position.distanceTo(rest) > 15)
  assert.ok(model.position.x < rest.x - 7)
  // The iris must still cross the route, inside the side walls.
  for (let t = 0; t < turnPeriod; t++) {
    pose(t)
    assert.ok(Math.abs(model.position.x + 36) <= 4.4 + 1e-6)
  }
  assert.equal(turnPeriod, 540)
  pose(turnPeriod)
  assert.ok(Math.abs(model.rotation.z - initial - 2 * Math.PI) < 1e-6)
})

test('the eye tracks an overhead player only within its turning range', () => {
  const model = new Object3D()
  model.scale.setScalar(metresPerUnit)
  model.rotation.x = -Math.PI / 2
  model.updateMatrixWorld()
  assert.equal(follow(model, new Vector3(0, 400, 170)), true)
  assert.equal(follow(model, new Vector3(0, -400, 170)), false)
})

test('approach is reversible and the unconstrained corneal pole breaches at full stare', async () => {
  const model = new Object3D()
  model.scale.setScalar(metresPerUnit)
  function poseAt(t) {
    swim(model, 1, { time: 3, death: 0, stare: t })
    return model.position.clone()
  }
  const rest = poseAt(0)
  assert.deepEqual(rest, poseAt(0.45))
  const midway = poseAt(4.2)
  assert.ok(rest.y < midway.y && midway.y < poseAt(5.1).y)
  const top = poseAt(6)
  // Find the leading vertex in the actual GLB and check contact after turning.
  const a = bounds.find((b) => b.max[2] === pole)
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
  assert.ok(model.localToWorld(lip).distanceTo(new Vector3(rest.x, 1.35, rest.z)) < 0.01)
  assert.ok(top.distanceTo(poseAt(5.9)) < 1)
  assert.ok(rest.distanceTo(poseAt(0.55)) < 1)
  assert.ok(Math.abs(top.y + pole * metresPerUnit - 1.35) < 0.15)
  assert.deepEqual(poseAt(4.2), midway)
  assert.deepEqual(poseAt(0.4), rest)
  assert.equal(model.scale.x, metresPerUnit)
})
