import test from 'node:test'
import assert from 'node:assert/strict'
import { lengths, resolution as n, reverse, significantHeight, spectrum } from '../src/sea-state.js'

test('each dry-room FFT line has an involutive radix-2 permutation', () => {
  assert.equal(n & (n - 1), 0)
  for (let k = 0; k < n; k++) {
    assert.equal(reverse(reverse(k)), k)
    assert.equal(reverse(-k), reverse((n - k) % n))
  }
})

test('a repeatable sea state with disjoint bands, real displacement and no mean lift', () => {
  const modes = spectrum()
  assert.deepEqual(spectrum(), modes)
  let variance = 0
  let cutoff = 0
  for (let b = 0; b < lengths.length; b++) {
    let energy = 0
    const offset = (x, z) => 4 * ((n * b + reverse(z)) * n + reverse(x))
    const next = (2 * Math.PI * n) / (3 * lengths[b])
    for (let x = -n / 2; x < n / 2; x++) {
      for (let z = -n / 2; z < n / 2; z++) {
        const i = offset(x, z)
        const opposite = offset(-x, -z)
        assert.equal(modes[i], modes[opposite + 2])
        assert.equal(modes[i + 1] + modes[opposite + 3], 0)
        const power = 2 * (modes[i] ** 2 + modes[i + 1] ** 2)
        if (!power) continue
        const k = (2 * Math.PI * Math.hypot(x, z)) / lengths[b]
        assert.ok(k > cutoff && k <= next)
        energy += power
      }
    }
    assert.ok(energy > 0)
    cutoff = next
    variance += energy
  }
  assert.ok(Math.abs(4 * Math.sqrt(variance) - significantHeight) < 1e-7)
})
