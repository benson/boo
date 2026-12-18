import test from 'node:test'
import assert from 'node:assert/strict'
import { levels, roomShortcut, startRoom } from '../src/levels.js'

test('room links resolve full IDs and zone shortcuts in play order', () => {
  assert.equal(startRoom('?test=1&room=1-3'), 3)
  const rooms = [{ id: '1-1' }, { id: '2-1' }, { id: '2-2' }]
  assert.equal(startRoom('?room=2', rooms), 2)
  assert.equal(startRoom('?room=2-1', rooms), 2)
  assert.equal(startRoom('?room=2-2', rooms), 3)
})

test('missing, malformed and unknown rooms start at the entrance', () => {
  for (const search of ['', '?room=', '?room=1-2x', '?room=1-0', '?room=99-1'])
    assert.equal(startRoom(search), 1)
})

test('brackets step through rooms and wrap only during play', () => {
  assert.equal(roomShortcut('BracketRight', true, 2), 3)
  assert.equal(roomShortcut('BracketLeft', true, 2), 1)
  assert.equal(roomShortcut('BracketRight', true, levels.length), 1)
  assert.equal(roomShortcut('BracketLeft', true, 1), levels.length)
  assert.equal(roomShortcut('BracketLeft', false, 2), undefined)
})

test('number keys select a listed room only in the menu', () => {
  assert.equal(roomShortcut('KeyL', true, 1), 'list')
  assert.equal(roomShortcut('KeyL', false, 1), undefined)
  for (const [i, key] of ['Digit0', 'Minus', 'Equal', 'Backslash'].entries()) {
    assert.equal(roomShortcut(key, false, 1), 10 + i)
    assert.equal(roomShortcut(key, true, 1), undefined)
  }
  assert.equal(roomShortcut('Digit3', false, 1), 3)
  assert.equal(roomShortcut('Numpad2', false, 1), 2)
  assert.equal(roomShortcut('Digit0', false, 1), 10)
  assert.equal(roomShortcut('Digit2', true, 1), undefined)
})
