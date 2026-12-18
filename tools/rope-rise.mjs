// ROPE_RISE=1 STUDY_MODE=rope|rise|metrics|exchange node tools/playthrough.mjs 2
// 60 Hz physics, optional 24 fps clips. Never synthesize browser input.
export function ropeRise({ mode }) {
  const c = window.check,
    { p, room, renderer, render, field, DataUtils } = c,
    sea = p.sea
  // Exercise both directions of the optional zone boundary with a
  // balanced transfer and a face impulse. No particle solver required.
  if (mode === 'exchange') {
    sea.isolated = true
    let count = 0,
      patch,
      offset,
      shape
    sea.exchange = ({ height, faces, depth, spacing, dt }) => {
      const { width, height: rows } = height.image
      if (
        !faces ||
        !(spacing.x > 0 && spacing.y > 0 && Math.abs(depth - 0.612) < 0.001 && dt === 1 / 120)
      )
        throw Error('Incomplete coupling state')
      if (++count === 1) return null
      shape = [width, rows]
      const values = new Float32Array(4 * width * rows)
      offset = 4 * (Math.floor(0.18 * width) + width * Math.floor(rows * 0.25))
      values[offset] = 0.02
      values[offset + 4] = -0.02
      values[offset + 1] = 0.06
      patch = new c.DataTexture(values, width, rows, c.RGBAFormat, c.FloatType)
      patch.needsUpdate = true
      return patch
    }
    sea.step()
    render()
    const [w] = shape
    const k = offset / 4
    const bytes = new Uint16Array(8)
    const read = (attachment) => {
      renderer.readRenderTargetPixels(
        field.heights.value.renderTarget,
        k % w,
        Math.floor(k / w),
        2,
        1,
        bytes,
        0,
        attachment,
      )
      return [DataUtils.fromHalfFloat(bytes[0]), DataUtils.fromHalfFloat(bytes[4])]
    }
    const [h1, h2] = read(0),
      [du] = read(1)
    patch.dispose()
    delete sea.exchange
    if (count !== 2 || Math.abs(h1 + h2) > 0.0001 || h1 < 0.005 || Math.abs(du - 0.06) > 0.001)
      throw Error('Flux mismatch ' + [count, h1, h2, du])
    return { shots: {}, count, h1, h2, du }
  }
  const rope = mode?.startsWith('rope'),
    movie = mode === 'rope' || mode === 'rise'
  const name = rope ? 'rope' : 'rise',
    shots = {},
    samples = []
  const canvas = renderer.domElement
  const make = (w, h) => {
    const el = document.createElement('canvas')
    el.width = w
    el.height = h
    return el.getContext('2d')
  }
  const strip = make(1920, 720),
    film = make(1280, 720)
  const forward = new Set(['KeyW']),
    idle = new Set()
  const line = room.blocks.find((b) => b.floats && b.s === 8 && Math.abs(b.x) < 1)
  Object.assign(
    p,
    rope
      ? { s: 3.47, x: line.x, y: 0.5, pitch: -0.5 }
      : { s: 33.86, x: -0.87, y: 0.5, pitch: -0.84, yaw: -0.995, crossing: 13.2 },
  )
  const observer = Object.create(p)
  if (rope) Object.assign(observer, { s: 6.6, x: line.x + 2.35, y: -0.7, yaw: 1.06, pitch: -0.29 })
  const indices = rope ? [12, 62, 77, 85, 102, 147] : [180, 480, 720, 840, 1004, 1138]
  const start = rope ? 0 : 540,
    end = rope ? 240 : 1140
  let frame = 0,
    peak = 0,
    wall = 0,
    current = 0,
    peakBefore = 0,
    outward = 0,
    inward = 0,
    ropeLift = 0,
    under,
    up = 0,
    firstWet,
    returned = 0
  let t0 = 0,
    cost = 0,
    frames = 0
  for (let i = 0; i < end; i++) {
    if (rope) {
      const keys = p.s < 7.94 ? forward : idle
      c.simulate(keys)
      c.simulate(keys)
      if (p.swimming) under ??= i
    } else {
      c.advancePatrol(p, 2, 1 / 60)
      c.stare(p, 1, 1 / 60, 2)
      c.waterStep()
    }
    if (!movie && i % 4 && !indices.includes(i)) continue
    if (i < start - 30 && i % 6) continue
    t0 = performance.now()
    render(rope ? observer : p)
    if (i >= start) {
      cost += performance.now() - t0
      frames++
    }
    const j = indices.indexOf(i)
    if (j >= 0) {
      const x = (j % 3) * 640,
        y = j < 3 ? 0 : 360
      strip.drawImage(canvas, x, y, 640, 360)
      strip.fillStyle = 'rgba(2,13,19,.78)'
      strip.fillRect(x + 18, y + 306, 116, 34)
      strip.fillStyle = '#defffb'
      strip.font = '18px monospace'
      strip.fillText((i / 60).toFixed(2) + ' s', x + 29, y + 329)
      if (rope) samples.push({ i, y: line.y, feet: p.y, s: p.s, swim: p.swimming })
      else {
        const rt = field.film.value.renderTarget
        const data = new Uint16Array(4)
        const k = Math.floor((rt.width * 12.8) / 17.6),
          l = Math.floor((rt.height * 38) / room.length)
        renderer.readRenderTargetPixels(rt, k, l, 1, 1, data)
        // At emergence measure the donor flux back to the water around
        // the crown, not just the residual film at a single pixel.
        if (i >= 840) {
          const pixels = new Uint16Array(4 * rt.width * 256)
          renderer.readRenderTargetPixels(rt, 0, l - 128, rt.width, 256, pixels)
          for (let j = 0; j < pixels.length; j += 4)
            returned +=
              DataUtils.fromHalfFloat(pixels[j]) * field.stepSize.value.x * field.stepSize.value.y
        }
        samples.push({
          i,
          peak,
          wall,
          current,
          h: sea.sample(4, 38),
          ...Object.fromEntries(
            ['source', 'film', 'y', 'v'].map((a, k) => [a, DataUtils.fromHalfFloat(data[k])]),
          ),
        })
      }
    }
    if (!rope) {
      for (let k = 0; k < sea.h.length; k++) {
        const x = k % sea.nx,
          s = (Math.floor(k / sea.nx) + 0.5) * sea.ds
        if (s < 28 || s > 48) continue
        peak = Math.max(peak, sea.h[k])
        if (i < 900) peakBefore = peak
        if (x === sea.nx - 1 || x === 0) wall = Math.max(wall, sea.h[k])
        const X = sea.d.left + (x + 0.5) * sea.dx - 4,
          S = s - 38
        const r = Math.hypot(X, S)
        if (r > 2 && r < 7) {
          const speed = (sea.u[k] * X + sea.w[k] * S) / r
          outward = Math.max(outward, speed)
          inward = Math.min(inward, speed)
        }
        current = Math.max(current, Math.hypot(sea.u[k], sea.w[k]))
      }
      for (const cable of sea.cables)
        if (cable.s === 38) for (const f of cable.floats) ropeLift = Math.max(ropeLift, f.y)
      up = Math.max(up, sea.sample(4, 38))
      if (sea.sample(8.7, 38) > 0.1) firstWet ??= i / 60
    }
    if (movie && i === start + Math.floor((frame * 60) / 24)) {
      film.drawImage(canvas, 0, 0, 1280, 720)
      shots[name + '-' + String(frame++).padStart(3, '0')] = film.canvas.toDataURL(
        'image/webp',
        0.94,
      )
    }
  }
  shots[name] = strip.canvas.toDataURL('image/webp', 0.97)
  const report = {
    samples,
    peak,
    wall,
    current,
    firstWet,
    outward,
    inward,
    ropeLift,
    peakBefore,
    up,
    returned,
    bursts: sea.burstId,
    under,
    ms: cost / frames,
  }
  if (rope && (!under || under < 63 || under > 140 || line.y < 0.18))
    throw Error(JSON.stringify(report))
  if (!rope) {
    const [early, swell, , before, , last] = samples
    if (!(
      early.h < 0.08 &&
      swell.h > 0.4 &&
      before.h > 0.1 &&
      up > 0.85 &&
      wall > 0.6 &&
      firstWet < 17 &&
      outward > 0.2 &&
      inward < -0.1 &&
      last.y > last.h &&
      // Saturation is no longer fixed at 4 mm. Rising skin entrains
      // 1 + 3*v film units before the exposed sheet starts draining.
      last.film < 1 + 3 * last.v &&
      returned > 0 &&
      last.film > 0 &&
      ropeLift > 0.6 &&
      sea.burstId > 0
    ))
      throw Error('Missing displacement or runoff ' + JSON.stringify(report))
  }
  return { shots, ...report }
}
