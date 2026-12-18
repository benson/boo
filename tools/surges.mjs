// SURGES=1 node tools/playthrough.mjs 1 3 11
// Advance the same fixed-step water/rig solver with a controlled gaze
// ramp, independent of the camera used for the shot.
export function surges({ n }) {
  const { p, waterStep, render, renderer } = window.check
  const canvas = renderer.domElement,
    shots = {},
    levels = []
  Object.assign(p, { phase: 0, s: n === 1 ? 3.55 : 20, y: n === 1 ? 0.5 : -0.09, pitch: -0.51 })
  function capture(name) {
    render()
    shots[name] = canvas.toDataURL('image/webp', 0.94)
    levels.push([name, Math.max(...p.sea.h), Math.min(...p.sea.h)])
  }
  if (n === 11) {
    Object.assign(p, { x: -0.15, s: 15.8, y: -0.56, yaw: 1.57, pitch: -0.34 })
    const strip = document.createElement('canvas')
    strip.width = 2480
    strip.height = 535
    const ctx = strip.getContext('2d')
    p.sea.impulse(-2.72, 15.8, 0.41, 8.7)
    let j = 0
    for (let i = 1; i <= 84; i++) {
      waterStep()
      if (i % 4 === 0) render()
      if ([17, 28, 39, 52, 65].includes(i)) {
        render()
        const x = j++ * 496
        ctx.drawImage(canvas, 400, 160, 1120, 880, x, 0, 496, 390)
        // Slice through the actual GPU target normal to the left wall.
        const profile = window.check.profile(15.8)
        ctx.fillStyle = '#091e26'
        ctx.fillRect(x, 390, 496, 145)
        ctx.fillStyle = '#a6cdd3'
        ctx.font = '20px monospace'
        ctx.fillText('WALL', x + 22, 423)
        ctx.fillText((i / 60).toFixed(2) + ' s', x + 391, 423)
        ctx.fillStyle = '#43636b'
        ctx.fillRect(x + 22, 435, 2, 84)
        ctx.fillRect(x + 22, 479, 448, 1)
        ctx.beginPath()
        profile.forEach((h, index) =>
          ctx.lineTo(x + 24 + (index * 446) / profile.length, 479 - h * 290),
        )
        ctx.strokeStyle = '#8df7ef'
        ctx.lineWidth = 3
        ctx.stroke()
        const crest = Math.max(...profile.slice(0, Math.floor(profile.length * 0.45)))
        if (!(crest > 0.01)) throw Error('Missing GPU wave')
        levels.push([i, crest, (4.25 * profile.indexOf(crest)) / profile.length])
      }
    }
    if (!(levels[0][2] > levels[1][2] && levels[2][2] < 0.1 && levels[4][2] > levels[3][2]))
      throw Error('No GPU reflection ' + JSON.stringify(levels))
    shots.reflection = strip.toDataURL('image/webp', 0.96)
  } else {
    const stages = [0, 264, 303, 332, 359]
    for (let i = 0; i <= 359; i++) {
      p.stare = i / 60
      waterStep()
      if (stages.includes(i)) capture('surge-' + stages.indexOf(i))
      else if (i % 5 === 0) render()
    }
    if (n === 3) {
      Object.assign(p, { x: 1.42, s: 19.83, y: -0.85, pitch: -0.28, yaw: 0.18 })
      p.sea.impact(1.21, 21.58, 5)
      for (let i = 0; i < 12; i++) waterStep()
      capture('splash')
    }
  }
  return { shots, levels }
}
