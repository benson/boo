import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { spawn, atExit, tick, platform } from '../../src/game.js'

export function route(n) {
  const glb = readFileSync('public/assets/room' + n + '.glb')
  assert.ok(glb.length < 25000000)
  const { nodes } = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
  const blocks = nodes
    .filter((o) => o.extras?.type)
    .map((o) => platform(o.extras, o.translation[0], -o.translation[2], n))
  const length = nodes.find((o) => o.name === 'room').extras.length
  const p = spawn(n)
  function step(run = false, slow = false) {
    const keys = new Set()
    if (run) keys.add('KeyW')
    if (slow) keys.add('ShiftLeft')
    tick(p, blocks, n, length, keys, 1 / 120)
    assert.ok(!p.death && p.time < 90, JSON.stringify(p))
  }
  function walk(x, s, slow = false) {
    while (Math.hypot(x - p.x, s - p.s) > 0.04) {
      p.yaw = -Math.atan2(x - p.x, s - p.s)
      step(true, slow)
    }
  }
  function jump(x, s, type) {
    assert.ok(p.grounded)
    p.buffer = 0.1
    walk(x, s)
    while (!p.grounded) step()
    assert.equal(p.grounded.type, type)
  }
  step()
  return { length, step, walk, jump, p, blocks, finish: () => assert.ok(atExit(p, n, length)) }
}
