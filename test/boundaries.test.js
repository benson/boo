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
    for (const f of rope.floats) {
      f.x += 0.025
      f.vx = 1.5
    }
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
    sea.displace(p)
    p.s += 0.02
    sea.step()
  }
  const v = sea.frames.at(-1).volumes
  assert.ok(v[1] > v[5] && v[3] === v[7])
  assert.ok(Math.abs((Math.PI * v[3]) / v[2] - 0.075) < 0.001)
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

for (const [tier, quality] of Object.entries(tiers))
  test(
    tier +
      ' – travelling twin hull sweeps equal bow and stern volumes and heave displaces its draft',
    () => {
      const pad = platform({ type: 'pad', w: 1.56, l: 1.07, top: 0.44 }, 0, 8, 6)
      const sea = basinFor({}, 6, 20, [pad])
      const g = grid(sea.d, quality.grid),
        r = section(sea, g)
      const inspect = () => {
        r.update()
        let up = 0,
          down = 0,
          count = 0,
          peak = 0
        for (let k = 0; k < r.data.length; k += 4)
          if (r.data[k + 1] === 255) {
            const v = ((r.data[k + 2] << 8) + r.data[k + 3] - 32768) / 8192
            peak = Math.max(peak, Math.abs(v))
            if (v > 0) {
              up += v
              count++
            } else down -= v
          }
        return { up, down, peak, count, volume: ((up - down) * g.dx * g.ds) / 60 }
      }
      assert.equal(inspect().peak, 0)
      pad.s += 2.2 / 60
      const moving = inspect()
      assert.ok(moving.up > 1 && moving.down > 1 && moving.count > 80 && moving.peak < 0.32)
      assert.ok(Math.abs(moving.volume) < 1e-5)
      assert.ok(Math.abs(pad.motion.vs - 2.2) < 1e-8)
      pad.y -= 0.008
      assert.ok(Math.abs(inspect().volume - 2 * 0.406 * 1.086 * 0.008) < 1e-5)
      pad.roll = 0.012
      const rocking = inspect()
      assert.ok(rocking.up > 0 && rocking.down > 0 && Math.abs(rocking.volume) < 1e-5)
      assert.equal(inspect().peak, 0)
    },
  )

test('airborne boards stay dry and a grille releases water only during partial immersion', () => {
  const b = platform({ type: 'board', w: 0.68, l: 3.3, top: 1.4 }, 0, 8, 12)
  const grate = platform({ type: 'grille', w: 1.72, l: 1.98, top: 0.53 }, 0, 13, 5)
  const sea = basinFor({}, 5, 20, [b, grate])
  const r = section(sea, grid(sea.d, 192))
  r.update()
  b.roll = 0.095
  b.tilt = 0.061
  r.update()
  assert.ok(!r.data.some(Boolean))
  grate.y = 0.12
  r.update()
  assert.ok(r.data.some(Boolean))
  grate.y = -0.15
  r.update()
  grate.y = -0.18
  r.update()
  for (let k = 0; k < r.data.length; k += 4)
    if (r.data[k + 1] === 255) assert.equal(256 * r.data[k + 2] + r.data[k + 3], 32768)
})
