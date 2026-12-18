// TURNS=1 node tools/playthrough.mjs. Four normal frames followed by a
// linear-HDR comparison of the real water shader's volumetric contribution.
export function turns({ n }) {
  const { p, render, renderer, camera } = window.check
  const frame = renderer.domElement,
    strip = document.createElement('canvas')
  strip.width = 2560
  strip.height = 360
  const ctx = strip.getContext('2d')
  Object.assign(p, {
    x: n === 2 ? 0.36 : 0,
    s: n === 1 ? 3.6 : n === 2 ? 23 : 14.2,
    y: 0.5,
    pitch: -0.57,
    phase: 0,
    time: 0,
  })
  for (let i = 0; i < 4; i++) {
    p.yaw = -0.28 - i * 0.39
    render()
    ctx.drawImage(frame, i * 640, 0, 640, 360)
  }
  const shots = { turn: strip.toDataURL('image/webp', 0.96) }
  const { hdr, water, decode } = window.lightProbe
  const m = water.material
  const original = m.fragmentShader
  const line = /vec3 shafts=scatter\(wp,[^;]+;/
  if (!line.test(original)) throw Error('Missing water integration')
  m.fragmentShader = original.replace(line, '$& gl_FragColor=vec4(shafts,1.);return;')
  m.needsUpdate = true
  // Move the eye along the same optical ray and yaw separately. Projection
  // changes substantially but the entire underwater path stays identical.
  function sample(x, s, h, yaw) {
    Object.assign(p, { x: x - 0.32 * h, s: s - 0.36 * h, y: h - 1.65, pitch: -1.09, yaw })
    render()
    const ndc = camera.position.clone().set(x, 0, -s).project(camera)
    const u = Math.floor((0.5 + 0.5 * ndc.x) * hdr.width)
    const v = Math.floor((0.5 + 0.5 * ndc.y) * hdr.height)
    const pixels = new Uint16Array(36)
    renderer.readRenderTargetPixels(hdr, u - 1, v - 1, 3, 3, pixels)
    let value = 0
    for (let i = 1; i < 36; i += 4) value += decode(pixels[i]) / 9
    return { u, value: +value.toFixed(5) }
  }
  const sites = { 1: [8, 1.4, 2.48, 3.65], 2: [20.8, 4.9, 5.7, 6.8], 11: [16.2, 1.2, 2.1, 2.9] }
  const [s, ...xs] = sites[n]
  const samples = xs.map((x) => [sample(x, s, 2, -0.18), sample(x, s, 2.7, -1.44)])
  m.fragmentShader = original
  m.needsUpdate = true
  const values = samples.map(([a]) => a.value)
  if (
    Math.max(...values) - Math.min(...values) < 0.006 ||
    samples.some(
      ([a, b]) =>
        !(
          Math.abs(a.u - b.u) > hdr.width * 0.15 &&
          Math.abs(a.value - b.value) < 0.002 &&
          a.value > 0
        ),
    )
  )
    throw Error(
      'Shaft moved, vanished or lost contrast in room ' + n + ': ' + JSON.stringify(samples),
    )
  return { shots, samples }
}
