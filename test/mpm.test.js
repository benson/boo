import { locate } from '../src/mpm.js'
import { section } from '../src/boundaries.js'
import { Basin } from '../src/waves.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { budgets, area, patch, side, deposit, rasterSolid } from '../src/coupling.js'
import { speed, domain, grid } from '../src/waves.js'
import { tiers } from '../src/quality.js'

for (const [i, quality] of ['low', 'balanced', 'high'].entries()) {
  const config = budgets[i]
  test(
    quality + ' • signed MLS transfers integrate to the particle volume and impulse at a corner',
    () => {
      const hall = domain(11, 54)
      const geometry = { ...grid(hall, tiers[quality].grid), left: hall.left }
      const { nx, ns, dx, ds, left } = geometry
      const depth = speed ** 2 / 9.81
      const mask = (geometry.mask = new Uint8Array(nx * ns * 4))
      for (let s = 0; s < ns; s++) for (let x = 0; x < 5; x++) mask[(s * nx + x) * 4] = 255
      const origins = [{ x: left, s: 0 }]
      const out = new Float32Array(patch ** 2 * 4)
      const packet = new Int32Array(area * 4)
      assert.ok(config.dx / 2 >= 0.03 && config.dx / 2 <= 0.06)
      const impulse = [13, 119000, -9000, 5440]
      const volume = (config.dx / 2) ** 3
      const sum = [0, 0, 0, 0]
      for (const sign of [-1, 1]) {
        packet.fill(0)
        packet.set(
          impulse.map((q) => q * sign),
          sign < 0 ? 0 : 4 * (area - 1),
        )
        const { balance } = deposit(out, packet, origins, config, geometry, depth)
        assert.equal(balance, sign * 13)
        const integrals = [0, 0, 0, 0]
        for (let k = 0; k < out.length; k += 4) {
          const x = ((k / 4) % patch) + origins[0].cell[0]
          if (x < 5) assert.ok(!out[k] && !out[k + 1] && !out[k + 2] && !out[k + 3])
          for (let q = 0; q < 4; q++) integrals[q] += out[k + q]
        }
        for (let q = 0; q < 4; q++) {
          const actual = integrals[q] * dx * ds * (q === 1 || q === 2 ? depth : 1)
          const expected = (sign * volume * impulse[[0, 1, 3, 2][q]]) / (q === 0 ? 1 : 4096)
          assert.ok(Math.abs(actual - expected) < volume * 1e-5)
          sum[q] += actual
        }
      }
      assert.ok(sum.every((v) => Math.abs(v) < volume * 1e-5))
      // Two equal masses travelling in opposite directions may produce
      // only impulse. That packet still has to reach the face solver.
      packet.fill(0)
      packet[1] = 4096
      assert.equal(deposit(out, packet, origins, config, geometry, depth).changed, true)
    },
  )
}
test('oriented moving section includes the underside and the correct solid velocity', () => {
  const a = new Float32Array(16 * area).fill(100)
  rasterSolid(a, 0, { x: 0, s: 0, y: -1 }, 0.1, 2, 2, 1, 2, -0.25, 0.5, 1, 2, 3, Math.PI / 2)
  const at = (i, j) => a.subarray((i + side * j) * 16 + 8, (i + side * j) * 16 + 16)
  assert.equal(at(20, 20)[0], -0.5)
  const sideHit = at(20, 26)
  assert.ok(Math.abs(sideHit[0] - 0.1) < 1e-6)
  assert.deepEqual([...sideHit.slice(1, 4)], [0.75, 1.5, 2])
  assert.deepEqual([...sideHit.slice(5)], [1, 1, 3])
})

test('Drain Shaft • a returning parcel past the curved lip reaches a wet cell', () => {
  const sea = new Basin(8, 32)
  const g = grid(sea.d, 448)
  const geom = { ...g, left: sea.d.left, mask: section(sea, g).base }
  const packet = new Int32Array(area * 4)
  // A ballistic exit more than 32 fine cells outside a diagonal
  // panel. The centre of the patch is over the lip.
  const o = { x: 10.6, s: 26.6 }
  packet[4 * (area - 1)] = 1
  const out = new Float32Array(patch * patch * 4)
  const { balance } = deposit(out, packet, [o], budgets[2], geom, speed ** 2 / 9.81)
  assert.equal(balance, 1)
  let volume = 0
  for (let k = 0; k < patch * patch; k++) {
    if (!out[4 * k]) continue
    const x = o.cell[0] + (k % patch),
      y = o.cell[1] + Math.floor(k / patch)
    assert.equal(geom.mask[4 * (x + y * g.nx)], 0)
    volume += out[4 * k] * g.dx * g.ds
  }
  assert.ok(Math.abs(volume - 0.04 ** 3) < 1e-10)
})

test('distant swell cannot fill the plunge reserve while prior patches drain', () => {
  for (const config of budgets.slice(1)) {
    const sea = {
      d: { left: -10, right: 10, length: 30 },
      nx: 1,
      ns: 1,
      dx: 1,
      ds: 1,
      frames: [],
      bursts: [{ x: 0, s: 10, strength: 5 }],
      sample: () => 0,
    }
    const draining = Array.from({ length: config.zones - 1 }, (_, i) => ({
      cx: i * 4 - 4,
      cs: 17,
      count: 10,
    }))
    for (const idle of [[], [{ cx: 0, cs: 10, count: 0 }]]) {
      const m = { config, origins: [...draining, ...idle] }
      const p = { x: 0, s: 2 }
      locate(m, sea, p)
      assert.ok(!m.origins.some((o) => o.feed))
      locate(m, sea, { ...p, swimming: true })
      assert.ok(m.origins.some((o) => o.feed && o.cx === p.x && o.cs === p.s))
      assert.ok(draining.every((o) => m.origins.includes(o) && o.count === 10))
    }
  }
})
