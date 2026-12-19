// Sample a sightline from the nearest safe platform at the patrol crossing.
// Record the real gaze response without advancing the meter by hand.
export async function watch({ n, mode }) {
  const { p, room, render, renderer, waterStep, stare, advancePatrol } = window.check
  const { source } = window.animal()
  const shots = {},
    readings = []
  Object.assign(p, { phase: 0, crossing: n === 2 ? 13 : 7 })
  const at = source(p, n, {})
  const b = room.blocks
    .filter((o) => !['rope', 'ladder', 'down', 'slide', 'pad', 'board', 'grille'].includes(o.type))
    .sort((a, b) => Math.hypot(a.x - at.x, a.s - at.s) - Math.hypot(b.x - at.x, b.s - at.s))[0]
  const dx = at.x - b.x,
    ds = at.s - b.s
  const scale = Math.min(b.w / 2 / Math.abs(dx), b.l / 2 / Math.abs(ds)) * 0.9
  Object.assign(p, {
    x: b.x + dx * scale,
    s: b.s + ds * scale,
    y: b.y,
    yaw: -Math.atan2(dx, ds),
    pitch: -Math.atan2(b.y + 1.65 + at.depth, Math.hypot(dx, ds) * (1 - scale)),
  })
  const base = p.pitch,
    az = p.yaw
  let best = -1,
    aim
  for (const a of [0, 0.24, -0.24, 0.46, -0.46])
    for (const v of [0, -0.2, 0.2, -0.4, 0.4]) {
      p.pitch = Math.max(-1.52, Math.min(-0.44, base + v))
      p.yaw = az + a
      const score = render() - 0.05 * (Math.abs(v) + Math.abs(a))
      if (score > best) {
        aim = [p.pitch, p.yaw]
        best = score
      }
    }
  ;[p.pitch, p.yaw] = aim
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  let k = 0
  for (let i = 0; i < 1320; i++) {
    const rate = render()
    const sec = i / 60
    if ([0, 5, 9, 12, 13.5, 14.5, 16, 17.5, 18, 19, 20, 21].includes(sec) || p.death) {
      shots['look-' + String(i).padStart(4, '0')] = renderer.domElement.toDataURL(
        'image/webp',
        0.96,
      )
      const q = source(p, n, {})
      readings.push([sec, p.stare, rate, q.x, q.s, q.depth].map((x) => +x.toFixed(2)))
    }
    if (mode === 'film' && sec >= 10 && i % 2 === 0) {
      ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
      shots['clip-' + String(k++).padStart(3, '0')] = canvas.toDataURL('image/webp', 0.94)
    }
    if (p.death) break
    stare(p, rate, 1 / 60, n)
    advancePatrol(p, n, 1 / 60)
    waterStep(true)
    if (p.sea.zones?.busy) await p.sea.zones.pending
  }
  return { shots, stand: [b.type, p.x, p.s, p.y, ...aim], readings }
}
