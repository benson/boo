export async function audit({ n, mode = 'rest' }) {
  const { p, renderer, render, waterStep, camera } = window.check,
    shots = {}
  const { T } = window.probe
  Object.assign(p, { x: 0.27, s: -2.17, yaw: -0.115, pitch: -0.325, phase: 0 })
  if (mode === 'movie') {
    Object.assign(p, { s: 9, x: 2, y: 0.48, pitch: -0.32, yaw: -0.54, phase: 0 })
    const c = document.createElement('canvas'),
      ctx = c.getContext('2d')
    c.width = 1280
    c.height = 720
    for (let i = 0; i < 600; i++) {
      waterStep()
      render()
      if (i % 5 === 0 || i % 5 === 2) {
        ctx.drawImage(renderer.domElement, 0, 0, c.width, c.height)
        shots['rest-' + String(Math.round(i * 0.4)).padStart(3, '0')] = c.toDataURL(
          'image/webp',
          0.93,
        )
      }
      if (p.sea.zones?.busy) await p.sea.zones.pending
    }
    return { shots }
  }
  if (mode !== 'stripe') {
    const sea = p.sea,
      moving = mode === 'moving'
    Object.assign(p, {
      s: n === 1 ? 12 : n === 8 ? 16 : 18,
      x: 1.25,
      y: 0,
      pitch: -0.46,
      yaw: -0.22,
    })
    if (mode === 'rest') sea.waveMachine = false
    if (!(await window.check.mpmReady)) throw Error('WebGPU required for the parcel check')
    render()
    // Inspect every native cell too. The buoyancy readback averages 16 taps
    // per hull sample and could conceal a single pixel jumping up and down.
    const grid = window.check.field.heights.value.renderTarget
    const raw = new Uint16Array(grid.width * grid.height * 4)
    let nativePeak = 0
    const rows = []
    let energy = 0,
      peak = 0,
      div = 0,
      at,
      height = 0
    const { h, v, u, w, dx, ds, nx } = sea
    // Under a fixed submerged slab the sampled interface is its underside.
    // Measure free-surface excursions relative to the initial wetted geometry.
    let initial
    for (let i = 1; i <= (mode === 'rest' ? 3600 : 180); i++) {
      waterStep()
      window.probe.stepWater(p, n, moving)
      if (sea.zones?.busy) await sea.zones.pending
      const current = window.check.field.heights.value.renderTarget
      renderer.readRenderTargetPixels(current, 0, 0, current.width, current.height, raw)
      for (let k = 1; k < raw.length; k += 4) nativePeak = Math.max(nativePeak, raw[k] & 0x7fff)
      initial ??= h.slice()
      let sum = 0
      for (let k = 0; k < h.length; k++) {
        const z = Math.abs(v[k])
        if (z > peak) {
          peak = z
          at = [
            i,
            sea.d.left + ((k % nx) + 0.5) * dx,
            (Math.floor(k / nx) + 0.5) * ds,
            h[k],
            sea.bed[k],
          ]
        }
        const eta = h[k] - Math.min(0, initial[k])
        sum += 9.81 * eta ** 2 + 0.612 * (u[k] ** 2 + w[k] ** 2)
        if (k >= nx && k % nx)
          div = Math.max(div, Math.abs((u[k] - u[k - 1]) / dx + (w[k] - w[k - nx]) / ds))
        height = Math.max(height, Math.abs(eta))
      }
      energy = Math.max(energy, sum / h.length / 2)
      if (i % 60 === 0)
        rows.push(
          [i / 60, sum / h.length / 2, div, peak, sea.zones?.stats.converted ?? 0].map(
            (x) => +x.toPrecision(5),
          ),
        )
    }
    const exchanges = sea.zones?.stats.converted
    const dispatches = sea.zones?.stats.submits
    // Magnitudes sort as unsigned half floats, including infinities/NaNs.
    const native = T.DataUtils.fromHalfFloat(nativePeak)
    if (
      mode === 'rest' &&
      !(
        exchanges === 0 &&
        dispatches === 0 &&
        native < 0.42 &&
        peak < 0.4 &&
        energy < 0.001 &&
        div < 1 &&
        height < 0.06
      )
    )
      throw Error(
        'Unstable idle water ' +
          JSON.stringify({ n, energy, peak, div, height, at, exchanges, dispatches, native }),
      )
    // The powered Wave Pool is an intentional breaker. A distant patrol
    // in the other rooms must not launch a patch or a spray plume.
    if (moving && n !== 10 && !(exchanges === 0 && peak < 0.42 && native < 0.6))
      throw Error(
        'Deep motion reached the surface as a jet ' +
          JSON.stringify({ n, exchanges, peak, native }),
      )
    return { shots, energy, peak, div, height, at, exchanges, dispatches, native, rows }
  }
  const c = document.createElement('canvas'),
    ctx = c.getContext('2d', { willReadFrequently: true })
  c.width = 960
  c.height = 540
  let last,
    worst = 1,
    flicker = 0
  for (let i = 0; i < 100; i++) {
    p.s = -2.17 + 0.18 * Math.sin(i * 0.09)
    p.yaw = -0.115 + 0.03 * Math.sin(i * 0.15)
    waterStep()
    render()
    // Frame 18 is the darkest frame on the original room mesh.
    if (i === 0 || i === 18) shots['stripe' + i] = renderer.domElement.toDataURL('image/webp', 0.98)
    ctx.drawImage(renderer.domElement, 0, 0, c.width, c.height)
    const data = ctx.getImageData(0, 0, c.width, c.height).data
    function y(x, z) {
      const q = new T.Vector3(x, 0.5, z).project(camera)
      const a = Math.floor((1 + q.x) * 480),
        b = Math.floor((1 - q.y) * 270)
      let v = 0
      for (let j = -2; j <= 2; j++)
        for (let k = -2; k <= 2; k++) v += data[4 * ((b + j) * 960 + a + k) + 1]
      return v / 25
    }
    let mid = 0,
      side = 0
    for (let k = -10; k <= 10; k++) {
      mid += y(k * 0.11, 0)
      side += (y(k * 0.11, 0.24) + y(k * 0.11, -0.24)) * 0.5
    }
    worst = Math.min(worst, mid / side)
    if (last) flicker = Math.max(flicker, Math.abs(last - mid / 21))
    last = mid / 21
  }
  if (!(worst > 0.6 && flicker < 6)) throw Error('Dry threshold flicker ' + [worst, flicker])
  return { shots, worst, flicker }
}
