// STUDY=1 node tools/playthrough.mjs 1 2 3 11. STUDY_MODE=movie records
// the final eight seconds of a normal, sustained look, sampled at 24 fps.
export function study({ n, mode }) {
  const c = window.check,
    { p, render, renderer, waterStep, profile, camera } = c,
    sea = p.sea,
    canvas = renderer.domElement
  const shots = {},
    samples = []
  const film = document.createElement('canvas')
  film.width = 1280
  film.height = 720
  const output = film.getContext('2d')
  const sheet = document.createElement('canvas')
  sheet.width = 1920
  sheet.height = 720
  const ctx = sheet.getContext('2d')
  function frame(i, t) {
    const x = (i % 3) * 640,
      y = Math.floor(i / 3) * 360
    ctx.drawImage(canvas, x, y, 640, 360)
    ctx.fillStyle = 'rgba(2,13,19,.78)'
    ctx.fillRect(x + 17, y + 309, 109, 32)
    ctx.fillStyle = '#defffb'
    ctx.font = '18px monospace'
    ctx.fillText(t.toFixed(2) + ' s', x + 29, y + 331)
  }
  function take(name) {
    render()
    shots[name] = canvas.toDataURL('image/webp', 0.96)
  }
  function view(x, s, h, yaw, pitch) {
    Object.assign(p, { x, s, y: h - 1.65, yaw, pitch })
  }
  Object.assign(p, { time: 0, phase: 0 })
  if (mode === 'pillar') {
    sea.isolated = true
    render()
    const s = 10.673
    sea.impulse(-5.95, s, 0.28, 3)
    let through = 0,
      early = 0,
      behind = 0
    for (let i = 0; i < 112; i++) {
      sea.step()
      render()
      const row = profile(s)
      const level = (x) => Math.abs(row[Math.floor(((x + 10.8) * row.length) / 9.8)])
      through = Math.max(through, level(-7.1))
      if (i < 48) early = Math.max(early, level(-8.25))
      else behind = Math.max(behind, level(-8.25))
    }
    samples.push({ through, early, behind })
    if (through > 1e-5 || behind < 0.001 || early > behind * 0.3)
      throw Error('Pillar transmission ' + JSON.stringify(samples))
  } else if (n === 1 && mode !== 'movie' && mode !== 'rise') {
    sea.isolated = true
    view(-5.52, 26.1, 0.38, 1.18, -0.19)
    for (let tick = 0; tick < 16; tick++) {
      sea.step()
      render()
    }
    if (c.energy() !== 0 || sea.burstId)
      throw Error(
        'Unforced boundary generated waves ' +
          [c.energy(), Math.max(...sea.h), sea.burstId, sea.time],
      )
    take('rest')
    // On this unbroken tile face compare the pixels across the actual
    // projected intersection with the two neighbouring rows. A luminous
    // seam follows this line even with a completely zero water buffer.
    function seam() {
      const a = camera.position.clone()
      const rgb = renderer.getContext()
      let total = 0,
        count = 0
      for (let i = 0; i < 45; i++) {
        a.set(-6.69, 0, -(26.14 + i * 0.022)).project(camera)
        const x = Math.round((canvas.width * (1 + a.x)) / 2),
          y = Math.round((canvas.height * (1 + a.y)) / 2)
        if (x < 0 || x >= canvas.width || y < 18 || y >= canvas.height - 18) continue
        const row = new Uint8Array(33 * 4)
        rgb.readPixels(x, y - 16, 1, 33, rgb.RGBA, rgb.UNSIGNED_BYTE, row)
        const L = (j) => row[j * 4 + 1]
        total += Math.max(...Array.from({ length: 17 }, (_, k) => L(k + 8))) - Math.max(L(0), L(32))
        count++
      }
      if (count < 10 || total / count > 18) throw Error('Still contact stripe ' + total / count)
      samples.push([count, total / count])
    }
    seam()
    p.time = sea.time
    sea.impact(-6.09, 26.63, 3.9)
    for (let i = 0; i < 18; i++) {
      waterStep()
      render()
    }
    take('motion')
  } else if (n === 11) {
    view(-0.29, 15.8, 1.16, 1.57, -0.41)
    render()
    const ticks = [8, 22, 34, 44, 59, 76]
    sea.isolated = true
    // Isolate a single impulse. No animal, fountains or other inputs.
    sea.impulse(-2.72, 15.8, 0.42, 6)
    for (let i = 1; i <= 300; i++) {
      sea.step()
      p.time = sea.time
      render()
      if (ticks.includes(i)) {
        frame(ticks.indexOf(i), sea.time)
        // The radial pulse splits. Track only the branch travelling
        // between the source and the wall, excluding its outgoing twin.
        const h = profile(15.8),
          peak = Math.max(...h.slice(0, Math.ceil((h.length * 1.58) / 4.25)))
        samples.push([i, (4.25 * h.indexOf(peak)) / h.length, peak, Math.max(...profile(15.8, 3))])
        // Overlay the measured GPU cross-section, fixed scale in metres.
        const j = ticks.indexOf(i),
          x = (j % 3) * 640,
          y = Math.floor(j / 3) * 360
        ctx.fillStyle = 'rgba(3,14,21,.82)'
        ctx.fillRect(x + 139, y + 273, 484, 68)
        ctx.fillStyle = '#adc4c9'
        ctx.fillText('wall', x + 149, y + 317)
        ctx.fillRect(x + 203, y + 278, 2, 54)
        ctx.fillRect(x + 205, y + 314, 396, 1)
        ctx.beginPath()
        for (let k = 0; k < h.length * 0.43; k++)
          ctx.lineTo(x + 205 + (k * 396) / (h.length * 0.43), y + 314 - h[k] * 178)
        ctx.strokeStyle = '#92f3ec'
        ctx.lineWidth = 2
        ctx.stroke()
      }
      if (i === 14 || i === 300) samples.push({ energy: c.energy() })
    }
    const [early, late] = samples.filter((x) => x.energy != null)
    const peaks = samples.filter(Array.isArray)
    if (!(early.energy > 0 && late.energy < early.energy * 0.08))
      throw Error('Undamped ' + JSON.stringify(samples))
    if (!(
      peaks[0][1] > peaks[1][1] &&
      Math.min(peaks[2][1], peaks[3][1]) < 0.25 &&
      peaks[5][1] > peaks[4][1] &&
      peaks[5][2] > 0.002
    ))
      throw Error('No echo ' + JSON.stringify(samples))
    shots.pulse = sheet.toDataURL('image/webp', 0.96)
  } else if (n === 3) {
    view(-2.4, 20.5, 0.81, -0.84, -0.24)
    const raft = c.room.blocks.find((b) => b.type === 'raft')
    const ticks = [0, 16, 33, 48, 70, 99]
    for (let i = 0; i <= 99; i++) {
      if (i === 1) sea.impact(-1.32, 21.82, 5.6)
      if (i) waterStep()
      render()
      if (ticks.includes(i)) {
        frame(ticks.indexOf(i), sea.time)
        samples.push([sea.time, raft.y, raft.roll])
      }
    }
    if (Math.max(...samples.map((a) => Math.abs(a[2]))) < 0.002) throw Error('No roll')
    shots.raft = sheet.toDataURL('image/webp', 0.96)
  } else if (n === 2) {
    const keys = new Set(['KeyW'])
    Object.assign(p, { x: 1.7, s: 1.9, y: 0.5, yaw: -Math.PI / 2, pitch: -0.45 })
    const ticks = [1, 10, 18, 31, 44, 64]
    let age = -1
    for (let i = 0; i < 120; i++) {
      c.simulate(keys)
      c.simulate(keys)
      if (p.swimming) age++
      const save = { x: p.x, s: p.s, y: p.y, yaw: p.yaw, pitch: p.pitch }
      view(4.72, 4.7, 1.13, 2.65, -0.29)
      render()
      if (ticks.includes(age)) frame(ticks.indexOf(age), age / 60)
      Object.assign(p, save)
      if (age === 64) break
    }
    if (age !== 64) throw Error('No fall')
    shots.impact = sheet.toDataURL('image/webp', 0.96)
  } else {
    view(-4.12, 12.16, 1.14, 1.95, -0.42)
    const ticks = [600, 736, 825, 898, 975, 1079]
    let next = 0
    for (let i = 0; i <= 1079; i++) {
      p.phase = -61
      p.stare = i / 180
      waterStep()
      if (i < 590 && i % 6) continue
      render()
      if (ticks.includes(i)) {
        frame(ticks.indexOf(i), p.time)
        samples.push([p.time, Math.max(...sea.h), Math.max(...sea.v), sea.burstId])
      }
      if (mode === 'movie' && i >= 600 + Math.floor((next * 60) / 24)) {
        output.drawImage(canvas, 0, 0, 1280, 720)
        shots['frame-' + String(next++).padStart(3, '0')] = film.toDataURL('image/webp', 0.91)
      }
    }
    if (!sea.burstId || Math.max(...samples.map((a) => a[1])) < 0.25)
      throw Error('No breaking surge')
    shots.rise = sheet.toDataURL('image/webp', 0.96)
  }
  return { shots, samples }
}
