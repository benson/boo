// Fixed Dry Room poses, absolute seconds after the door opens.
export async function ending({ mode }) {
  const { p, render, renderer } = window.check
  const timer = window.booPerf
  const shots = {}
  Object.assign(p, { s: 8.1, y: 0.5, x: 0, yaw: 0, pitch: -0.1 })
  const frame = (t) => {
    p.door = t
    p.time = t + 2
    if (t) p.sea.step()
    render()
  }
  // Advance from the first opening so the wet front, film and wake have
  // the same history as the room. Yield often enough to retire GPU copies.
  for (let i = 0; i < 480; i++) {
    frame(i / 60)
    if (!(i % 3)) await new Promise(requestAnimationFrame)
  }
  for (const [view, t, pitch, yaw] of [
    ['sea', 8, -0.45, 0],
    ['rise', 10.8, -0.1, 0],
    ['final', 13, -0.1, 0.32],
  ]) {
    p.pitch = pitch
    p.yaw = yaw
    for (let i = Math.round(p.door * 60) + 1; i <= t * 60; i++) {
      frame(i / 60)
      if (i < t * 60 && !(i % 3)) await new Promise(requestAnimationFrame)
    }
    shots[mode + '-' + view] = renderer.domElement.toDataURL('image/webp', 0.97)
  }
  // Separate readback and capture from the timed intervals.
  const probe = window.offshoreProbe()
  let samples, yawError, foam
  if (probe) {
    const { fields, hit, eye, T } = probe
    const {
      spectrum,
      resolution: n,
      lengths,
      reverse,
    } = await import(new URL('src/sea-state.js', location.href))
    const initial = spectrum()
    const { fromHalfFloat } = window.check.DataUtils
    const pixels = new Uint16Array(n * n * 3 * 4)
    renderer.readRenderTargetPixels(fields.waves.value.renderTarget, 0, 0, n, n * 3, pixels)
    // Compare the two complex transforms against a direct sum of the
    // original travelling modes, including horizontal displacements.
    samples = []
    for (let b = 0; b < 3; b++) {
      let worst = 0
      for (const [x, z] of [
        [0, 0],
        [31, 65],
        [n - 1, 4],
        [72, 90],
      ]) {
        const expected = [0, 0, 0]
        for (let i = -n / 2; i < n / 2; i++) {
          for (let j = -n / 2; j < n / 2; j++) {
            const slot = 4 * ((b * n + reverse(j)) * n + reverse(i))
            const a = initial[slot],
              c = initial[slot + 1]
            if (!a && !c) continue
            const r = Math.hypot(i, j)
            const phase =
              (2 * Math.PI * (i * x + j * z)) / n -
              p.time * Math.sqrt((9.81 * 2 * Math.PI * r) / lengths[b])
            expected[0] += 2 * (a * Math.cos(phase) - c * Math.sin(phase))
            const shift = (-3.1 * (a * Math.sin(phase) + c * Math.cos(phase))) / r
            expected[1] += i * shift
            expected[2] += j * shift
          }
        }
        for (let k = 0; k < 3; k++)
          worst = Math.max(
            worst,
            Math.abs(expected[k] - fromHalfFloat(pixels[4 * ((b * n + z) * n + x) + k])),
          )
      }
      if (!(worst < [0.002, 0.0005, 0.0001][b])) throw Error('FFT mismatch ' + [b, worst])
      samples.push(worst)
    }
    foam = [0, 1, 2].map((band) => {
      renderer.readRenderTargetPixels(fields.low.value.renderTarget, 0, 0, n, n, pixels, 0, band)
      let sum = 0
      for (let j = 3; j < 4 * n * n; j += 4) sum += fromHalfFloat(pixels[j])
      return sum / (n * n)
    })
    if (!(foam[0] > 0 && foam[1] > 0 && foam[2] === 0 && foam[0] + foam[1] < 0.05))
      throw Error('Unexpected breaking coverage ' + foam)

    // Compare linear green radiance for matching rays at a frozen time.
    // A screen-fixed normal pattern would favour the unshifted comparison.
    const w = hit.width,
      h = hit.height
    const capture = () => {
      const rgb = new Uint16Array(w * h * 4)
      renderer.readRenderTargetPixels(hit, 0, 0, w, h, rgb)
      return (x, y) => fromHalfFloat(rgb[4 * (Math.round(y) * w + Math.round(x)) + 1])
    }
    const a = capture()
    const first = eye.clone()
    p.yaw -= 0.18
    render()
    const b = capture()
    let same = 0,
      shifted = 0
    const ray = new T.Vector3()
    for (let y = Math.floor(h * 0.08); y < h * 0.29; y += 3)
      for (let x = Math.floor(w * 0.35); x < w * 0.65; x += 3) {
        ray
          .set((2 * (x + 0.5)) / w - 1, (2 * (y + 0.5)) / h - 1, 0.5)
          .unproject(first)
          .project(eye)
        const u = ((ray.x + 1) * w) / 2 - 0.5,
          v = ((ray.y + 1) * h) / 2 - 0.5
        same += Math.abs(a(x, y) - b(x, y))
        shifted += Math.abs(a(x, y) - b(u, v))
      }
    yawError = shifted / same
    if (!(yawError < 0.7)) throw Error('Offshore parallax ' + yawError)
    p.yaw += 0.18
  }
  for (let i = 1; i <= 30; i++) {
    frame(13 + i / 60)
    await new Promise(requestAnimationFrame)
  }
  // Drain the backlogged timer queries from the accelerated capture.
  await new Promise((resolve) => setTimeout(resolve, 200))
  timer.report()
  timer.reset()
  for (let i = 1; i <= 100; i++) {
    frame(13.5 + i / 60)
    await new Promise(requestAnimationFrame)
  }
  for (let i = 0; i < 360 && timer.report().frames < 100; i++)
    await new Promise(requestAnimationFrame)
  const { gpu, calls, frames, triangles, time } = timer.report()
  const error = renderer.getContext().getError()
  if (frames < 95) throw Error('Too few timer samples ' + frames)
  return {
    shots,
    samples,
    yawError,
    foam,
    error,
    frames,
    calls,
    triangles,
    gpu,
    time,
    dispatches: p.sea.zones?.stats.submits,
  }
}
