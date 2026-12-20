// Replay directly against the live physics and renderer, without input events.
export async function grab({ n, mode, stride }) {
  const c = window.check,
    { room, p, renderer } = c
  const shots = {},
    report = []
  const b = room.blocks
    .filter((b) => (n === 2 ? b.type === 'tile' : b.type === 'beam'))
    .sort(
      (a, b) =>
        Math.hypot(a.x - (n === 2 ? 4 : 0.78), a.s - (n === 2 ? 33 : 14)) -
        Math.hypot(b.x - (n === 2 ? 4 : 0.78), b.s - (n === 2 ? 33 : 14)),
    )[0]
  if (n === 1) {
    const forward = new Set(['KeyW'])
    // Run off the left edge into open water, clear of the hanging slab.
    while (p.s < 3.3 && p.time < 5) c.simulate(forward)
    p.yaw = Math.PI / 2
    while (!p.swimming && p.time < 7) c.simulate(forward)
    if (!p.swimming) throw Error('The entry replay missed the edge')
    // Swim out into the lit channel. Treading beside the door lets
    // the surge carry the camera back against the end wall.
    p.yaw = -0.13
    p.pitch = 0.05
    for (let i = 0; i < 334; i++) {
      c.simulate(forward)
      c.simulate(forward)
      c.stare(p, c.render(), 1 / 60, n)
      if (p.sea.zones?.busy) await p.sea.zones.pending
    }
    p.pitch = -0.66
  } else if (n !== 13) {
    Object.assign(p, {
      phase: 0,
      crossing: n === 2 ? 13 : 7,
      x: b.x,
      s: b.s,
      y: b.y,
      grounded: b,
      pitch: n === 2 ? -1.11 : -1,
      yaw: n === 2 ? 0 : 1.3,
    })
    if (n === 2) p.s += b.l * 0.4
    else p.x -= b.w * 0.3
  }
  const stand = [b?.type, p.x, p.s, p.y, b?.w, b?.l]
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const ctx = canvas.getContext('2d')
  if (mode === 'motion') {
    const final = n === 13
    if (final) Object.assign(p, { s: 8.1, y: 0.5, x: 0, yaw: 0.275, pitch: 0.085, death: 0 })
    const total = final ? 1800 : 1200
    for (let i = 0; i < total; i++) {
      if (final) {
        p.door = i / 60
        p.time = p.door
        if (i) p.sea.step()
        c.render()
      } else c.advance(1 / 60)
      if (i % 60 === 0)
        report.push([i / 60, p.stare, p.death, p.sea.zones?.active, Math.max(...p.sea.h)])
      if (i % stride === 0) {
        ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['clip-' + String(i / stride).padStart(3, '0')] = canvas.toDataURL('image/webp', 0.93)
      }
      if (p.sea.zones?.busy) await p.sea.zones.pending
      if (i % 5 === 0) await new Promise(requestAnimationFrame)
    }
    return { shots, stand, report }
  }
  let start,
    frames = 0,
    spent = 0,
    measured = 0,
    peak = 0,
    first
  for (let i = 0; i < 60 * 34; i++) {
    if (p !== c.p) break
    if (!p.death && n === 1 && p.grab) {
      const g = p.grab
      const a = Math.atan2(-g.dx, g.ds) - p.yaw
      p.yaw += Math.atan2(Math.sin(a), Math.cos(a)) * 0.024
      p.pitch -= 0.009 * (p.pitch + 1.07)
    }
    if (!p.death && n !== 1 && p.stare > 5.11) {
      p.pitch = Math.min(-0.63, p.pitch + 0.004)
    }
    const before = performance.now()
    c.advance(1 / 60)
    if (i % 30 === 0) {
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    }
    if (p.stare >= (n === 1 ? 2.65 : 4.45) || p.death) {
      if (!start) start = i
      const g = p.grab
      peak = Math.max(peak, g?.rain.length ?? 0)
      if (g?.joints.length && !first) first = [g.dx, g.ds, g.d, g.edge]
      if (i - start > 12) {
        spent += performance.now() - before
        measured++
      }
      if ((i - start) % stride === 0 && mode !== 'profile') {
        ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['clip-' + String(frames++).padStart(3, '0')] = canvas.toDataURL('image/webp', 0.93)
      }
      if (g?.end && p.death >= g.end - 0.03) break
    }
    if (i % 60 === 0)
      report.push(
        [
          i / 60,
          p.stare,
          p.death,
          p.x,
          p.s,
          p.y,
          p.pitch,
          p.sea.sample(p.x, p.s),
          p.sea.sample(p.x, p.s, p.sea.bed),
        ].map((v) => +v.toFixed(2)),
      )
    if (p.sea.zones?.busy) await p.sea.zones.pending
  }
  if (!p.grab?.end || p.death < p.grab.end - 0.05)
    throw Error('Incomplete grab ' + JSON.stringify(report))
  return { shots, stand, first, peak, frames, report, fps: Math.round((1000 * measured) / spent) }
}
