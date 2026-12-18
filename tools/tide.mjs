// TIDE=1 node tools/playthrough.mjs 2. Fixed observation point between
// the lane ropes. Sample real centre exposure and step the water at 60 Hz.
export async function tide({ n }) {
  if (n !== 2) throw Error('Use the Lap Pool')
  const { p, render, renderer, waterStep, stare } = window.check
  const { source } = window.animal()
  const shots = {},
    levels = []
  const screen = renderer.domElement
  Object.assign(p, { phase: 0, x: 1.85, s: 35, pitch: -1.41, yaw: 0, crossing: 0 })
  const frames = [0, 4, 7, 9, 10, 11, 12, 13, 14, 14.8, 15, 15.4, 16, 17, 18]
  // Keep the same crop for each column so the lid travel, the gaze
  // shift and the changing scale can be compared against the ropes.
  const blink = document.createElement('canvas')
  const samples = [12, 13, 13.8, 14.8, 16]
  blink.width = samples.length * 500
  blink.height = 444
  const paint = blink.getContext('2d')
  paint.fillStyle = '#071b20'
  paint.fillRect(0, 0, blink.width, blink.height)
  paint.fillStyle = '#d2f0e8'
  paint.font = '21px monospace'
  function grab(name) {
    shots[name] = screen.toDataURL('image/webp', 0.967)
    levels.push(
      [name, p.time, p.stare, source(p, 2, {}).depth, Math.max(...p.sea.h)].map((x) =>
        typeof x === 'number' ? +x.toFixed(3) : x,
      ),
    )
  }
  for (let i = 0; i <= 60 * 24; i++) {
    const rate = render()
    const col = samples.findIndex((t) => i === Math.round(t * 60))
    if (col !== -1) {
      const w = screen.width * 0.64,
        h = w * 0.8
      paint.drawImage(
        screen,
        (screen.width - w) * 0.5,
        (screen.height - h) * 0.5,
        w,
        h,
        500 * col,
        0,
        500,
        400,
      )
      paint.fillText(samples[col].toFixed(1) + ' s', 500 * col + 20, 429)
    }
    if (i === Math.round(frames[0] * 60))
      grab('approach-' + frames.shift().toFixed(1).padStart(4, '0') + 's')
    if (p.death) break
    stare(p, rate, 1 / 60, n)
    window.check.advancePatrol(p, n, 1 / 60)
    waterStep()
  }
  shots['blink-strip'] = blink.toDataURL('image/webp', 0.967)
  const duration = p.time
  grab('contact-' + duration.toFixed(1) + 's')
  if (!p.death || duration < 15 || duration > 20) throw Error(JSON.stringify(levels))
  // Restart on the rope at the pass. Walk sideways using the actual
  // collision and buoyancy simulation, without changing the camera angles.
  await window.check.start(2)
  const walker = window.check.p
  Object.assign(walker, {
    phase: 0,
    x: 0.36,
    s: 41.6,
    y: 0.32,
    crossing: 13,
    pitch: -1.18,
    yaw: -Math.PI / 2 - 0.082,
    stare: 2.35,
  })
  const strip = document.createElement('canvas')
  strip.width = 2400
  strip.height = 500
  const ctx = strip.getContext('2d')
  const walk = []
  const strafe = new Set(['KeyD', 'ShiftLeft'])
  const initial = source(walker, 2, {})
  for (let i = 0; i <= 270; i++) {
    const rate = render()
    if (i % 135 === 0) {
      const left = (i / 135) * 800
      const front = source(walker, 2, {})
      const travel = 41.6 - walker.s
      const drift = Math.hypot(front.x - initial.x, front.s - initial.s)
      walk.push({ travel, drift })
      ctx.drawImage(screen, left, 0, 800, 450)
      ctx.fillStyle = '#0c2024'
      ctx.fillRect(left, 450, 800, 50)
      ctx.fillStyle = '#b7d1d4'
      ctx.font = '20px monospace'
      ctx.fillText(
        'Player  ' + travel.toFixed(1) + ' m       Eye drift  ' + drift.toFixed(2) + ' m',
        left + 24,
        482,
      )
    }
    if (i === 270) break
    stare(walker, rate, 1 / 60, n)
    window.check.simulate(strafe)
    window.check.simulate(strafe)
  }
  if (walker.death || !walker.grounded || walk[2].travel < 7 || walk[2].drift > 1)
    throw Error(JSON.stringify({ walk, y: walker.y, x: walker.x, death: walker.death }))
  shots['walk-away'] = strip.toDataURL('image/webp', 0.966)
  return { shots, levels, duration, walk }
}
