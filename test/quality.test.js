import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameBudget, tiers } from '../src/quality.js'

test('auto ignores shader warmup, suspended tabs and sporadic stalls', () => {
  const budget = new FrameBudget()
  for (let i = 0; i < 24; i++) budget.sample(60)
  for (let i = 0; i < 200; i++) {
    budget.sample(800)
    budget.sample(i % 6 === 0 ? 50 : 16.7)
  }
  assert.equal(budget.tier, 'high')
})

test('sustained misses only change reconstruction, never simulation fidelity', () => {
  for (const ms of [18, 24, 45]) {
    const budget = new FrameBudget()
    for (let i = 0; i < 95; i++) budget.sample(ms)
    assert.equal(budget.tier, 'high')
    assert.equal(budget.sample(ms), true)
    for (let i = 0; i < 180; i++) budget.sample(54)
    assert.equal(budget.tier, 'balanced')
  }
  const { high, balanced } = tiers
  assert.deepEqual(balanced, { ...high, scale: 0.75, samples: 0, reflection: 0.5, upscale: true })
})
