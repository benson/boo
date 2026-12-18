import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D } from 'three'
import { spawn, stare, advancePatrol } from '../src/game.js'
import { swim, dart } from '../src/ocean.js'
import { Basin, fluidStep } from '../src/waves.js'
import { geometry, L, draft, pad } from '../src/swell.js'

test('terminal rise carries through the last metre at 0.2–0.4 m/s even during pursuit', () => {
  for (const n of [1, 2, 5, 8, 11, 12])
    for (const pursuit of [false, true]) {
      const p = spawn(n),
        body = new Object3D()
      Object.assign(p, { swimming: pursuit, panicRate: 6 / 15.5, s: 5, crossing: 13.2 })
      let y,
        near = 0
      for (let i = 0; i < 1300 && !p.death; i++) {
        p.time += 1 / 60
        advancePatrol(p, n, 1 / 60)
        stare(p, 1.06, 1 / 60, n)
        swim(body, n, p)
        const next = body.position.y + 12
        if (y >= -1) {
          const speed = (next - y) * 60
          assert.ok(speed >= 0.2 && speed <= 0.4, JSON.stringify({ speed, n, pursuit, y }))
          near++
        }
        y = next
      }
      assert.ok(near > 240 && p.death && y > 0.91)
    }
})

test('no abrupt change of gaze over a complete dart cycle', () => {
  let fastest = 0
  for (let i = 0; i < 2700; i++)
    fastest = Math.max(fastest, Math.abs(dart((i + 1) / 60) - dart(i / 60)) * 60)
  assert.ok(fastest < 0.32 && fastest > 0.16)
})

test('long mode clears the shell below draft and has separate deck crests', () => {
  const sea = new Basin(2, 107)
  sea.edges = [{ x: 4, s: 33, w: 2, l: 2, top: 0.5, type: 'tile' }]
  sea.access = { masonry: [{ x: -4, s: 22, w: 1, l: 1 }] }
  for (const pitch of [0.24, 0.28, 0.34]) {
    const { data, width, height, nx, ns } = geometry(sea, pitch)
    const at = (x, s) => {
      const i = Math.floor(((x - sea.d.left + pad) * nx) / width)
      const j = Math.floor(((s + pad) * ns) / height)
      return Array.from(data.slice(2 * (i + j * nx), 2 * (i + j * nx) + 2)).map(
        (v) => +v.toFixed(2),
      )
    }
    assert.deepEqual(at(-4, 22), [-draft, 8])
    assert.deepEqual(at(4, 33), [0.14, 0.5])
    assert.deepEqual(at(12, 33), [8, 8])
    assert.ok(Math.sqrt((9.81 * L) / 0.68) * fluidStep * Math.hypot(nx / width, ns / height) < 1)
  }
})
