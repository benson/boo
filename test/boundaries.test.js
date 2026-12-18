import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Basin, grid } from '../src/waves.js'
import { section } from '../src/boundaries.js'
import { access } from '../src/swimming.js'
import { tiers } from '../src/quality.js'
import { platform } from '../src/game.js'
import { basinFor } from '../src/buoyancy.js'

for (const [tier, quality] of Object.entries(tiers))
  test(tier + ' – impermeable pillar and ladder, moving waterplanes and open ring centre', () => {
    const b = (type, x, s, w, l) => platform({ type, w, l, top: 0.33 }, x, s, 3)
    const rope = b('rope', -1, 6, 0.15, 8)
    const ring = b('ring', 1, 8, 1.98, 1.98)
    const raft = b('raft', 2, 13, 1.8, 2)
    const sea = basinFor({}, 3, 51, [rope, ring, raft])
    sea.access = access([raft], 3, [-7, 6, 0.92, 1.51])
    const size = grid(sea.d, quality.grid)
    const raster = section(sea, size)
    function at(x, s, channel = 0) {
      const i = Math.floor((x - sea.d.left) / size.dx),
        j = Math.floor(s / size.ds)
      return raster.data[4 * (j * size.nx + i) + channel]
    }
    raster.update()
    assert.equal(at(-7, 6), 255)
    assert.equal(at(-6.46, 6), 0)
    assert.equal(at(0.91, 13.32), 255)
    assert.equal(at(1, 8), 0)
    assert.ok(at(1.64, 8) > 0)
    assert.ok(at(-1, 6) > 0 && at(-1, 6) < 255)
    assert.equal(at(-1, 6, 1), 128)
    rope.x += 0.025
    raft.y -= 0.012
    raster.update()
    assert.ok(at(-0.975, 6, 1) > 128)
    assert.ok(at(2, 13, 3) > 128)
  })

test('streamed steps leave the last GPU readback intact, queue swept volumes and never spawn timed splashes', () => {
  const sea = new Basin(1, 32)
  sea.stream = true
  sea.h[50] = 0.33
  const p = { swimming: true, x: 3, s: 7, y: -1.4 }
  for (let i = 0; i < 240; i++) {
    sea.displace({ x: i * 0.005, s: 4, depth: 52 - i * 0.05 }, p)
    p.s += 0.02
    sea.step()
  }
  const v = sea.frames.at(-1).volumes
  assert.ok(v[0] > v[4] && v[3] > v[7] && v[9] > v[13])
  assert.ok(Math.abs((Math.PI * v[11]) / v[10] - 0.075) < 0.001)
  assert.equal(sea.h[50], Math.fround(0.33))
  assert.equal(sea.bursts.length, 0)
  assert.equal(sea.drops.length, 0)
})

test('isolated pulse loses mechanical energy after forcing stops', () => {
  const sea = new Basin(1, 32)
  const energy = () => sea.h.reduce((sum, h, i) => sum + 9.81 * h * h + sea.v[i] ** 2, 0)
  sea.impulse(-6, 12, 0.42, 4)
  for (let i = 0; i < 24; i++) sea.step()
  const active = energy()
  for (let i = 0; i < 360; i++) sea.step()
  assert.ok(active > 0 && energy() < active * 0.01)
})
