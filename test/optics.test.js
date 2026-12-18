import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seawater, transport } from '../src/optics.js'

test('Jerlov III beam attenuation and lit-object contrast over two legs', () => {
  const { absorption: a, scattering: b } = seawater
  const beam = (d) => a.map((v, i) => Math.exp(-d * (v + b[i])))
  assert.deepEqual(beam(0), [1, 1, 1])
  for (const depth of [1, 4, 6, 8, 12]) {
    const one = beam(depth),
      contrast = beam(depth * 2)
    assert.ok(one[0] < one[2] && one[2] < one[1])
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(one[i] ** 2 - contrast[i]) < 1e-9)
    const diffuse = one.map((v, i) => v * Math.exp(-depth * seawater.diffuse[i]))
    if (depth === 4) assert.ok(diffuse[1] > 0.14 && diffuse[1] < 0.15)
    if (depth === 6) assert.ok(diffuse[1] > 0.05 && diffuse[1] < 0.06)
    if (depth >= 8) assert.ok(Math.max(...diffuse) < 0.022)
    if (depth <= 4) assert.ok(contrast[1] > 0.05)
    if (depth === 6) assert.ok(contrast[1] > 0.01 && contrast[1] < 0.02)
    if (depth >= 8) assert.ok(Math.max(...contrast) < 0.003)
  }
  assert.match(transport, /absorption\+scattering/)
})

test('the water phase function conserves scattered power and points forward', () => {
  const { g } = seawater
  let total = 0,
    mean = 0
  const steps = 100000
  for (let j = 0; j < steps; j++) {
    const mu = (2 * j + 1) / steps - 1
    const sr = (4 * Math.PI) / steps
    const weight = (sr * (1 - g * g)) / (4 * Math.PI * (1 + g * g - 2 * g * mu) ** 1.5)
    total += weight
    mean += mu * weight
  }
  assert.ok(Math.abs(total - 1) < 1e-5)
  assert.ok(Math.abs(mean - g) < 1e-5 && mean > 0.9)
})
