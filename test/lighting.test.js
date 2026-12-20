import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Vector3 } from 'three'
import { decode } from '../src/lighting.js'

test('each shipped room includes usable, one-sided Cycles rectangles', () => {
  for (let n = 1; n <= 13; n++) {
    const bytes = readFileSync(`public/assets/room${n}.glb`)
    const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)))
    const { emitters } = doc.nodes.find((o) => o.name === 'room').extras
    assert.ok(
      emitters.length >= 13 && emitters.length % 13 === 0 && emitters.every(Number.isFinite),
      `room ${n}`,
    )
    const lamps = decode(emitters)
    const previous = [40, 82, 43, 100, 19, 19, 18, 31, 49, 31, 44, 20, 4][n - 1]
    // Keep the original ceiling/route budget. Account separately for local
    // fittings added with the landmarks, including the replaced window bay.
    const added = [0, 3, 1, 1, 2, 3, 1, 0, 12, 2, 4, 2, 0][n - 1]
    const general = lamps.length - added
    assert.ok(
      general >= previous * 0.65 && general <= previous * 0.75,
      `room ${n} has ${lamps.length} lights`,
    )
    for (const l of lamps) {
      assert.ok(l.power > 0 && l.width > 0 && l.height > 0 && l.color.g > 0)
      assert.ok(Math.abs(l.quaternion.length() - 1) < 0.001)
      const forward = new Vector3(0, 0, -1).applyQuaternion(l.quaternion)
      assert.ok(forward.distanceTo(l.normal) < 0.001)
    }
    // The spiral in Drain returns to the entry wall one level below.
    const end = n === 8 ? -1 : 1
    assert.ok(
      lamps.some((l) => l.normal.z * end > 0.95 && l.position.z * end < 0),
      `lit exit in room ${n}`,
    )
  }
})
test('the paired Turnstiles tubes face down across the swimming route', () => {
  const f = readFileSync('public/assets/room1.glb')
  const doc = JSON.parse(f.subarray(20, 20 + f.readUInt32LE(12)))
  const lights = decode(doc.nodes.find((o) => o.name === 'room').extras.emitters)
  for (const x of [-2.48, 2.48]) {
    const l = lights.find((l) => l.position.distanceTo(new Vector3(x, 3.59, -8)) < 0.001)
    assert.ok(Math.abs(l.power - 307 * 0.76) < 0.001)
    assert.ok(l.normal.y < -0.999)
    assert.ok(Math.abs(l.height - 3.2) < 0.001)
  }
})
