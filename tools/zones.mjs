// ZONES=1 node tools/playthrough.mjs records all four events.
// Set SEAM=1 for the HDR + reprojection check. For a timed breach use
// ZONES=1 PROFILE=1 QUALITY=high STUDY_MODE=breach node tools/playthrough.mjs 2.
// PROFILE=live paces the run and leaves the WebGPU queue asynchronous.
export async function zones({ n, mode, baseline, profile, fallback, seam }) {
  const c = window.check,
    { p, renderer, room, render, simulate, stare } = c,
    sea = p.sea
  const event = mode ?? (n === 1 ? 'wall' : 'rope')
  seam = seam && event === 'fall'
  const optics = event === 'optics'
  const breach = event === 'breach' || optics,
    fall = event === 'fall',
    rope = event === 'rope'
  const view = Object.create(p),
    go = new Set(['KeyW']),
    stop = new Set()
  if (rope) {
    const line = room.blocks.find((b) => b.floats && b.s === 8 && Math.abs(b.x) < 1)
    Object.assign(p, { s: 3.47, x: line.x, y: 0.5, pitch: -0.5 })
    Object.assign(view, { s: 7.35, x: line.x + 2.28, y: -0.82, yaw: 1.28, pitch: -0.31 })
  } else if (fall) {
    const l = room.access.ladders.find((l) => l.b.s < 0 && l.dx === 1),
      g = c.grip(l)
    Object.assign(p, { x: g.x - 0.7, s: g.s, y: l.b.y, yaw: -Math.PI / 2, pitch: -0.7 })
    Object.assign(view, { x: g.x + 2.8, s: g.s + 2.7, y: -0.45, yaw: 2.58, pitch: -0.37 })
  } else if (breach)
    Object.assign(p, { s: 33.45, x: 0.52, y: 0.5, pitch: -0.6, yaw: -0.91, crossing: 13.2 })
  else Object.assign(p, { x: -3.6, s: 26.7, y: -0.71, yaw: 1.55, pitch: -0.29 })
  const movie = document.createElement('canvas'),
    shots = {}
  movie.width = 1280
  movie.height = 720
  const ctx = movie.getContext('2d')
  const start = breach ? 720 : 0,
    end = breach ? 1140 : 240
  let frame = 0,
    continuity,
    visible = 0
  const differences = []
  let yawMatch
  // Compare the HDR buffers immediately before and after the fluid
  // composite. Locate the seam in metres, independently of its colour.
  function inspect() {
    const { T, hdr } = window.probe,
      { fluid, backdrop } = window.particleProbe
    const h = c.field.heights.value.renderTarget,
      { camera, DataUtils } = c
    function read(rt) {
      const data = new Uint16Array(rt.width * rt.height * 4)
      renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, data)
      return (x, y, k = 0) => DataUtils.fromHalfFloat(data[(y * rt.width + x) * 4 + k])
    }
    const surface = read(h),
      fluidAt = read(fluid),
      before = read(backdrop),
      after = read(hdr)
    const p = new T.Vector3(),
      surfacePoints = []
    for (let y = 0; y < fluid.height; y++)
      for (let x = 0; x < fluid.width; x++) {
        if (!fluidAt(x, y, 3)) continue
        const u = (x + 0.5) / fluid.width,
          v = (y + 0.5) / fluid.height
        p.set(2 * u - 1, 2 * v - 1, 0.5).applyMatrix4(camera.projectionMatrixInverse)
        p.multiplyScalar(-fluidAt(x, y) / p.z).applyMatrix4(camera.matrixWorld)
        const sx = ((p.x - sea.d.left) / (sea.d.right - sea.d.left)) * h.width - 0.5
        const sy = (-p.z / sea.d.length) * h.height - 0.5
        if (sx < 0 || sy < 0 || sx >= h.width - 1 || sy >= h.height - 1) continue
        const j = Math.floor(sy),
          i = Math.floor(sx)
        const row = (y) => T.MathUtils.lerp(surface(i, y), surface(i + 1, y), sx - i)
        const rise = p.y - T.MathUtils.lerp(row(j), row(j + 1), sy - j)
        const a = Math.floor(u * hdr.width),
          b = Math.floor(v * hdr.height)
        let diff = 0
        for (let k = 0; k < 3; k++) diff += Math.abs(before(a, b, k) - after(a, b, k)) / 3
        if (rise > 0.04 && diff > 0.008) {
          visible++
          if (!yawMatch && x % 4 === 0 && y % 4 === 0) surfacePoints.push(p.clone())
        }
        if (rise > 0 && rise < 0.006) differences.push(diff)
      }
    if (!yawMatch && surfacePoints.length > 100) {
      // Reproject the frozen free boundary into a second view. Do not
      // step physics, and restore the original view for capture.
      const yaw = view.yaw
      view.yaw += 0.24
      render(view)
      const turned = read(fluid)
      let matches = 0,
        total = 0
      for (const q of surfacePoints) {
        const z = -q.applyMatrix4(camera.matrixWorldInverse).z
        q.applyMatrix4(camera.projectionMatrix)
        if (Math.max(Math.abs(q.x), Math.abs(q.y)) > 0.96) continue
        const x = Math.floor((q.x + 1) * fluid.width * 0.5),
          y = Math.floor((q.y + 1) * fluid.height * 0.5)
        if (Math.abs(turned(x, y) - z) < 0.05) matches++
        total++
      }
      if (total > 50) yawMatch = matches / total
      view.yaw = yaw
      render(view)
    }
  }
  function checkSeam() {
    differences.sort((a, b) => a - b)
    const p95 = differences[Math.floor(0.95 * differences.length)]
    if (!(p95 < 0.035 && visible > 30 && differences.length > 15))
      throw Error('seam ' + [p95, visible, differences.length])
    if (!(yawMatch > 0.9)) throw Error('Particle reprojection ' + yawMatch)
    return { p95, visible, pixels: differences.length, yawMatch }
  }
  if (baseline || fallback) {
    if (await c.mpmReady) throw Error('Expected spray fallback')
  } else if (!(await c.mpmReady)) throw Error('No GPU')
  let startTime = 0,
    frames = 0
  for (let i = 0; i < end; i++) {
    if (rope || fall) {
      const keys = (rope ? p.s < 7.94 : i < 56) ? go : stop
      simulate(keys)
      simulate(keys)
      stare(p, 0, 1 / 60, n)
    } else {
      if (breach) {
        c.advancePatrol(p, 2, 1 / 60)
        stare(p, 1, 1 / 60, n)
      } else if (i === 18)
        for (let k = -4; k <= 4; k++) sea.impulse(-5.53, 26.67 + k * 0.32, 0.36, 4.6)
      c.waterStep()
    }
    const seconds = (i + 1) / 60
    const still = optics && [7, 12, 15].includes(seconds)
    if (i < start - 60 && i % 4 && !still) continue
    render(view)
    if (optics) {
      const shot = (tag, pose) => {
        render(Object.assign(Object.create(p), pose))
        shots[tag] = renderer.domElement.toDataURL('image/webp', 0.97)
      }
      if (still)
        shot('approach-' + String(seconds).padStart(2, '0'), {
          x: 1.85,
          s: 35,
          pitch: -1.34,
          yaw: -0.42,
        })
      if (i === 180) shot('deck', { s: 3.28, y: 0.5, x: -0.5, pitch: -0.37, yaw: 0.08 })
      if (i === 600)
        shot('underwater', {
          s: 34,
          x: 1,
          y: -1.98,
          swimming: true,
          stroke: 0,
          pitch: -0.95,
          yaw: -0.65,
        })
      if (i === 899) break
      if (sea.zones?.busy) await sea.zones.pending
      continue
    }
    if (seam && i >= 38 && i <= 94 && i % 4 === 0 && sea.zones?.visible) inspect()
    if (!profile && i === start + Math.floor((frame * 60) / 24)) {
      ctx.drawImage(renderer.domElement, 0, 0, 1280, 720)
      shots[event + '-' + String(frame++).padStart(3, '0')] = movie.toDataURL('image/webp', 0.91)
    }
    if (profile === 'live' && startTime) {
      // A nested setTimeout(0) adds a minimum delay even when the
      // deadline passed during rendering. Yield to GPU callbacks either
      // way, but only sleep when there is actually time left.
      const left = startTime + ((frames + 1) * 1000) / 60 - performance.now()
      if (left >= 4) await new Promise((resolve) => setTimeout(resolve, left))
      else await scheduler.yield()
    } else if (sea.zones?.busy) await sea.zones.pending
    if (profile) {
      if (i === start + 20) startTime = performance.now()
      else if (startTime) frames++
    }
  }
  if (sea.zones?.busy) await sea.zones.pending
  if (seam) continuity = checkSeam()
  if (!baseline && !fallback && !(sea.zones?.stats.max > 0)) throw Error('No live parcels')
  if (fallback && (!sea.burstId || sea.zones)) throw Error('Expected conventional spray')
  return {
    shots,
    event,
    frame,
    continuity,
    fps: profile ? (frames * 1000) / (performance.now() - startTime) : undefined,
    bursts: sea.burstId,
    swimming: p.swimming,
    stats: sea.zones?.stats,
  }
}
