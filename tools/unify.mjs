// UNIFY=1 node tools/playthrough.mjs. Keep the exact same viewpoints on both revisions.
export function survey({ n }) {
  const { p, render, renderer } = window.check
  const shots = {}
  const screen = renderer.domElement
  function grab(name) {
    render()
    shots[name] = screen.toDataURL('image/webp', 0.945)
  }
  Object.assign(p, { time: 3, phase: 0, pitch: -0.16 })
  if (n !== 8 && n !== 13) p.s = 1.15
  grab('overview')
  Object.assign(p, { time: 15, pitch: 1.22, stare: n === 13 ? 0 : 4.86 })
  if (n !== 8 && n !== 13) p.s = 10
  if (n === 2) Object.assign(p, { x: 1.85, s: 35, crossing: 0 })
  if (n === 9 || n === 1) Object.assign(p, { x: 1.7, s: 17 })
  grab('ceiling')
  if (n === 2) {
    Object.assign(p, { time: 40, pitch: -1.05, x: 0.4, s: 25, stare: 0 })
    const strip = document.createElement('canvas')
    strip.width = 3456
    strip.height = 648
    const ctx = strip.getContext('2d')
    for (const [i, yaw] of [-0.5, 0, 0.5].entries()) {
      p.yaw = yaw
      render()
      ctx.drawImage(screen, 1152 * i, 0, 1152, 648)
    }
    shots['particle-yaw'] = strip.toDataURL('image/webp', 0.99)
  }
  return { shots }
}

// CONTRAST=1 node tools/playthrough.mjs 2. Compare the actual composite
// against open water at the same instant. Match optical lengths, not
// screen radii: the iris dome can be several metres above the socket.
export function contrast() {
  const { p, render, renderer } = window.check
  const { T, hdr, water } = window.probe
  const { body } = window.animal()
  const mode = { value: 0 }
  const patch = (m, needle, replacement) => {
    if (!m.fragmentShader.includes(needle)) throw Error('Missing optical probe: ' + needle)
    m.uniforms.mode = mode
    m.fragmentShader = 'uniform int mode;\n' + m.fragmentShader.replace(needle, replacement)
    m.needsUpdate = true
  }
  body.traverse((o) => {
    if (!o.isMesh) return
    patch(
      o.material,
      'gl_FragColor=vec4(film,max(',
      `
      if(mode==1)film=ocular?vec3(1.,0.,0.):vec3(0.,1.-step(17.,length(objectPoint.xy)),0.);
      // Use a unit radiance step, measurable even through 12 m of water.
      if(mode>=2)film=vec3(mode==2?0.:1.);
      gl_FragColor=vec4(film,max(`,
    )
  })
  patch(
    water.material,
    'float danger=visible',
    `
    if(mode==1){gl_FragColor=vec4(form.rg,waterPath,0.);return;}
    float danger=visible`,
  )
  const { width: w, height: h } = hdr
  function read(value) {
    mode.value = value
    render()
    const data = new Uint16Array(w * h * 4)
    renderer.readRenderTargetPixels(hdr, 0, 0, w, h, data)
    return data
  }
  const f = T.DataUtils.fromHalfFloat
  const y = (a, i) => 0.2126 * f(a[i]) + 0.7152 * f(a[i + 1]) + 0.0722 * f(a[i + 2])
  const report = []
  // Observe the rim off axis. Directly over the rising pupil the hide
  // falls outside the frame before the last sample.
  Object.assign(p, { phase: 0, x: 1.85, s: 31, pitch: -1.41, yaw: 0, time: 40, crossing: 13.2 })
  for (const level of [0, 2.25, 3.2, 3.9, 4.35]) {
    p.stare = level
    const normal = read(0)
    body.visible = false
    const open = read(0)
    body.visible = true
    const mask = read(1)
    const black = read(2)
    const white = read(3)
    const bins = new Map()
    // Mark only pure pixels. The opaque decks/ropes have alpha one.
    for (let i = 0; i < mask.length; i += 4) {
      if (mask[i + 3] !== 0) continue
      const id = f(mask[i]) > 0.985 ? 0 : f(mask[i + 1]) > 0.985 ? 1 : -1
      if (id < 0) continue
      // A 2 m interval now spans more than a factor of two in radiance.
      const bin = Math.floor(f(mask[i + 2]) * 10)
      if (!bins.has(bin))
        bins.set(bin, [
          [0, 0, 0],
          [0, 0, 0],
        ])
      const v = bins.get(bin)[id]
      v[0]++
      v[1] += Math.abs(y(normal, i) - y(open, i))
      v[2] += y(white, i) - y(black, i)
    }
    const sums = [0, 0, 0, 0, 0, 0]
    for (const [bin, [eye, hide]] of bins) {
      const count = Math.min(eye[0], hide[0])
      if (count < 30) continue
      sums[0] += count
      sums[1] += count * (0.1 * bin + 0.05)
      for (let j = 0; j < 2; j++) {
        sums[2 + j * 2] += (count * eye[j + 1]) / eye[0]
        sums[3 + j * 2] += (count * hide[j + 1]) / hide[0]
      }
    }
    const [count, ...values] = sums
    const [metres, eye, hide, eyeSignal, hideSignal] = values.map((v) => +(v / count).toFixed(5))
    report.push({ count, metres, eye, hide, eyeSignal, hideSignal })
  }
  for (const r of report) {
    if (!(
      r.count > 100 &&
      r.eyeSignal > 0.005 &&
      r.hideSignal > 0.005 &&
      r.eye <= 1.25 * r.hide + 0.001 &&
      Math.abs(r.eyeSignal / r.hideSignal - 1) < 0.05
    ))
      throw Error('Unequal underwater contrast ' + JSON.stringify(report))
  }
  return { shots: {}, report }
}
