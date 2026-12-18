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

test('sustained misses turn down shadow sampling, live passes and resolution in stages', () => {
  const budget = new FrameBudget()
  for (let i = 0; i < 96; i++) budget.sample(24)
  assert.equal(budget.tier, 'balanced')
  for (let i = 0; i < 96; i++) budget.sample(25)
  assert.equal(budget.tier, 'low')
  for (let i = 0; i < 180; i++) budget.sample(10)
  assert.equal(budget.tier, 'low')
  const { high, balanced, low } = tiers
  for (const key of ['scale', 'reflection', 'samples', 'shadows', 'ocean']) {
    assert.ok(low[key] < balanced[key] && balanced[key] < high[key])
  }
  assert.ok(low.reflection > 0, 'even Low should mirror the room')
  const slow = new FrameBudget()
  for (let i = 0; i < 96; i++) slow.sample(42)
  assert.equal(slow.tier, 'low')
})
