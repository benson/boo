import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Comparison, evidence } from '../src/comparison.js'
import { guardFeedback } from '../src/feedback-guard.js'

test('A/B alternates 20 settle + 60 measured frames and excludes interstitial probes', async () => {
  let t = 1,
    probes = 0
  const ab = new Comparison(
    'cache',
    {
      measure: async () => {
        probes++
        return 1
      },
    },
    0,
  )
  for (let k = 0; k < 12; k++) {
    for (let j = 0; j < 80; j++) {
      assert.ok(ab.tick(t, false))
      assert.equal(ab.alternate, !!(k % 2))
      const block = ab.sample()
      assert.equal(!!block, j >= 20)
      if (block && ab.alternate) block.direct++
      t += j >= 20 ? 10 + (k % 2) : 80
    }
    assert.equal(ab.tick(t, false), false)
    assert.equal(ab.tick((t += 100), false), false)
    await new Promise((resolve) => setImmediate(resolve))
    assert.deepEqual(ab.rows[k], {
      ms: 10 + (k % 2),
      variant: k % 2 ? 'B' : 'A',
      cal: 1,
      direct: k % 2 ? 60 : 0,
    })
  }
  assert.equal(probes, 12)
  assert.ok(ab.done)
  assert.match(ab.format(), /A\/B complete/)
})
test('interruption discards the partial pair member without changing treatment', () => {
  const ab = new Comparison('cache')
  for (let i = 0; i < 40; i++) ab.tick(20 * i, false)
  ab.tick(900, true)
  ab.tick(8900, false)
  assert.equal(ab.sum, 0)
  assert.equal(ab.frame, 0)
  assert.equal(ab.alternate, false)
})
test('distinguish uniform drift from a local regression and reject confounded pairs', () => {
  const rows = Array.from({ length: 40 }, (_, i) => ({
    ms: 20 + i,
    cal: 1 + i / 20,
    direct: i % 2 ? 60 : 0,
  }))
  const drift = evidence(rows, 'cache')
  assert.equal(drift.gap, 0)
  assert.match(drift.verdict, /general GPU slowdown/)
  assert.doesNotMatch(drift.verdict, /supports a feature regression/)
  rows.forEach((r, i) => Object.assign(r, { ms: i % 2 ? 20 : 50, cal: 1 }))
  assert.match(evidence(rows, 'cache').verdict, /supports a feature regression/)
  rows.forEach((r) => (r.direct = 60))
  assert.equal(evidence(rows, 'cache').count, 0)
  assert.match(evidence(rows, 'blit').verdict, /refraction blit repeatedly ran slower/)
  rows.forEach((r, i) => (r.cal = 1 + (i % 2)))
  assert.equal(evidence(rows, 'blit').count, 0)
})

test('guard follows active sampler arrays, DRAW vs READ and attachment replacement', () => {
  const noop = () => {}
  const gl = {
    TEXTURE0: 20,
    TEXTURE_2D: 10,
    SAMPLER_2D: 11,
    ACTIVE_UNIFORMS: 7,
    READ_FRAMEBUFFER: 2,
    DRAW_FRAMEBUFFER: 3,
    FRAMEBUFFER: 1,
    COLOR_ATTACHMENT0: 5,
    COLOR_BUFFER_BIT: 4,
    DEPTH_ATTACHMENT: 6,
    DEPTH_BUFFER_BIT: 8,
    getProgramParameter: () => 1,
    getActiveUniform: () => ({ name: 'wet[0]', type: 11, size: 2 }),
    getUniformLocation: () => ({}),
    linkProgram: noop,
    uniform1i: noop,
    uniform1iv: noop,
    useProgram: noop,
    activeTexture: noop,
    bindTexture: noop,
    bindFramebuffer: noop,
    framebufferTexture2D: noop,
    framebufferTextureLayer: noop,
    framebufferRenderbuffer: noop,
    drawElements: noop,
    drawElementsInstanced: noop,
    drawRangeElements: noop,
    drawArrays: noop,
    drawArraysInstanced: noop,
    blitFramebuffer: noop,
  }
  const stats = guardFeedback(gl, () => 'Light atlas')
  const p = {},
    src = {},
    dst = {},
    texture = {}
  gl.useProgram(p)
  gl.bindFramebuffer(1, src)
  gl.framebufferTexture2D(1, 5, 10, texture, 0)
  gl.activeTexture(27)
  gl.bindTexture(10, texture)
  gl.drawArrays()
  gl.uniform1iv(gl.getUniformLocation(p, 'wet[0]'), new Int32Array([0, 7]))
  assert.throws(() => gl.drawElementsInstanced(), /Light atlas.*wet unit 7/)
  gl.bindFramebuffer(3, dst)
  gl.drawElements()
  gl.framebufferTextureLayer(3, 5, texture, 0, 0)
  assert.throws(() => gl.blitFramebuffer(0, 0, 1, 1, 0, 0, 1, 1, 4, 0), /self-blit/)
  gl.framebufferRenderbuffer(3, 5, 0, {})
  gl.drawArraysInstanced()
  gl.bindFramebuffer(1, src)
  gl.uniform1i(gl.getUniformLocation(p, 'wet[1]'), 3)
  gl.drawRangeElements()
  assert.equal(stats.draws, 5)
})
