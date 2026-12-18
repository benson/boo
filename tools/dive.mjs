// DIVE=1 STUDY_MODE=tour records 15 seconds. Numeric modes are drop
// heights in metres. The normal playthrough also exercises the route.
export async function dive({ n, mode }) {
  const { p, room, render, simulate, stare, renderer, camera, grip } = window.check
  const l = room.access.ladders.find((q) => q.dx === 1 && q.b.s < 0),
    g = grip(l)
  const shots = {},
    data = [],
    canvas = document.createElement('canvas'),
    ctx = canvas.getContext('2d')
  canvas.width = 1280
  canvas.height = 720
  const timed = mode === 'profile'
  const tour = mode === 'tour' || timed || mode === 'check'
  let start,
    frames = 0
  const drop = Number(mode) || 2
  Object.assign(p, {
    x: g.x + (tour ? 1.9 : 2.3),
    s: g.s + (tour ? 0.62 : 1),
    y: drop,
    pitch: -0.17,
    yaw: 0.44,
    grounded: null,
    vy: 0,
  })
  let first,
    low = 0,
    t,
    frame = 0
  for (let i = 0; i < (tour ? 900 : 360); i++) {
    const keys = new Set()
    if (tour) {
      const sec = i / 60
      const ease = (a, b) => {
        const u = Math.min(1, Math.max(0, (sec - a) / (b - a)))
        return u * u * (3 - 2 * u)
      }
      p.pitch =
        -0.17 -
        0.67 * ease(1, 2) +
        2.36 * ease(3, 5) -
        2.97 * ease(5.6, 8.5) +
        1.7 * ease(9.6, 11.3) -
        0.73 * ease(14, 15)
      p.yaw = 0.44 - 0.84 * ease(1, 3) + 1.65 * ease(4, 8)
      if (sec > 1.7 && sec < 3) keys.add('KeyW')
      if (sec > 7.65 && sec < 8.8) keys.add('ControlLeft')
      if (sec > 9.18 && sec < 12.35) keys.add('Space')
      if (sec > 9.45) {
        const yaw = -Math.atan2(g.x - p.x, g.s - p.s)
        p.yaw += ((p.grounded || p.escape ? Math.PI / 2 : yaw) - p.yaw) * ease(9.45, 10.5)
        if (sec > 10.08 && !p.escape && !p.grounded) keys.add('KeyW')
      }
    }
    simulate(keys)
    simulate(keys)
    const rate = render()
    stare(p, rate, 1 / 60, n)
    if (p.swimming) first ??= i
    const y = camera.position.y - p.sea.sample(p.x, p.s)
    if (y < low) {
      low = y
      t = (i - first) / 60
    }
    if (i % 6 === 0)
      data.push(
        [i / 60, p.y, p.vy, y, p.x, p.s, p.sea.sample(p.x, p.s, p.sea.bed)].map(
          (v) => +v.toFixed(3),
        ),
      )
    if (timed && i === 100) start = performance.now()
    if (start) frames++
    if (!timed && mode !== 'check' && i % 2 === 0) {
      ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
      shots['dive' + String(frame++).padStart(3, '0')] = canvas.toDataURL('image/webp', 0.93)
    }
    if (p.sea.zones?.busy) await p.sea.zones.pending
  }
  const fps = start ? (frames * 1000) / (performance.now() - start) : undefined
  if (tour && (p.grounded !== l.b || p.death || low > -2))
    throw Error(
      'Dive failed ' + JSON.stringify({ low, y: p.y, x: p.x, s: p.s, death: p.death, fps }),
    )
  return {
    shots,
    drop,
    g,
    first,
    low,
    t,
    climbed: p.grounded === l.b,
    death: p.death,
    stare: p.stare,
    data,
    fps,
  }
}
