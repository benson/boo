import { Basin } from '../src/waves.js'
import { budgets } from '../src/coupling.js'
import { locate } from '../src/mpm.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D } from 'three'
import { spawn, advancePatrol, stare } from '../src/game.js'
import { swim } from '../src/ocean.js'
import { helm, swellAt } from '../src/trim.js'

test('helm leads a banked turn and levels out before the catch in each hall', () => {
  for (let room = 1; room <= 12; room++) {
    const p = spawn(room)
    Object.assign(p, { s: 15, crossing: 13 })
    let pitch = 0,
      bank = 0,
      turn = 0,
      min = 1,
      max = -1
    const rig = new Object3D()
    for (let i = 0; i < 120 * 20 && !p.death; i++) {
      p.time += 1 / 120
      advancePatrol(p, room, 1 / 120)
      stare(p, 1, 1 / 120, room)
      swim(rig, room, p)
      const a = p.keel
      pitch = Math.max(pitch, a.pitch)
      bank = Math.max(bank, Math.abs(a.roll))
      turn = Math.max(turn, Math.abs(a.yaw))
      min = Math.min(min, a.side)
      max = Math.max(max, a.side)
      assert.ok(Math.hypot(a.side, a.ahead) < 0.18 && Math.abs(a.vroll) < 0.02)
    }
    assert.ok(p.death && p.time >= 18 && p.time <= 20)
    assert.ok(pitch > 0.05 && p.keel.pitch < 0.01 && bank > 0.04 && turn > 0.1)
    assert.ok(p.keel.s > 0.6 && max - min > 0.012)
  }
})

test('repeated attention cannot walk the animal away from its patrol', () => {
  const p = { time: 0 }
  for (let i = 0; i < 180 * 60; i++) {
    p.time += 1 / 60
    p.tide = i < 120 * 60 && p.time % 28 < 18 ? 6 : 0
    helm(p, 1, 1 / 60)
    assert.ok(Math.hypot(p.keel.x, p.keel.s) < 3)
  }
  assert.ok(Math.hypot(p.keel.x, p.keel.s) < 0.05)
})

test('open sea response is phase coherent and the animal never parks during credits', () => {
  const p = spawn(13),
    body = new Object3D()
  let old,
    min = Infinity,
    max = -Infinity
  for (let i = 0; i <= 70 * 60; i++) {
    p.door = i / 60
    p.time = 20 + p.door
    swim(body, 13, p)
    const here = body.clone()
    p.yaw += 0.8
    swim(body, 13, p)
    assert.ok(here.position.equals(body.position) && here.quaternion.equals(body.quaternion))
    if (i % 60 || i < 20 * 60) continue
    if (old) {
      const distance = body.position.distanceTo(old.position)
      const angle = body.quaternion.angleTo(old.quaternion)
      assert.ok(distance + 10 * angle > 0.08 && distance < 1.9 && angle < 0.09)
    }
    min = Math.min(min, body.position.y)
    max = Math.max(max, body.position.y)
    old = here
  }
  assert.ok(max - min > 2.4)
  const a = swellAt(-14, -90, 13)
  assert.deepEqual(a, swellAt(-14, -90, 13))
  for (const k of ['y', 'slope', 'bank'])
    assert.ok(Math.abs(a[k] - swellAt(-14, -90, 12)[k]) > 0.00001)
})

test('offshore MPM follows a moving wet front, never the stationary exposed eye', () => {
  const sea = new Basin(13, 142)
  const p = { x: 0, s: 8 }
  const i = sea.nx * Math.floor(82 / sea.ds) + Math.floor(22 / sea.dx)
  sea.bed[i] = 0.06
  for (const config of budgets) {
    const m = { config, origins: [] }
    locate(m, sea, p)
    assert.equal(m.origins.length, 0)
    sea.v[i - sea.nx] = 0.32
    locate(m, sea, p)
    assert.ok(m.origins.some((o) => o.feed && Math.abs(o.cs - 82) < sea.ds))
    sea.v[i - sea.nx] = 0
    locate(m, sea, p)
    assert.ok(!m.origins.some((o) => o.feed))
  }
})
