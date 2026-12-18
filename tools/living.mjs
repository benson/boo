// LIVING=1 node tools/playthrough.mjs 1
// STUDY_MODE=movie or lowmovie records six seconds from the two heights.
// drip saves the impact series, pulse checks propagation without writing it.
// mirror isolates incident radiance before Fresnel for diagnosis only.
export function living({ mode }) {
  const c = window.check,
    { p, renderer, render, waterStep } = c,
    canvas = renderer.domElement,
    sea = p.sea,
    shots = {}
  const set = (x, s, h, yaw, pitch) => Object.assign(p, { x, s, y: h - 1.65, yaw, pitch, phase: 0 })
  const take = (name) => {
    render()
    shots[name] = canvas.toDataURL('image/webp', 0.97)
  }
  const movie = mode === 'movie' || mode === 'lowmovie'
  const out = document.createElement('canvas')
  out.width = 1280
  out.height = 720
  const ctx = out.getContext('2d')
  let frame = 0
  const wall = [2.12, 1.56, 2.15, -1.755, -0.75]
  const low = [3.78, 1.16, 0.136, -1.72, -0.066]
  const face = [5.12, 1.6, 0.5, 1.83, -0.21]
  if (mode === 'wall-flux') {
    // Measure diffuse ceramic only. Reject the bright pump lamp, metal
    // grilles and the probe blend at the edge of the mirror frustum.
    const { hdr, water } = window.probe,
      m = water.material
    set(3.78, 1.16, 0.05, -1.72, -0.03)
    for (let i = 0; i < 120; i++) {
      waterStep()
      if (i % 3 === 2) render()
    }
    take('glance')
    m.fragmentShader = m.fragmentShader
      .replace('vec3 reflectedLight(vec3 ray', 'float incidentWall; vec3 reflectedLight(vec3 ray')
      .replace(
        'vec3 color=mix(environment,',
        'incidentWall=border(planar)>.999?textureLod(tDiffuse,planar,rough*3.65).g:0.; vec3 color=mix(environment,',
      )
      .replace(
        /gl_FragColor=vec4\(mix\(pool,.*;/,
        `
      vec3 tile=wp+ray*((-.18-wp.z)/ray.z);
      bool ceramic=ray.z>.01 && tile.x>4.2 && tile.x<8.1 && abs(tile.x-5.73)>.61 &&
          tile.y>.04 && tile.y<.7 && facing<.065 && incidentWall>.01 && incidentWall<.6;
      gl_FragColor=ceramic?vec4(incidentWall,reflected.g,fresnel,-2.):vec4(0.);`,
      )
    m.needsUpdate = true
    render()
    const buf = new Uint16Array(4 * hdr.width * hdr.height)
    renderer.readRenderTargetPixels(hdr, 0, 0, hdr.width, hdr.height, buf)
    let input = 0,
      output = 0,
      transferred = 0,
      count = 0
    const half = c.DataUtils.fromHalfFloat
    for (let i = 0; i < buf.length; i += 4)
      if (half(buf[i + 3]) === -2) {
        input += half(buf[i])
        output += half(buf[i + 1])
        transferred += half(buf[i + 2]) * half(buf[i + 1])
        count++
      }
    const report = { count, mirror: output / input, afterFresnel: transferred / input }
    if (!(count > 100 && report.mirror > 0.98 && report.afterFresnel > 0.67))
      throw Error(JSON.stringify(report))
    return { shots, ...report }
  }
  if (mode === 'mirror') {
    const m = window.probe.water.material
    m.fragmentShader = m.fragmentShader.replace(
      /gl_FragColor=vec4\(mix\(pool,.*;/,
      'gl_FragColor=vec4(reflected,1.);',
    )
    m.needsUpdate = true
    set(...wall)
    take('wall')
    set(...low)
    take('grazing')
    return { shots }
  }
  if (mode === 'drip' || mode === 'pulse') {
    const radii = [],
      levels = []
    const times = [0, 2, 4, 7, 10, 15]
    // Radius of the dominant depression at each tick, measured from the
    // solver (not the image). Search annular averages to reject wind.
    const { x, s } = sea.services.leaks[0]
    set(x - 0.29, s + 0.361, 0.42, -2.46, -0.74)
    for (let i = 0; i < 250; i++) {
      waterStep()
      if (i % 3 === 0 && !sea.lastDrip) render()
      if (sea.lastDrip) {
        render()
        const age = Math.round(60 * (sea.time - sea.lastDrip.time))
        if (times.includes(age)) {
          if (mode === 'drip') take('ring' + times.indexOf(age))
          const tex = c.field.ripples.value.renderTarget
          const dx = (sea.d.right - sea.d.left) / tex.width,
            ds = sea.d.length / tex.height
          const cx = (x - sea.d.left) / dx,
            cs = s / ds
          const a = Math.floor(cx) - 12,
            b = Math.floor(cs) - 12
          const buf = new Uint16Array(25 * 25 * 4)
          renderer.readRenderTargetPixels(tex, a, b, 25, 25, buf)
          const sum = new Float32Array(10),
            count = new Uint32Array(10)
          for (let j = 0; j < 25; j++)
            for (let i = 0; i < 25; i++) {
              const k = Math.floor(
                Math.hypot((a + i + 0.5 - cx) * dx, (b + j + 0.5 - cs) * ds) / dx,
              )
              if (k >= sum.length) continue
              sum[k] += 1000 * c.DataUtils.fromHalfFloat(buf[(i + j * 25) * 4])
              count[k]++
            }
          const mean = sum.map((h, i) => h / Math.max(1, count[i]))
          const trough = Math.min(...mean)
          radii.push(mean.indexOf(trough) * dx)
          levels.push(trough)
        }
        if (age >= 15) break
      }
    }
    if (!(levels[0] < -0.15 && radii[0] < 0.04 && Math.max(...radii.slice(3)) > 0.04))
      throw Error('No propagating wave ' + JSON.stringify({ radii, levels }))
    return { shots, drip: sea.lastDrip, radii, levels }
  }
  set(...(mode === 'lowmovie' ? low : wall))
  for (let i = 0; i < (movie ? 480 : 168); i++) {
    waterStep()
    if (i < 114 && i % 3) continue
    if (!movie && i % 3) continue
    render()
    if (movie && i === 120 + Math.floor((frame * 60) / 24)) {
      ctx.drawImage(canvas, 0, 0, 1280, 720)
      shots['wall-' + String(frame++).padStart(3, '0')] = out.toDataURL('image/webp', 0.95)
    }
  }
  take('wall')
  set(...low)
  take('grazing')
  set(3.78, 1.16, 0.42, -1.72, -0.184)
  take('edge')
  set(...face)
  take('deck')
  if (!c.field.ripples) return { shots }
  const tex = c.field.ripples.value.renderTarget,
    buf = new Uint16Array(tex.width * tex.height * 4)
  renderer.readRenderTargetPixels(tex, 0, 0, tex.width, tex.height, buf)
  let max = 0,
    sum = 0
  for (let i = 0; i < buf.length; i += 4) {
    const z = Math.abs(c.DataUtils.fromHalfFloat(buf[i])) * 1000
    max = Math.max(max, z)
    sum += z * z
  }
  const rms = Math.sqrt((sum * 4) / buf.length)
  if (!(rms > 0.005 && max < 6))
    throw Error('Fine wave amplitude mm ' + JSON.stringify({ rms, max }))
  return { shots, peak: Math.max(...sea.h), rms, max }
}
