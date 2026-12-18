// DEEP=1 STUDY_MODE=deck|above|profile|metrics|open|nop|open-nop node tools/playthrough.mjs 2
// Same approach for each control. Read the long mode directly over the
// 20 m Lap Pool bay. Samples contain the frame, centre, wall, deck level,
// bed, extrema, integrated elevation, deepest sheet, sheet volume,
// stagnation head, coupled volume, geometric sweep, breach volume and
// interior sheet depth. Metres and cubic metres, rest surface = 0.
export function swell({ mode = 'metrics' }) {
  const c = window.check,
    { p, renderer, render } = c,
    sea = p.sea,
    shots = {},
    samples = []
  Object.assign(p, { s: 33.86, x: 0.41, y: 0.5, pitch: -0.63, yaw: -0.68, crossing: 13.2 })
  const above = Object.assign(Object.create(p), { x: 3.96, s: 38, y: 2.5, pitch: -1.56, yaw: 0 })
  sea.pressure = mode.includes('nop') ? 0 : 1
  sea.confined = !mode.includes('open')
  if (mode === 'above') Object.assign(above, { x: 3.24, s: 35.55, pitch: -1.47 })
  if (mode === 'deck') Object.assign(p, { x: 0.52, s: 33.45, yaw: -0.91, pitch: -0.6 })
  const profile = mode === 'profile'
  const movie = ['deck', 'above'].includes(mode),
    canvas = renderer.domElement
  const film = document.createElement('canvas')
  film.width = 1280
  film.height = 720
  const ctx = film.getContext('2d')
  let firstBed
  let frame = 0,
    peak = 0,
    wall = 0,
    ms = 0,
    count = 0
  for (let i = 0; i < 1140; i++) {
    const t = performance.now()
    c.advancePatrol(p, 2, 1 / 60)
    c.stare(p, 1, 1 / 60, 2)
    c.waterStep()
    if (i < 360 && i % 5) continue
    if (!profile && !movie && i % 3 && i !== 1139) continue
    render(mode === 'above' ? above : p)
    if (i >= 360) {
      ms += performance.now() - t
      count++
    }
    if (profile) continue
    if (i >= 360 && movie && i === 360 + Math.floor((frame * 60) / 24)) {
      ctx.drawImage(canvas, 0, 0, 1280, 720)
      shots[mode + '-' + String(frame++).padStart(3, '0')] = film.toDataURL('image/webp', 0.91)
    }
    if (!movie && [480, 540, 660, 720, 780, 840, 900, 1020, 1139].includes(i)) {
      shots['deck' + i] = canvas.toDataURL('image/webp', 0.96)
      render(above)
      shots['above' + i] = canvas.toDataURL('image/webp', 0.96)
    }
    peak = Math.max(peak, sea.sample(4, 38))
    wall = Math.max(wall, sea.sample(8.55, 38))
    if ((i % 60 === 0 || i === 1139) && sea.longMode) {
      const { state, dx, shape, top, L, pad } = sea.longMode
      const buf = new Float32Array(4 * state.width * state.height)
      renderer.readRenderTargetPixels(state, 0, 0, state.width, state.height, buf)
      const surface = new Float32Array(buf.length)
      renderer.readRenderTargetPixels(top, 0, 0, state.width, state.height, surface)
      firstBed ??= surface
      const column = (y) => (y >= -2 ? L + 2 + y : L * Math.exp((y + 2) / L))
      const sum = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      for (let j = 0; j < state.height; j++)
        for (let k = 0; k < state.width; k++) {
          const s = (j + 0.5) * dx.y - pad,
            x = (k + 0.5) * dx.x - pad - 8.8
          if (Math.abs(x) > 8.8 || s < 28 || s > 48) continue
          const a = j * state.width + k
          const q = buf[a * 4],
            bed = surface[a * 4] - 300,
            y0 = firstBed[a * 4] - 300,
            area = dx.x * dx.y
          sum[6] += (column(bed) - column(y0)) * area
          sum[7] += (bed - y0) * area
          sum[8] += Math.max(0, bed) * area
          if (Math.abs(x - 4) < 0.7 && Math.abs(s - 33) < 0.7)
            sum[9] = Math.max(sum[9], buf[a * 4 + 1])
          if (shape.image.data[a * 2 + 1] < 5) {
            sum[3] = Math.max(sum[3], buf[4 * a + 1])
            sum[4] += buf[4 * a + 1] * dx.x * dx.y
          } else {
            sum[0] = Math.max(sum[0], q)
            sum[1] = Math.min(sum[1], q)
            sum[2] += q * dx.x * dx.y
            sum[5] = Math.max(sum[5], Math.abs(buf[4 * a + 3]))
          }
        }
      samples.push([
        i,
        ...[
          sea.sample(4, 38),
          sea.sample(8.55, 38),
          sea.sample(4, 33),
          sea.sample(4, 38, sea.bed),
          ...sum,
        ].map((x) => +x.toFixed(3)),
      ])
    }
  }
  if (profile) return { shots, count, fps: (1000 * count) / ms }
  if (mode === 'metrics') {
    const at = (i) => samples.find((a) => a[0] === i)
    // Above-rest envelope at contact, early broad swell, overtopping,
    // return flow and the residual shallow film are separate checks.
    if (!(
      at(1139)[13] > 15 &&
      at(480)[1] > 0.45 &&
      at(840)[14] > 0.08 &&
      at(960)[2] < 0 &&
      at(1139)[14] > 0 &&
      at(1139)[14] < 0.02 &&
      wall < 2 &&
      peak < 1.7
    ))
      throw Error('Unexpected flood hydrograph ' + JSON.stringify(samples))
  }
  return { shots, samples, peak, wall, ms: ms / count }
}
