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
  Object.assign(p, { stare: 4.4, s: 35, x: 1.85, pitch: -1.41 })
  const near = frame(0)
  // Project a point on the rotating globe, 4.2 m from the pupil axis.
  const globe = body
    .getObjectsByProperty('isMesh', true)
    .find((o) => o.material.uniforms.ocular.value)
  const attitude = globe.material.uniforms.pupil.value
  const landmark = new T.Vector3(3.7, 2, Math.sqrt(144 - 3.7 ** 2 - 2 ** 2))
  body.localToWorld(landmark.applyQuaternion(attitude))
  const [ox, oz] = origins[room.n]
  landmark.sub(new T.Vector3(ox, 0, oz))
  // The pupil sits near the yaw axis. Turn farther to keep the
  // displacement above 80 pixels even on the smallest render target.
  const iris = track(near, frame(0.8), landmark, 1, 32)
  Object.assign(p, { stare: 0, s: 25, x: 0.4, pitch: -1 })
  // Isolate the actual caustic contribution in red, shafts in green,
  // diffuse skin in blue and obstruction depth in alpha.
  body.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    m.fragmentShader = m.fragmentShader.replace(
      'mix(film*attenuation,water,smoothstep(70.,520.,d))',
      'vec3(caustic,0.,film.b)',
    )
    if (!m.fragmentShader.includes('vec3(caustic,0.,film.b)')) throw Error('Missing hide output')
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
    Math.abs(depthsAtRim[0] - depthsAtRim[1]) < 2 && depthsAtRim.every((d) => d > 100 && d < 200)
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
    edge: track(a, b, point(w * 0.64, h * 0.52, a.c), 3),
  }
  m.fragmentShader = original
  m.needsUpdate = true
  // Freeze a real authored peeker inside its peripheral exposure interval.
  Object.assign(p, { x: 0, s: 6.65, pitch: -0.5 })
  const state = room.encounters,
    site = state.sites[0]
  Object.assign(site, { start: p.time - 0.2, end: p.time + 0.2 })
  state.last = p.time
  state.active = site
  function peek(yaw) {
    const f = frame(yaw)
    if (!room.figures.Bather.visible) throw Error('Peeker outside peripheral window')
    const models = room.figures
    models.Bather.visible = false
    room.figures = null
    const empty = frame(yaw)
    room.figures = models
    for (let i = 1; i < f.image.length; i += 4)
      f.image[i] = T.DataUtils.toHalfFloat(
        T.DataUtils.fromHalfFloat(f.image[i]) - T.DataUtils.fromHalfFloat(empty.image[i]),
      )
    return f
  }
  report.peeker = track(peek(-0.14), peek(0.015), site.point, 1, 48)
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
