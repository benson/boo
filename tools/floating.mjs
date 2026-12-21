// Repeatable route and side elevations for the floating decks.
export async function floating({ n, mode }) {
  const { p, room, render, renderer, waterStep } = window.check
  const shots = {}
  if (mode === 'landing') {
    const { simulate } = window.check
    const deck = room.blocks.find((b) => b.dock && b.x0 === 0 && b.s0 === 13)
    const keys = new Set(['KeyW']),
      idle = new Set()
    Object.assign(p, { s: 3.44, x: -0.36, y: 0.5, yaw: 0, pitch: -0.68 })
    const view = Object.create(p)
    Object.assign(view, { x: -2.07, s: 10.95, y: -0.84, yaw: -0.765, pitch: -0.21 })
    let impact,
      dip = 0,
      low = 0,
      before = 0

    const film = document.createElement('canvas')
    film.width = 1280
    film.height = 720
    const ctx = film.getContext('2d')
    for (let i = 0; i < 282; i++) {
      for (let j = 0; j < 2; j++) {
        if (p.s >= 8.54 && p.s < 8.58 && p.grounded) p.buffer = 0.1
        simulate(p.s < 12.38 ? keys : idle)
      }
      if (i % 2 === 0) {
        render()
        ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['onboard-' + String(i / 2).padStart(3, '0')] = film.toDataURL('image/webp', 0.94)
      }
      render(view)
      if (p.grounded === deck) {
        if (impact == null) before = deck.y
        impact ??= i
        dip = Math.max(dip, before - deck.y)
        low = Math.max(low, before - p.y)
      }
      if (i % 2 === 0) {
        ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['clip-' + String(i / 2).padStart(3, '0')] = film.toDataURL('image/webp', 0.95)
      }
      if (p.sea.zones?.busy) await p.sea.zones.pending
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    if (!impact || p.grounded !== deck || low < 0.026 || low > 0.095)
      throw Error('landing failed ' + [p.s, p.y, impact, dip])
    return { shots, impact, dip, low }
  }
  const view = (name, x, s, y, pitch, yaw) => {
    Object.assign(p, { x, s, y: y - 1.65, pitch, yaw })
    render()
    shots[name] = renderer.domElement.toDataURL('image/webp', 0.97)
  }
  for (let i = 0; i < 24; i++) waterStep(false)
  view(
    mode,
    ...[
      null,
      [1.12, 3.5, 2.15, -0.31, 0.16],
      [0.24, 9.6, 1.95, -0.27, 0.19],
      [3.25, 1.82, 1.98, -0.06, 0.36],
      [5.6, 1.7, 1.78, 0.47, 0.56],
    ][n],
  )
  view(
    'side-' + mode,
    ...[
      null,
      [3.43, 4.5, 0.65, 0.015, 0.83],
      [2.65, 10.58, 0.79, -0.02, 0.77],
      [4.04, 6.42, 1.03, 0.071, 0.58],
      [5.26, 5.41, 1.12, 0.29, 0.61],
    ][n],
  )
  return { shots }
}
