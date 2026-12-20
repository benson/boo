// WORLD_LOCK=1 node tools/playthrough.mjs. No game or OS input.
// Under pure rotation every pixel is a ray. Compare real raster patches
// after mapping those rays into the second view, before lens distortion.
export function lock() {
  const { p, room, camera, render, renderer } = window.check
  if (room.n !== 2) throw Error('World lock probe uses the authored Lap Pool crossing')
  const { T, hdr, water } = window.probe
  const { body, hit, shadow, origins } = window.animal()
  const shots = {}
  Object.assign(p, { s: 25, x: 0.4, time: 40, phase: 0, pitch: -1, yaw: 0, crossing: 0, stare: 0 })
  const strip = document.createElement('canvas')
  strip.width = 2400
  strip.height = 450
  const ctx = strip.getContext('2d')
  function turn(yaw) {
    p.yaw = yaw
    render()
  }
  ;[-0.5, 0, 0.5].forEach((yaw, i) => {
    turn(yaw)
    ctx.drawImage(renderer.domElement, i * 800, 0, 800, 450)
  })
  shots.yaw = strip.toDataURL('image/webp', 0.97)
  const { width: w, height: h } = hdr
  const point = (x, y, c) => new T.Vector3((x * 2) / w - 1, (y * 2) / h - 1, 0.5).unproject(c)
  const project = (v, c) => {
    const q = v.clone().project(c)
    return new T.Vector2(((q.x + 1) * w) / 2, ((q.y + 1) * h) / 2)
  }
  function frame(yaw) {
    turn(yaw)
    const image = new Uint16Array(w * h * 4)
    renderer.readRenderTargetPixels(hdr, 0, 0, w, h, image)
    return { c: camera.clone(), image }
  }
  const read = (f, x, y, k) =>
    T.DataUtils.fromHalfFloat(f.image[(Math.floor(y) * w + Math.floor(x)) * 4 + k])
  // Locate the match independently in a neighbourhood of the prediction.
  // Reject flat images and require an advantage over a stationary patch.
  function track(a, b, v, k, radius = 52) {
    const u = project(v, a.c),
      goal = project(v, b.c)
    // Keep the angular size fixed as render scale changes, so nearby
    // foreground geometry cannot enter the patch on lower tiers.
    radius = Math.round((radius * w) / 1920)
    const patch = []
    for (let y = Math.floor(u.y) - radius; y <= u.y + radius; y += 3)
      for (let x = Math.floor(u.x) - radius; x <= u.x + radius; x += 3) {
        const dest = project(point(x + 0.5, y + 0.5, a.c), b.c)
        patch.push([dest.x, dest.y, read(a, x, y, k), x, y])
      }
    function cost(dx, dy, locked = false) {
      let sum = 0
      for (const [x, y, t, i, j] of patch) {
        const value = locked ? read(b, i, j, k) : read(b, x + dx, y + dy, k)
        sum += Math.abs(value - t)
      }
      return sum / patch.length
    }
    let best = Infinity,
      shift
    for (let i = -10; i <= 10; i++)
      for (let j = -10; j <= 10; j++) {
        const err = cost(i, j)
        if (err < best) {
          best = err
          shift = [i, j]
        }
      }
    return {
      expected: goal.sub(u).toArray().map(Math.round),
      error: shift,
      residual: Math.round((100 * best) / cost(0, 0, true)),
    }
  }
  // Check the normal composited picture too, before isolating layers.
  const plain = frame(0)
  const composite = track(plain, frame(0.5), point(w * 0.64, h * 0.52, plain.c), 1)
  // Track the iris in the normal composite as well as the distant shelf.
  // The rise no longer pulls the eye under the viewer. Observe the
  // exposed iris between the lane ropes, as in the timed approach.
  Object.assign(p, { stare: 1.65, s: 35, x: 1.85, pitch: -1.41 })
  const near = frame(0)
  // Project a point on the rotating globe, 1.79 m from the pupil axis.
  const globe = body
    .getObjectsByProperty('isMesh', true)
    .find((o) => o.material.uniforms.ocular.value)
  const attitude = globe.material.uniforms.pupil.value
  const landmark = new T.Vector3(1.6, 0.8, Math.sqrt(144 - 1.6 ** 2 - 0.8 ** 2))
  body.localToWorld(landmark.applyQuaternion(attitude))
  const [ox, oz] = origins[room.n]
  landmark.sub(new T.Vector3(ox, 0, oz))
  // The pupil sits near the yaw axis. Turn farther to keep the
  // displacement above 80 pixels even on the smallest render target.
  const iris = track(near, frame(1.35), landmark, 1, 32)
  Object.assign(p, { stare: 0, s: 25, x: 0.4, pitch: -1 })
  // Isolate the actual caustic contribution in red, shafts in green,
  // diffuse skin in blue and obstruction depth in alpha.
  body.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    m.fragmentShader = m.fragmentShader.replace(
      'vec4(film,max(1.,600.-d))',
      'vec4(caustic,ocular?spec:0.,film.b,max(1.,600.-d))',
    )
    if (!m.fragmentShader.includes('vec4(caustic,ocular?spec:0.,film.b,'))
      throw Error('Missing hide output')
    m.needsUpdate = true
  })
  const m = water.material
  const original = m.fragmentShader
  m.fragmentShader = original.replace(
    /gl_FragColor=vec4\(mix\(pool,.*;/,
    'gl_FragColor=vec4(form.r,shafts.g,form.b,hit);',
  )
  m.needsUpdate = true
  if (m.fragmentShader === original) throw Error('Missing water output')
  const a = frame(0)
  const depths = new Uint16Array(4)
  renderer.readRenderTargetPixels(
    hit,
    Math.floor(0.54 * hit.width),
    Math.floor(0.59 * hit.height),
    1,
    1,
    depths,
  )
  const d = 600 - T.DataUtils.fromHalfFloat(depths[3])
  const world = point(0.54 * w, 0.59 * h, a.c)
    .sub(a.c.position)
    .normalize()
    .multiplyScalar(d)
    .add(a.c.position)
  const [x, z] = origins[room.n]
  const origin = new T.Vector3(x, 0, z)
  const local = body.worldToLocal(world.clone().add(origin))
  const before = new Uint16Array(shadow.width * shadow.height)
  renderer.readRenderTargetPixels(shadow, 0, 0, shadow.width, shadow.height, before)
  const b = frame(0.5)
  const after = new Uint16Array(before.length)
  renderer.readRenderTargetPixels(shadow, 0, 0, shadow.width, shadow.height, after)
  const shadowStable = before.some((t) => t !== before[0]) && before.every((t, i) => t === after[i])
  const moved = body.localToWorld(local).sub(origin).distanceTo(world)
  // This near-contour ray used to differ by ~47 m across yaws on Low.
  const sampleDepth = (frame) => {
    const pixel = project(new T.Vector3(4.5, -4, -29), frame.c)
    return read(frame, pixel.x, pixel.y, 3)
  }
  const depthsAtRim = [sampleDepth(a), sampleDepth(b)]
  if (!(
    Math.abs(depthsAtRim[0] - depthsAtRim[1]) < 2 && depthsAtRim.every((d) => d > 12 && d < 65)
  ))
    throw Error('Inconsistent depth on the brow: ' + depthsAtRim)
  const report = {
    composite,
    iris,
    creature: track(a, b, world, 2, 44),
    caustic: track(a, b, world, 0, 44),
    shaft: track(a, b, new T.Vector3(4, -4, -29), 1),
    shaftRim: track(a, b, new T.Vector3(5, -4, -30), 1),
    shaftFar: track(a, b, new T.Vector3(4, -4, -31), 1),
    // Cover the contour at the shallower patrol depth. A narrow
    // patch on the smooth dome can slide along an iso-depth arc.
    edge: track(a, b, point(w * 0.64, h * 0.52, a.c), 3, 84),
  }
  // Use actual untonemapped glint, mote and reflected fixture light.
  // Choose a bright feature with enough clearance for the search on
  // both views, then apply the same ray reprojection as for the hide.
  function highlight(a, b, k, radius) {
    let peak = 0,
      best
    // Stay inside the area shared by the two planar captures. The rim
    // of each reflection transitions to the lower resolution room probe.
    const r = Math.round(k === 2 ? 0.14 * h : (w * radius) / 1920)
    const pad = k === 2 ? r : 2 * r
    // A mote can cover just one source pixel. Search every raster
    // sample so odd pixel centres are eligible at fractional scales.
    for (let y = r; y < h - r; y++)
      for (let x = r; x < w - r; x++) {
        const value = read(a, x, y, k)
        if (value <= peak || read(a, x, y, 3) !== 0) continue
        const pos = point(x + 0.5, y + 0.5, a.c)
        const q = project(pos, b.c)
        if (
          Math.hypot(q.x - x, q.y - y) < 100 ||
          q.x < pad ||
          q.y < pad ||
          q.x > w - pad ||
          q.y > h - pad
        )
          continue
        peak = value
        best = pos
      }
    if (!best) throw Error('No measurable highlight in channel ' + k + ' at radius ' + radius)
    // Integrate a small pixel footprint before matching. A subpixel
    // mote can straddle two raster samples in just one of the views.
    function filtered(f) {
      const image = new Uint16Array(f.image.length)
      const uv = project(best, f.c)
      const margin = Math.ceil((2 * radius * w) / 1920) + 12
      // Tent-like separable footprint across the 3 px sampling stride.
      const kernel = [1, 4, 10, 16, 19, 16, 10, 4, 1]
      const weight = kernel.reduce((sum, w) => sum + w, 0) ** 2
      for (let j = -margin; j <= margin; j++)
        for (let i = -margin; i <= margin; i++) {
          const x = Math.floor(uv.x) + i,
            y = Math.floor(uv.y) + j
          let sum = 0
          if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) continue
          for (let v = -4; v <= 4; v++)
            for (let u = -4; u <= 4; u++)
              if (read(f, x + u, y + v, 3) === 0)
                sum += kernel[u + 4] * kernel[v + 4] * read(f, x + u, y + v, k)
          image[(y * w + x) * 4 + k] = T.DataUtils.toHalfFloat(sum / weight)
        }
      return { c: f.c, image }
    }
    return { ...track(filtered(a), filtered(b), best, k, radius), peak }
  }
  m.fragmentShader = original.replace(
    /gl_FragColor=vec4\(mix\(pool,.*;/,
    'gl_FragColor=vec4(motes,form.g,reflected.g,0.);',
  )
  m.needsUpdate = true
  const lights = frame(0),
    turned = frame(0.5)
  report.waterReflection = highlight(lights, turned, 2, 44)
  report.motes = highlight(lights, turned, 0, 64)
  // Look down under a light bank. Turn far enough to displace the
  // central fixture even on Low, which binds just three nearby lamps.
  Object.assign(p, { stare: 4.4, s: 38.64, x: 1.85, pitch: -1.45 })
  report.cornea = highlight(frame(0), frame(2.5), 1, 42)
  if (report.cornea.peak < 0.025)
    throw Error('No bright corneal reflection: ' + JSON.stringify(report.cornea))
  p.stare = 0
  m.fragmentShader = original
  m.needsUpdate = true
  // Freeze one real splash and difference out the room so that the
  // projected patch contains only the moving sheet and droplet glints.
  Object.assign(p, { x: 0.4, s: 25, pitch: -0.84 })
  // Straddle the impact so its two projected footprints have
  // comparable size, especially for subpixel droplets at low resolution.
  const aim = -Math.atan2(1.55 - p.x, 27.4 - p.s)
  const left = aim - 0.24,
    right = aim + 0.24
  const still = [frame(left), frame(right)]
  p.sea.splash(1.55, 27.4, 0.04, 3)
  p.sea.time += 0.19
  function flash(f, base) {
    for (let i = 0; i < f.image.length; i += 4) {
      f.image[i] = T.DataUtils.toHalfFloat(
        Math.abs(
          T.DataUtils.fromHalfFloat(f.image[i + 1]) - T.DataUtils.fromHalfFloat(base.image[i + 1]),
        ),
      )
      f.image[i + 3] = 0
    }
    return f
  }
  report.spray = highlight(flash(frame(left), still[0]), flash(frame(right), still[1]), 0, 72)
  p.sea.time += 1.3
  // Freeze a real authored peeker inside its peripheral exposure interval.
  Object.assign(p, { x: 0, s: -2, y: 0.5, pitch: 0 })
  const state = room.encounters,
    site = state.sites[0]
  Object.assign(site, { hand: false, start: p.time - 0.2, end: p.time + 0.2 })
  state.last = p.time
  state.direction.setScalar(0)
  state.active = site
  function peek(yaw) {
    const f = frame(yaw)
    if (!room.figures.Gaunt.visible) throw Error('Peeker outside peripheral window')
    const models = room.figures
    models.Gaunt.visible = models.Crook.visible = false
    room.figures = null
    const empty = frame(yaw)
    room.figures = models
    for (let i = 1; i < f.image.length; i += 4)
      f.image[i] = T.DataUtils.toHalfFloat(
        T.DataUtils.fromHalfFloat(f.image[i]) - T.DataUtils.fromHalfFloat(empty.image[i]),
      )
    return f
  }
  report.peeker = track(peek(0.44), peek(0.59), site.point, 1, 48)
  if (!(d > 1 && d < 300 && moved < 0.001 && shadowStable))
    throw Error(
      'Moving rig, missing surface or view-dependent shadow: ' +
        JSON.stringify({ d, moved, shadowStable }),
    )
  for (const [name, row] of Object.entries(report)) {
    if (!(Math.hypot(...row.expected) > 80 && Math.hypot(...row.error) <= 4 && row.residual < 25))
      throw Error(name + ' did not follow rotation: ' + JSON.stringify(report))
  }
  return { shots, report, world, shadowStable, depthsAtRim }
}
