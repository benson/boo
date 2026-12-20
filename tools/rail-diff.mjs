// Freeze a single pose and force the near and far variants at each of the
// two hysteresis thresholds. Test in the actual HDR / post / upscale path.
export function railDiff() {
  const { room, p, render, renderer, tune, grip, camera } = window.check
  const l = room.access.ladders.filter((l) => !l.builtIn).sort((a, b) => b.b.s - a.b.s)[0]
  const g = grip(l)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const measurements = []
  for (const tier of ['high', 'balanced']) {
    tune(tier)
    render()
    const { width, height } = renderer.domElement
    canvas.width = width
    canvas.height = height
    for (const d of [2.4, 2.8]) {
      const distance =
        0.6 +
        (0.072 *
          0.5 *
          camera.projectionMatrix.elements[5] *
          Math.floor(height * (tier === 'balanced' ? 0.75 : 1))) /
          d
      Object.assign(p, { x: g.x, s: g.s - distance, y: g.y + 0.25, yaw: 0, pitch: -0.04 })
      function snap(far) {
        window.testRail = { d, far, matches: 0 }
        render()
        if (!window.testRail.matches)
          throw Error('Missed rail threshold ' + JSON.stringify({ tier, d, distance, g }))
        ctx.drawImage(renderer.domElement, 0, 0)
        return ctx.getImageData(0, 0, width, height).data
      }
      snap(false)
      const a = snap(false),
        b = snap(true)
      let changed = 0,
        sum = 0,
        large = 0
      for (let i = 0; i < a.length; i += 4) {
        const delta = Math.max(...[0, 1, 2].map((k) => Math.abs(a[i + k] - b[i + k])))
        sum += delta
        if (delta) changed++
        if (delta > 8) large++
      }
      const mean = sum / (width * height)
      measurements.push({ tier, d, distance, changed, large, mean })
      if (mean > 0.05 || large > 0.002 * width * height)
        throw Error('Rail pop ' + JSON.stringify(measurements))
    }
  }
  delete window.testRail
  return { shots: {}, measurements }
}
