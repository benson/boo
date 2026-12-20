import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MeshoptDecoder } from 'meshoptimizer'
import { soles, walk, abandoned, remaining, dryTime } from '../src/soles.js'
import { structure, drive, stepStructure, fixed } from '../src/structure.js'
import { draftAt } from '../src/air.js'

const deck = { x: 0, s: 0, w: 4, l: 100, top: 0.5, type: 'tile' }
function steps(speed, wet = true, type = 'tile') {
  const p = {
    x: 0,
    s: 0,
    y: 0.5,
    yaw: 0,
    time: 0,
    steps: 0,
    vx: 0,
    vs: speed,
    grounded: { ...deck, type },
  }
  const feet = soles()
  const marks = []
  const add = (m) => marks.push(m)
  if (wet) walk(feet, { ...p, grounded: null, swimming: true }, add, fixed)
  for (let i = 0; i < Math.ceil(36 / speed / fixed); i++) {
    p.time += fixed
    p.s = p.steps += speed * fixed
    walk(feet, p, add, fixed)
  }
  return marks
}

test('only wet footfalls mark the deck, alternating at walking or running cadence', () => {
  assert.equal(steps(4, false).length, 0)
  for (const speed of [1.6, 4]) {
    const marks = steps(speed)
    assert.ok(marks.length >= 20 && marks.length <= 30)
    assert.ok(marks[0].water > 0.98 && marks.at(-1).water < 0.1)
    for (let i = 1; i < marks.length; i++) {
      assert.equal(marks[i].side, -marks[i - 1].side)
      assert.ok(Math.abs(marks[i].s - marks[i - 1].s - 0.5 - 0.2 * speed) < 0.04)
      assert.ok(marks[i].water <= marks[i - 1].water)
    }
  }
})
test('independent reservoirs, soaked landing, no sliding prints and slower rubber evaporation', () => {
  const marks = [],
    feet = soles(),
    add = (m) => marks.push(m)
  const p = {
    x: 0,
    s: 1,
    y: 0.5,
    yaw: 0,
    time: 0,
    steps: 0,
    vx: 0,
    vs: 0,
    grounded: { ...deck, x0: 0, s0: 1, s: 1 },
    sea: { d: { length: 32 }, sample: (x) => (x < 0 ? 0.51 : 0) },
  }
  for (let i = 0; i < 120; i++) {
    p.x = p.grounded.x = i / 120
    walk(feet, p, add, fixed)
  }
  assert.equal(marks.length, 1)
  assert.equal(feet.right, 0)
  assert.equal(marks[0].x, -0.092)
  assert.equal(remaining(marks[0], dryTime.tile), 0)
  const rubber = steps(1.6, true, 'pad')[0]
  assert.ok(remaining(rubber, 90) > 0.1)
  assert.equal(remaining(rubber, 120), 0)
  assert.ok(steps(1.6, true, 'towel').length < steps(1.6).length)
})
test('two authored trails are present before arrival and dry without a timer spawning more', () => {
  for (let n = 1; n <= 13; n++) {
    const old = abandoned(n, () => 0.9)
    if (![1, 10].includes(n)) {
      assert.deepEqual(old, [])
      continue
    }
    const fresh = abandoned(n, () => 0)
    assert.ok(remaining(old[0], 0) < 0.6 && remaining(old[0], 0) > 0.35)
    assert.ok(remaining(fresh[0], 0) > 0.8)
    assert.ok(old.every((m) => remaining(m, 120) === 0))
  }
})

function asset(n) {
  const bytes = readFileSync('public/assets/room' + n + '.glb')
  const end = 20 + bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.subarray(20, end))
  const { length, pivots } = doc.nodes.find((o) => o.name === 'room').extras
  return { frame: structure(length, pivots), doc, bin: bytes.subarray(end + 8) }
}

test('each modelled suspension has vertices bound in the compressed room and fits the shader', async () => {
  await MeshoptDecoder.ready
  const kinds = new Set()
  for (let n = 1; n <= 13; n++) {
    const { frame, doc, bin } = asset(n)
    assert.ok(frame.joints.length > 0 && frame.joints.length < 12)
    const bound = new Set()
    for (const mesh of doc.meshes)
      for (const part of mesh.primitives) {
        const attribute = doc.accessors[part.attributes._SWAY]
        if (!attribute) continue
        const v = doc.bufferViews[attribute.bufferView].extensions.EXT_meshopt_compression
        const data = new Float32Array(v.count)
        MeshoptDecoder.decodeGltfBuffer(
          new Uint8Array(data.buffer),
          v.count,
          v.byteStride,
          bin.subarray(v.byteOffset, v.byteOffset + v.byteLength),
          v.mode,
        )
        for (const slot of data) if (slot) bound.add(slot)
      }
    frame.joints.forEach((j, i) => {
      assert.ok(bound.has(i + 1), 'room ' + n + ' joint ' + i)
      kinds.add(j.kind)
    })
    assert.equal(bound.size, frame.joints.length)
  }
  assert.equal(kinds.size, 7)
})
test('still water, stationary creature and no HVAC give exactly zero motion in every room', () => {
  for (let n = 1; n <= 13; n++) {
    const { frame } = asset(n)
    const water = { sample: () => 0, d: { left: -9, right: 9, length: 32 } }
    assert.deepEqual(draftAt(n, [], 0, 0, 1), [0, 0])
    for (let i = 0; i < 1200; i++) {
      drive(frame, water, { x: 4, s: 18, y: -3, depth: 3 }, fixed)
      stepStructure(frame)
    }
    for (const j of frame.joints)
      assert.equal(Math.hypot(j.primary.x, j.secondary.x, j.primary.v), 0)
  }
})
test('a distant pressure load travels through the frame, rings down, and a real surge also excites it', () => {
  const { frame } = asset(1)
  const pull = frame.joints.find((j) => j.kind === 6)
  let peak = 0
  for (let i = 0; i < 3600; i++) {
    const y = Math.min(0, -1 + i * fixed * 0.38)
    drive(frame, null, { x: 2, s: 21, y, depth: -y }, fixed)
    stepStructure(frame)
    peak = Math.max(peak, Math.abs(pull.primary.x))
  }
  assert.ok(peak > 0.0005)
  assert.ok(Math.abs(pull.primary.x) < peak * 0.04)
  for (let i = 0; i < 75; i++) {
    drive(
      frame,
      { sample: (x, s) => (s < 1 ? 0.37 : 0), d: { left: -9, right: 9, length: 32 } },
      null,
      fixed,
    )
    stepStructure(frame)
  }
  assert.ok(Math.abs(pull.primary.x) > 0.003)
})
