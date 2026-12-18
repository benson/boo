import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

test('the entrance and full distance silhouette fit the cold-start transfer budget', () => {
  const packed = (name) => gzipSync(readFileSync('public/assets/' + name), { level: 5 }).length
  const room = packed('room1.glb')
  const creature = packed('leviathan.glb')
  const skin = readFileSync('public/assets/dermis-far.png')
  // About 1.5 seconds of assets at 20 Mbit/s, before latency and shader compilation.
  assert.ok(room + creature + skin.length < 3_750_000)
  assert.equal(skin.readUInt32BE(16), 256)
  assert.equal(skin.readUInt32BE(20), 256)
  assert.equal(skin[25], 6, 'retain the pigment in RGBA')
})
