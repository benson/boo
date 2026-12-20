import { wetDeck } from '../src/prints.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Film, climate, interval } from '../src/condensation.js'
import { readFileSync } from 'node:fs'

test('dew depends on vapour pressure, with reproducible nucleation on cold panes', () => {
  const warm = new Film(1, 1, 301, climate(27, 0.72, 27))
  const cold = () => new Film(1, 1, 301, climate(27, 0.82, 17))
  const a = cold(),
    b = cold()
  const start = a.drops.length
  for (let i = 0; i < 120; i++) {
    warm.step()
    a.step()
    b.step()
  }
  assert.equal(warm.drops.length, 0)
  assert.ok(a.drops.length > start)
  assert.ok(a.drained > 0 && a.merges > 0)
  assert.deepEqual(a.trace, b.trace)
  assert.deepEqual(a.state, b.state)
})
test('gravity overcomes pinning, beads merge conserving volume and leave a wet track', () => {
  const f = new Film(0.3, 0.3, 91, 0)
  f.drops = [
    { x: 5.5, y: 10, v: 16, speed: 0, drift: 0 },
    { x: 5.52, y: 9.6, v: 1, speed: 0, drift: 0 },
  ]
  for (let i = 0; i < 3 / interval; i++) f.step()
  assert.equal(f.merges, 1)
  assert.equal(f.drained, 17)
  assert.equal(f.drops.length, 0)
  assert.ok(f.trace.some((x, i) => i % 4 === 0 && x))
  for (let i = 0; i < 80 / interval; i++) f.step()
  assert.ok(f.trace.every((x) => !x))
})
test('a breath changes only a local part of the film and dissipates', () => {
  const f = new Film(1, 1, 8, 0)
  f.step({ x: 0.5, y: 0.5, strength: 1 })
  assert.equal(f.trace[3], 0)
  assert.ok(f.trace.some((x, i) => i % 4 === 3 && x))
  for (let i = 0; i < 5 / interval; i++) f.step()
  assert.ok(f.trace.every((x) => !x))
})
test('two long galleries and the pump office have metric panes and baked light sources', () => {
  for (const n of [2, 6, 11]) {
    const b = readFileSync('public/assets/room' + n + '.glb')
    const { nodes } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)))
    const { extras, translation } = nodes.find((o) => o.name === 'wired')
    const lamps = nodes.find((o) => o.name === 'room').extras.emitters
    assert.ok(extras.span > (n === 6 ? 4 : 17) && extras.rise > 2)
    let found = 0
    for (let i = 0; i < lamps.length; i += 13) {
      const dx = (lamps[i] - translation[0]) * extras.side
      if (
        dx > 0 &&
        dx < 2.4 &&
        Math.abs(lamps[i + 2] - translation[2]) < extras.span / 2 &&
        lamps[i + 12] > 0
      )
        found++
    }
    assert.ok(found >= 2, 'room ' + n)
  }
})

test('the service trails approach the break in the floor and stop before it', () => {
  for (const n of [2, 11]) {
    const b = readFileSync('public/assets/room' + n + '.glb')
    const { nodes } = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)))
    const { extras, translation } = nodes.find((o) => o.name === 'wired')
    const [x, , z] = translation
    const { marks } = wetDeck(n, {
      getObjectByName: () => ({ position: { x, z }, userData: extras }),
    })
    const edge = -z + extras.span * 0.5 - 3.1
    assert.ok(marks.length > 10)
    for (const [i, m] of marks.entries()) {
      assert.equal(m.y, extras.floor)
      assert.ok((m.x - x) * extras.side > 0.4 && m.s < edge)
      if (i) assert.ok(m.time > marks[i - 1].time && m.side !== marks[i - 1].side)
    }
    assert.ok(edge - marks.at(-1).s < 0.3)
  }
})
test('slide glazing drains downhill and away from the crown', () => {
  const f = new Film(1, 7.4, 1, 0, true)
  const middle = f.h / 2
  f.drops = [-1, 1].map((d) => ({ x: 4, y: middle + 60 * d, v: 30, speed: 0, drift: 0 }))
  for (let i = 0; i < 12; i++) f.step()
  assert.ok(f.drops[0].y < middle - 60 && f.drops[1].y > middle + 60)
  assert.ok(f.drops.every((d) => d.x > 4))
})
