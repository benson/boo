// A fixed approach to the authored sites using the normal visibility and
// turn-rate checks. Only the random delays are pinned for repeatable frames.
export function inspect({ n, mode }) {
  const { p, room, render, renderer } = window.check
  const shots = {}
  const take = (name) => {
    render()
    shots[name] = renderer.domElement.toDataURL('image/webp', 0.95)
  }
  if (mode === 'lived') {
    const h = n === 8 ? 12.1 : n === 12 ? 11.35 : 0.5
    Object.assign(p, { x: 0, s: -3.5, y: h, yaw: 0, pitch: -0.17 })
    for (let i = 0; i < 6; i++) {
      window.check.waterStep(true)
      render()
    }
    take('overview')
    const side = n % 2 ? 1 : -1
    p.x = side * (n === 13 ? 1.15 : [1, 7, 9, 12].includes(n) ? 0.93 : 0.44)
    const dx = side * (n === 13 ? 2.98 : n === 8 ? 2.2 : 1.85) - p.x
    p.s = n === 1 ? -1.58 : -1.94
    const ds = (n === 13 ? -0.26 : n === 1 ? -1.09 : n === 11 ? -1.3 : -0.95) - p.s
    p.yaw = -Math.atan2(dx, ds)
    p.pitch = Math.atan2([7, 9, 12, 13].includes(n) ? -0.08 : -0.46, Math.hypot(dx, ds))
    take('detail')
    Object.assign(p, {
      x: n === 4 ? -0.87 : n === 1 ? 0.1 : 0,
      s: n === 13 ? 0.6 : 1.91,
      yaw: n === 8 ? -0.49 : n === 4 ? -0.42 : 0,
      pitch: n === 4 ? 0.39 : n === 8 ? -0.52 : n === 12 ? -0.32 : -0.12,
    })
    take('hall')
    let tileBatches = 0
    room.hall.traverse((o) => {
      if (o.material?.defines?.FIRED) tileBatches++
    })
    if (!tileBatches) throw Error('Missing fired-tile finish')
    if (n === 2 && !room.hall.userData.ropes.some((o) => o.instanceColor))
      throw Error('Missing lane divider variation')
    return { shots, tileBatches }
  }
  if (mode === 'wet' || mode === 'wet-check') {
    const state = room.encounters,
      target = state.sites.find((site) => site.pose === 'Water')
    state.sites = [target]
    state.waterEligible = true
    state.history = { previous: -1, remaining: 0 }
    state.direction.setScalar(0)
    state.random = () => 0.98
    target.delay = 0.34
    const x = -4,
      s = 52.21,
      dx = target.point.x - x,
      ds = -target.point.z - s
    Object.assign(p, {
      x,
      s,
      y: 0.5,
      yaw: -Math.atan2(dx, ds) + 0.758,
      pitch: Math.atan2(-2, Math.hypot(dx, ds)),
    })
    let appeared = false,
      peak = 0,
      activeZones = 0,
      film = 0,
      low = 0,
      wake = 0,
      baseline = 0,
      idleZones = 0,
      start = 0,
      fps = 0
    for (let i = 0; i < 216; i++) {
      if (i === 20) start = performance.now()
      window.check.waterStep(true)
      if (i >= 68 && i < 87) p.yaw -= 0.017
      render()
      appeared ||= state.active === target
      const level = p.sea.sample(target.x, target.s)
      peak = Math.max(peak, level)
      low = Math.min(low, level)
      film = Math.max(film, target.body?.pose.water ?? 0)
      activeZones = Math.max(activeZones, p.sea.zones?.origins?.filter((z) => z.feed).length ?? 0)
      const velocity = Math.abs(p.sea.sample(target.x + 0.75, target.s, p.sea.v))
      if (i < 20) {
        idleZones = activeZones
        baseline = Math.max(baseline, velocity)
      }
      if (i > 90 && i < 120) wake = Math.max(wake, velocity)
      if (i === 119) fps = Math.round(100000 / (performance.now() - start))
      if (mode === 'wet' && i % 2 === 0)
        shots['wet-' + String(i / 2).padStart(3, '0')] = renderer.domElement.toDataURL(
          'image/webp',
          0.96,
        )
    }
    if (!appeared || state.active) throw Error('Missed emergence or withdrawal')
    const report = { peak, low, film, idleZones, activeZones, baseline, wake }
    if (mode === 'wet-check') report.fps = fps
    if (idleZones || !film || wake <= baseline + 0.001)
      throw Error('Failed GPU wake check ' + JSON.stringify(report))
    return { shots, ...report }
  }
  if (mode === 'sites' || mode === 'clip' || mode === 'hands') {
    const state = room.encounters,
      sites = state.sites,
      report = []
    const canvas = document.createElement('canvas')
    canvas.width = 1600
    canvas.height = 900
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const pair = document.createElement('canvas')
    pair.width = 720
    pair.height = 270
    const pairCtx = pair.getContext('2d')
    for (const target of sites) {
      if (mode === 'clip' && target.index !== 0) continue
      if (mode === 'hands' && target.pose === 'Water') continue
      const { index, pose } = target
      const point = mode === 'hands' ? target.handPoint : target.point
      const [x, s, y = 0.5] = target.view
      const yaw = -Math.atan2(point.x - x, -point.z - s)
      const pitch = Math.atan2(point.y - y - 1.65, Math.hypot(point.x - x, point.z + s))
      Object.assign(p, {
        x,
        s,
        y,
        yaw: yaw + Math.sign(point.x - x) * 0.76,
        pitch,
      })
      state.sites = [target]
      state.waterEligible = true
      state.history = { previous: -1, remaining: 0 }
      target.delay = 0.12
      target.hand = mode === 'hands'
      state.active = null
      state.random = () => (mode === 'hands' ? 0.09 : 0.88)
      state.direction.setScalar(0)
      if (mode === 'clip') {
        target.delay = 0.41
        for (let i = 0; i < 126; i++) {
          window.check.waterStep(true)
          if (i >= 62 && i < 91) p.yaw -= Math.sign(point.x - x) * 0.021
          render()
          if (i % 2 === 0) take('frame-' + String(i / 2).padStart(3, '0'))
        }
        return { shots }
      }
      for (let i = 0; i < (pose === 'Water' ? 63 : 19); i++) {
        window.check.waterStep(true)
        render()
      }
      const active = state.active === target && target.amount > 0.98
      const pt = point.clone().project(window.check.camera)
      const left = Math.max(0, Math.min(1240, Math.round((pt.x + 1) * 800) - 180))
      const top = Math.max(0, Math.min(630, Math.round((1 - pt.y) * 450) - 135))
      function capture(slot) {
        render()
        ctx.drawImage(renderer.domElement, 0, 0, 1600, 900)
        pairCtx.drawImage(canvas, left, top, 360, 270, slot * 360, 0, 360, 270)
        return ctx.getImageData(left, top, 360, 270).data
      }
      const on = capture(1)
      state.active = null
      state.history.remaining = 1
      const off = capture(0)
      let area = 0,
        peak = 0,
        sum = 0
      for (let i = 0; i < on.length; i += 4) {
        const d = Math.abs(
          0.2126 * (on[i] - off[i]) +
            0.7152 * (on[i + 1] - off[i + 1]) +
            0.0722 * (on[i + 2] - off[i + 2]),
        )
        if (d >= 14) {
          area++
          sum += d
        }
        peak = Math.max(d, peak)
      }
      shots['site-' + (index + 1) + '-' + pose] = pair.toDataURL('image/webp', 0.98)
      report.push([pose, active, area, Math.round(peak), Math.round(sum / (area || 1))])
    }
    state.sites = sites
    return { shots, report }
  }
  if (mode === 'mirror') {
    const panel = room.hall.userData.panels[0]
    const normal = panel.position.clone().set(0, 0, 1).applyQuaternion(panel.quaternion)
    const pos = panel.position.clone().addScaledVector(normal, 2.65)
    Object.assign(p, {
      x: pos.x,
      s: -pos.z,
      y: pos.y - 1.65,
      pitch: 0.18,
      yaw: Math.atan2(normal.x, normal.z),
    })
    const report = {}
    for (const tier of ['low', 'balanced', 'high']) {
      window.check.tune(tier)
      for (let i = 0; i < 6; i++) render()
      take('mirror-' + tier)
      const image = panel.material.uniforms?.image.value
      if (
        !image ||
        image.image.width !== renderer.domElement.width ||
        image.image.height !== renderer.domElement.height
      )
        throw Error('Undersampled mirror')
      const start = performance.now()
      for (let i = 0; i < 90; i++) {
        window.check.waterStep(true)
        render()
      }
      const gl = renderer.getContext()
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      report[tier] = [image.image.width, Math.round(90000 / (performance.now() - start))]
    }
    return { shots, report }
  }
  Object.assign(p, { pitch: -0.71, yaw: 0, s: n === 1 ? 1 : n === 13 ? 2.4 : 0.75 })
  if (n === 13) p.yaw = 0.57
  if (n === 8) p.yaw = -0.58
  if (n === 11) {
    p.x = -0.6
    p.s = 50.16
  }
  take('deck')
  const state = room.encounters

  const target = state.sites[0]
  const { x, y, z } = target.point
  ;[p.x, p.s, p.y = 0.5] = target.view
  const yaw = -Math.atan2(x - p.x, -z - p.s)
  p.yaw = yaw + Math.sign(x) * 0.76
  p.pitch = Math.atan2(y - p.y - 1.65, Math.hypot(x - p.x, z + p.s))
  state.sites = [target]
  state.history.remaining = 0
  state.history.previous = -1
  state.direction.setScalar(0)
  for (const s of state.sites) s.delay = 0.44
  target.delay = 0.15
  target.hand = false
  state.random = () => 0.8
  take('empty')
  for (let i = 1; i <= 20; i++) {
    p.time = i / 60
    render()
  }
  if (state.active !== target || state.active.amount < 0.99) throw Error('Missed ' + target.pose)
  take('peek')
  // Begin tracking at 55 degrees per second. The figure should be withdrawing
  // after three frames and fully hidden by the sixth.
  for (let i = 1; i <= 6; i++) {
    p.time += 1 / 60
    p.yaw -= (Math.sign(x) * 55 * Math.PI) / 10800
    render()
    if (i === 3) {
      if (!state.active || state.active.amount >= 1) throw Error('Did not retreat')
      take('retreat')
    }
  }
  if (state.active || Object.values(room.figures).some((o) => o.visible))
    throw Error('Visible after turn')
  p.yaw = yaw
  p.time += 1 / 60
  take('gone')
  return { shots, pose: target.pose }
}
