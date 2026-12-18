import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { platform } from '../src/game.js'
import { access } from '../src/swimming.js'
import { Basin, speed } from '../src/waves.js'
import { services, installServices } from '../src/services.js'
import { forcing } from '../src/air.js'

function tank(n) {
  const glb = readFileSync('public/assets/room' + n + '.glb')
  const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  const { length, foundations, emitters } = nodes.find((x) => x.name === 'room').extras
  const blocks = nodes
    .filter((x) => x.extras?.type)
    .map((x) => platform(x.extras, x.translation[0], -x.translation[2], n))
  const sea = new Basin(n, length)
  const ceiling = [0, 3.88, 4.56, 6.24, 16.6, 4.85, 9.4, 5.26, 17, 6.45, 8.2, 4.85, 17.6][n]
  installServices(
    sea,
    services(n, length, ceiling, access(blocks, n, foundations), blocks, emitters),
  )
  return sea
}
const depth = speed ** 2 / 9.81
test('all twelve tanks have air stress, open drip sites and balanced circulation', () => {
  const kinds = new Set()
  for (let n = 1; n <= 12; n++) {
    const sea = tank(n)
    const { vents, ports, leaks, interval } = sea.services
    assert.ok(vents.length && ports.length && leaks.length && interval > 0, 'room ' + n)
    leaks.forEach((l) => kinds.add(l.kind))
    const { map, nx, ns } = forcing(sea, depth)
    let flux = 0,
      pump = 0,
      pressure = 0
    for (let i = 0; i < map.length; i += 4) {
      flux += map[i + 2]
      pump += Math.max(0, map[i + 2])
      pressure = Math.max(pressure, map[i + 3])
    }
    assert.ok(pressure > 0.05 && pressure < 50, 'vent pressure ' + n + ' ' + pressure)
    assert.ok(Math.abs(flux) < 1e-5, 'net flow ' + n)
    const area = ((sea.d.right - sea.d.left) * sea.d.length) / (nx * ns)
    assert.ok(Math.abs(pump * area - (0.005 * ports.length) / 2) < 1e-5, 'return volume ' + n)
  }
  assert.deepEqual([...kinds].sort(), ['ceiling', 'fixture', 'pipe'])
  assert.equal(services(13), null)
})
test('a falling bead transfers its impulse once at contact with the moving level', () => {
  function first(y) {
    const sea = tank(1)
    sea.h.fill(y)
    sea.stream = true
    for (let i = 0; i < 180; i++) {
      sea.step()
      const { impacts, inputs } = sea.frames.at(-1)
      if (!impacts.length) {
        assert.equal(inputs.length, 0)
        continue
      }
      assert.equal(impacts.length, 1)
      const [drop] = impacts
      assert.ok(drop.vy < -6 && drop.vy > -9 && drop.y <= y && drop.y - drop.vy / 60 > y)
      assert.ok(inputs.length === 4 && inputs[3] < 0)
      sea.step()
      assert.equal(sea.frames.at(-1).impacts.length, 0)
      return sea.lastDrip
    }
    assert.fail('missing impact')
  }
  const flat = first(0)
  assert.deepEqual(first(0), flat)
  assert.ok(first(0.36).time < flat.time)
})
test('switching off the plant removes every applied air and pump force', () => {
  const sea = tank(1)
  sea.services.vents = []
  sea.services.ports = []
  assert.ok(forcing(sea, depth).map.every((v) => v === 0))
})

test('a single diffuser drives downwind shear and a spatially decaying pressure field', () => {
  const sea = tank(2)
  sea.services.ports = []
  sea.services.vents = [{ x: -4, s: 11, y: 4, u: 1, v: 0 }]
  const { map, nx, ns } = forcing(sea, depth)
  function local(x, s, channel) {
    const i = Math.floor(((x - sea.d.left) * nx) / (sea.d.right - sea.d.left))
    const j = Math.floor((s * ns) / sea.d.length)
    return map[4 * (j * nx + i) + channel]
  }
  assert.ok(local(0, 11, 0) > 0)
  assert.equal(local(0, 11, 1), 0)
  assert.ok(local(0, 11, 3) > 5 * local(0, 16, 3))
  assert.ok(local(0, 11, 3) > local(6, 11, 3))
  assert.ok(local(0, 11, 3) > local(-6, 11, 3))
})
