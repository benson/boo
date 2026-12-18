import test from 'node:test'
import assert from 'node:assert/strict'
import { crest, spawn, stare, tick } from '../src/game.js'
import { roomShortcut, startRoom } from '../src/levels.js'
import { route } from './helpers/route.js'

test('Deep End links, menu shortcuts and exposure limits', () => {
  assert.equal(startRoom('?room=3'), 9)
  assert.equal(roomShortcut('BracketRight', true, 8), 9)
  for (const [i, key] of ['Digit9', 'Digit0', 'Minus', 'Equal', 'Backslash'].entries()) {
    const n = i + 9
    assert.equal(roomShortcut(key, false, 1), n)
    assert.equal(startRoom('?room=' + (i === 4 ? 'end' : '3-' + (i + 1))), n)
    const p = spawn(n)
    stare(p, 1, (n === 12 ? 17.5 : 18) - 0.01, n)
    assert.equal(p.death, 0)
    stare(p, 1, 0.02, n)
    assert.equal(!!p.death, n !== 13)
  }
})

test('Mirror Natatorium: CP3 and all ten pillars without looking up', () => {
  const { walk, jump, p, blocks, length, finish } = route(9)
  walk(0, 1.5)
  assert.equal(p.grounded.type, 'towel')
  walk(0, 3.6)
  const path = blocks.filter((b) => b.type === 'marker')
  assert.equal(path.length, 10)
  for (const b of path) jump(b.x, b.s, b.type)
  jump(0, length - 3.7, 'tile')
  walk(0, length + 2.1)
  finish()
})

test('Wave Pool: cross on the trough and wait on the high ledges', () => {
  const { walk, jump, p, blocks, length, step, finish } = route(10)
  walk(0, 3.6)
  for (const b of blocks.filter((b) => ['refuge', 'wash'].includes(b.type))) {
    if (b.type === 'wash') {
      while (crest(p.time + 1.16, b.s) > 0.1 || crest(p.time + 1.5, b.s) > 0.16) step()
    }
    jump(b.x, b.s, b.type)
    if (b.type === 'wash') walk(b.x, b.s + 0.34)
  }
  jump(0, length - 3.65, 'tile')
  walk(0, length + 2.1)
  finish()
})

test('the surge overtakes an occupied low ledge every eight seconds and builds near the exit', () => {
  assert.equal(crest(8 - 7 / 8, 7), 0.5)
  assert.equal(crest(16 - 7 / 8, 7), 0.5)
  assert.equal(crest(8 - 39 / 8, 39), 0.78)
  const { walk, jump, p, blocks, length } = route(10)
  walk(0, 3.6)
  jump(0, 7, 'wash')
  while (!p.swimming && p.time < 8) tick(p, blocks, 10, length, new Set(), 1 / 120)
  assert.ok(p.swimming && !p.death)
})

test('Light Hall: silhouettes lead all the way to the exit', () => {
  const { walk, jump, blocks, length, finish } = route(11)
  walk(0, 3.6)
  for (const b of blocks.filter((b) => b.type === 'shadow')) jump(b.x, b.s, b.type)
  jump(0, length - 3.65, 'tile')
  walk(0, length + 2.1)
  finish()
})

test('High Dive: six rocking boards and two hands-free ladder descents', () => {
  const { walk, jump, p, blocks, length, step, finish } = route(12)
  const boards = blocks.filter((b) => b.type === 'board')
  assert.equal(boards.length, 6)
  walk(0, 3.6)
  for (const [i, b] of boards.entries()) {
    jump(b.x, b.s - 1.1, b.type)
    assert.ok(Math.abs(b.tilt) + Math.abs(b.roll) > 0.05)
    walk(b.x, b.s + 1.3)
    if (i === 1 || i === 3) {
      while (!p.ladder) step(true)
      while (p.ladder) step()
      assert.equal(p.grounded.type, 'stage')
      walk(b.x, b.s + 3.35)
    }
  }
  jump(0, length - 3.65, 'tile')
  walk(0, length + 2.1)
  finish()
})

test('Dry Room: walk through or wait by the open door to end safely', () => {
  for (const through of [false, true]) {
    const { p, walk, step, finish } = route(13)
    walk(0, 7)
    assert.ok(p.door > 0)
    while (p.door < 2) step()
    if (through) {
      walk(0, 8.06)
      while (p.door < 10.9) step()
      assert.equal(p.fade, 0)
    }
    while (p.fade < 2) step()
    assert.equal(p.door >= 30, !through)
    finish()
  }
})
