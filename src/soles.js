// Contact distances are measured by the controller, so being carried by a
// platform can't produce steps. Water is stored independently on each sole.
export const dryTime = { tile: 88, rubber: 116, mat: 64 }
export function soles() {
  return { left: 0, right: 0, side: -1, planted: false, distance: 0 }
}

export function walk(feet, p, deposit, dt) {
  const b = p.grounded
  const d = Math.max(0, p.steps - (feet.last ?? 0))
  feet.last = p.steps
  if (p.swimming || p.escape) feet.left = feet.right = 1
  else {
    feet.left = Math.max(0, feet.left - dt / 80)
    feet.right = Math.max(0, feet.right - dt / 80)
  }
  if (!b || p.swimming || p.escape || p.ride) {
    feet.distance = 0
    feet.planted = false
    return
  }
  const speed = Math.hypot(p.vx, p.vs)
  const stride = 0.5 + 0.2 * speed
  feet.distance += d
  if (feet.planted && feet.distance < stride) return
  feet.distance = feet.planted ? feet.distance % stride : 0
  feet.planted = true
  const side = feet.side
  feet.side = -side
  const foot = side < 0 ? 'left' : 'right'
  const yaw = p.yaw - side * 0.095
  const x = p.x + side * 0.092 * Math.cos(p.yaw)
  const s = p.s + side * 0.092 * Math.sin(p.yaw)
  // Reject a foot dangling past the support. The other foot bears the load.
  const dx = x - b.x,
    ds = s - b.s,
    angle = b.angle ?? 0
  if (
    Math.abs(dx * Math.cos(angle) + ds * Math.sin(angle)) > b.w / 2 ||
    Math.abs(ds * Math.cos(angle) - dx * Math.sin(angle)) > b.l / 2
  )
    return
  const sea = p.sea
  if (sea && s >= 0 && s <= sea.d.length) {
    const wet = Math.max(sea.sample(x, s), sea.sample(x, s, sea.wet))
    feet[foot] = Math.max(feet[foot], Math.min(1, (wet - p.y + 0.028) / 0.028))
  }
  if (b.type === 'wet') feet[foot] = Math.max(feet[foot], 0.45)
  if (feet[foot] < 0.045 || b.floats) return
  const mat = b.type === 'towel'
  const lifetime = mat
    ? dryTime.mat
    : ['pad', 'board', 'raft'].includes(b.type)
      ? dryTime.rubber
      : dryTime.tile
  // Work in the undeformed rest pose of the support.
  deposit({
    x: (b.x0 ?? b.x) + dx,
    s: (b.s0 ?? b.s) + ds,
    y: b.top,
    yaw,
    side,
    time: p.time,
    water: feet[foot],
    lifetime,
  })
  feet[foot] *= mat ? 0.58 : 0.8
}

export function remaining(print, time) {
  return Math.max(0, 1 - (time - print.time) / print.lifetime) * print.water
}

// Only two sites. No trail appears during play. The occasional newer set
// is decided when the hall loads, with no dependency on the camera.
export function abandoned(n, random = Math.random) {
  if (n !== 1 && n !== 10) return []
  const age = random() < 0.12 ? 5 : 39
  return Array.from({ length: 7 }, (_, i) => {
    const side = i % 2 ? 1 : -1
    const a = n === 1 ? -0.055 : Math.PI / 2
    const r = (6 - i) * 0.43
    const across = side * 0.09 + 0.025 * Math.sin(i * 1.4)
    return {
      x: (n === 1 ? 0.48 : -1.81) + r * Math.sin(a) + across * Math.cos(a),
      s: (n === 1 ? 3.78 : -1.87) - r * Math.cos(a) + across * Math.sin(a),
      y: 0.5,
      yaw: a - side * 0.115,
      side,
      time: -age - 0.44 * (6 - i),
      water: 1 - 0.036 * i,
      lifetime: dryTime.tile,
    }
  })
}
