// Headless replay from an actual missed edge through a hands-free climb.
// All camera turns and movement are game state, no browser input events.
export function rescue({ n, mode }) {
  const { room, p, simulate, render, renderer, stare, grip } = window.check
  const l = room.access.ladders.find((l) =>
    n === 8 ? l.b.type === 'threshold' : l.b.s < 0 && l.dx === 1,
  )
  if (!l) throw Error('Missing rescue ladder in room ' + n)
  const g = grip(l)
  Object.assign(p, {
    x: g.x - 0.7 * l.dx,
    s: g.s - 0.7 * l.ds,
    y: l.b.y,
    yaw: -Math.atan2(l.dx, l.ds),
    pitch: -0.7,
  })
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  const shots = {}
  const trace = []
  const clip = document.createElement('canvas')
  clip.width = 1280
  clip.height = 720
  const save = (name, index) => {
    clip.getContext('2d').drawImage(renderer.domElement, 0, 0, 1280, 720)
    shots[name + '-' + String(index).padStart(4, '0')] = clip.toDataURL('image/webp', 0.9)
  }
  if (mode === 'cord') {
    Object.assign(p, { x: 0.98, s: -1.13, y: 0.5, yaw: -1.11, pitch: 0.16 })
    const joint = room.structure.joints.find((j) => j.kind === 6)
    let peak = 0
    for (let i = 0; i < 1136; i++) {
      simulate(new Set())
      simulate(new Set())
      render()
      stare(p, 1, 1 / 60, n)
      const travel = joint.l * Math.hypot(joint.primary.x, joint.secondary.x)
      peak = Math.max(peak, travel)
      if (i % 60 === 0) trace.push([i / 60, Math.round(travel * 1000)])
      if (i >= 536 && !(i % 2)) save('cord', (i - 536) / 2)
    }
    return { shots, peak, trace }
  }
  if (mode === 'trail') {
    Object.assign(p, { x: 0.39, s: 0.56, y: 0.5, yaw: 0, pitch: -0.93 })
    for (let i = 0; i < 15; i++) {
      simulate(new Set())
      simulate(new Set())
      render()
    }
    shots.trail = renderer.domElement.toDataURL('image/webp', 0.96)
    return { shots }
  }
  let record = false,
    index = 0
  let frame = 0,
    spent = 0
  const grab = (name, slot) => {
    render()
    const src = renderer.domElement
    shots[name] = src.toDataURL('image/webp', 0.94)
    if (slot == null) return
    const x = (slot % 3) * 640,
      y = Math.floor(slot / 3) * 360
    ctx.drawImage(src, x, y, 640, 360)
    ctx.font = '16px monospace'
    ctx.fillStyle = '#081418cf'
    ctx.fillRect(x + 12, y + 12, 208, 29)
    ctx.fillStyle = '#e9f3ee'
    ctx.fillText((frame / 60).toFixed(1) + ' s   ' + name, x + 22, y + 32)
  }
  const go = new Set(['KeyW']),
    stop = new Set()
  function step(move, ascend = false) {
    const start = performance.now()
    const keys = ascend ? new Set(['Space', ...(move ? go : stop)]) : move ? go : stop
    if (mode === 'steps' && move && !p.swimming && !p.escape && record) keys.add('ShiftLeft')
    simulate(keys)
    simulate(keys)
    if (frame % 60 === 0) trace.push([p.x, p.s, p.y, p.roof ?? 0].map((v) => +v.toFixed(2)))
    if (frame++ > 1100 || p.death)
      throw Error(
        'Missed rescue ' +
          JSON.stringify({
            n,
            x: p.x,
            s: p.s,
            y: p.y,
            g,
            t: p.time,
            roof: p.roof,
            level: p.sea.sample(p.x, p.s),
            near: room.access.masonry.filter(
              (b) => Math.abs(b.x - g.x) < 3 && Math.abs(b.s - g.s) < 3,
            ),
            trace,
          }),
      )
    const rate = render()
    if (record && frame % 2 === 0) save('walk', index++)
    if (mode === 'audit' && frame % 60 === 0)
      shots['second' + frame / 60] = renderer.domElement.toDataURL('image/webp', 0.94)
    stare(p, rate, 1 / 60, n)
    if (frame % 30 === 0) {
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    }
    spent += performance.now() - start
  }
  while (p.grounded || p.y > 0.29) step(true)
  grab('fall', 0)
  while (!p.swimming || p.swimTime < 0.4) step(true)
  while (p.vy < 0) step(false)
  grab('dip')
  p.pitch = -0.04
  while (p.y + 1.65 < p.sea.sample(p.x, p.s)) step(false, true)
  grab('surface', 1)
  p.yaw = Math.atan2(l.dx, l.ds) + Math.PI
  p.pitch = 0.06
  while (p.swimTime < 3.0) step(false)
  grab('swim', 2)
  p.pitch = -1.38
  while (p.swimTime < 3.85) step(false)
  grab('rising', 3)
  p.pitch = 0.13
  record = mode === 'steps'
  while (p.swimming) {
    if (mode === 'audit' && frame >= 420) return { shots, trace, blocked: true }
    p.yaw = -Math.atan2(g.x - p.x, g.s - p.s)
    if (!shots.ladder && Math.hypot(p.x - g.x, p.s - g.s) < 1.85) grab('ladder', 4)
    step(true, p.y + 1.65 < p.sea.sample(p.x, p.s) - 0.15)
  }
  while (p.escape) step(false)
  if (p.grounded !== l.b || p.death || !shots.ladder) throw Error('Expected a clean climb')
  p.pitch = -0.65
  grab('out', 5)
  if (record) {
    const yaw = p.yaw
    for (let i = 0; i < 367; i++) {
      const turn = Math.min(1, i / 51),
        back = Math.min(1, Math.max(0, (i - 220) / 68))
      p.yaw =
        yaw +
        (Math.PI - yaw) * turn * turn * (3 - 2 * turn) -
        Math.PI * back * back * (3 - 2 * back)
      p.pitch = -0.65 - 0.19 * turn - 0.12 * back
      step(i > 34 && i < 220)
    }
    grab('prints')
    if (room.deck.marks.length < 5) throw Error('Missing walk back prints')
  }
  shots.strip = canvas.toDataURL('image/webp', 0.95)
  return {
    shots,
    marks: record ? room.deck.marks : undefined,
    seconds: frame / 60,
    panic: p.stare,
    fps: Math.round((frame * 1000) / spent),
  }
}
