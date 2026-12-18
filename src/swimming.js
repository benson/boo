// Ladder normals point out into the water. Use the current deck transform
// both for the handhold and the last step, even on the rolling rafts.
const { abs, min, max, hypot, sin, cos, exp } = Math
export function grip(l) {
  const { b, dx, ds, reach, along } = l
  const x = b.x + dx * reach - ds * along,
    s = b.s + ds * reach + dx * along
  return { x, s, y: b.y + b.roll * (x - b.x) - b.tilt * (s - b.s) }
}
export function access(blocks, n, foundations = []) {
  const ladders = []
  const add = (b, dx, ds, reach, along = 0) =>
    ladders.push({ b, dx, ds, reach: reach + 0.19, along })
  let i = 0
  for (const b of blocks) {
    const { type, w, l, s, x, angle } = b
    if (type === 'ledge') {
      if (Math.round((angle * 10) / Math.PI) % 3 === 1) add(b, -sin(angle), cos(angle), l / 2)
    } else if (type === 'service') {
      for (const station of [12, 24, 36])
        add(b, -Math.sign(x), 0, w / 2, (station - s) * -Math.sign(x))
    } else if (type === 'threshold') {
      // The Drain Shaft entry balcony is directly above the exit.
      if (b.top < 1) add(b, 0, 1, l / 2)
    } else if (type === 'tile' && l >= 5) {
      for (const d of [-1, 1]) add(b, d, 0, w / 2, d * (s < 0 ? 2.9 : -2.9))
    } else if (type === 'tile' && n === 2) {
      if (x !== 0 || Math.round(s) % 20 === 13) add(b, x < 0 ? -1 : 1, 0, w / 2)
    } else if (type === 'rest') {
      ladders.push({ b, dx: -1, ds: 0, reach: 1.15, along: 0, builtIn: true })
    } else if (
      ['tile', 'wet', 'marker', 'refuge', 'shadow', 'bench', 'stage', 'beam', 'raft'].includes(type)
    ) {
      if ((n === 1 || n === 9 || n === 11 || n === 4 || (n === 3 && type === 'tile')) && i++ % 2)
        continue
      const side = ladders.length % 2 ? 1 : -1
      add(b, side, 0, w / 2)
      if (n === 3 || n === 12 || n === 6) add(b, -side, 0, w / 2)
    }
  }
  const masonry = []
  for (let j = 0; j < foundations.length; j += 4) {
    const [x, s, w, l] = foundations.slice(j, j + 4)
    masonry.push({ x, s, w, l })
  }
  return { ladders, masonry }
}

export function plunge(p) {
  p.sea.impact(p.x, p.s, 5)
  p.swimming = true
  p.grounded = null
  p.coyote = p.buffer = p.sway = 0
  p.swimTime = 0
  p.swimLimit = max(5.5, 15.5 * (1 - p.stare / 6))
  p.panicRate = (6 - p.stare) / p.swimLimit
  p.stroke = 0
  p.vy = -max(6, min(11, -p.vy))
  p.hunt ??= { x: p.x, s: p.s, weight: 0 }
}

// A handhold ends the pursuit. Take the rungs first, then roll
// over the lip instead of dragging the camera through the slab.
function climb(p, dt) {
  const l = p.escape
  const { x, s, y } = grip(l)
  p.y = min(y, p.y + dt * 2.55)
  const u = Math.min(1, Math.max(0, 1 + (p.y - y) / 0.87))
  const offset = 0.32 - (0.51 + min(0.48, l.reach - 0.19)) * u * u * (3 - 2 * u)
  p.x += (x + l.dx * offset - p.x) * (1 - exp(-dt * 14))
  p.s += (s + l.ds * offset - p.s) * (1 - exp(-dt * 14))
  p.sway *= exp(-dt * 6)
  if (p.y >= y) {
    p.x = x - l.dx * (0.19 + min(0.45, l.reach - 0.19))
    p.s = s - l.ds * (0.19 + min(0.45, l.reach - 0.19))
    p.grounded = l.b
    p.escape = null
  }
}
function exclude(p, b) {
  const dx = p.x - b.x,
    ds = p.s - b.s
  const a = b.w / 2 + 0.25 - abs(dx),
    c = b.l / 2 + 0.25 - abs(ds)
  if (a <= 0 || c <= 0) return
  if (a < c) p.x += dx < 0 ? -a : a
  else p.s += ds < 0 ? -c : c
}

export function paddle(p, blocks, n, inputX, inputS, surface, dt) {
  if (p.escape) return climb(p, dt)
  const sea = p.sea
  const { ladders, masonry } = (sea.access ??= access(blocks, n))
  p.swimTime += dt
  p.coyote = p.buffer = 0
  const move = hypot(inputX, inputS)
  const cycle = p.stroke
  p.stroke += dt * (move ? 0.76 : 0.32)
  const phase = p.stroke * 2 * Math.PI
  const panic = p.stare / 6
  if (move && Math.floor(p.stroke) !== Math.floor(cycle)) {
    sea.impact(p.x + 0.36 * inputX, p.s + 0.36 * inputS, 1.1)
  }
  const pull = 2.05 + 0.88 * sin(phase)
  p.vx += (pull * inputX + sea.sample(p.x, p.s, sea.u) - p.vx) * (1 - exp(-dt * 4.1))
  p.vs += (pull * inputS + sea.sample(p.x, p.s, sea.w) - p.vs) * (1 - exp(-dt * 4.1))
  p.x += dt * p.vx
  p.s += dt * p.vs
  const d = sea.d
  if (d.round) {
    const scale = 14.18 / max(14.18, hypot(p.x, p.s - 16))
    p.x *= scale
    p.s = 16 + (p.s - 16) * scale
  } else {
    p.x = min(d.right - 0.34, max(d.left + 0.34, p.x))
    p.s = min(d.length - 0.45, max(0.45, p.s))
  }
  for (const b of masonry) exclude(p, b)
  for (const b of blocks) {
    if (
      b.y < -0.1 ||
      b.y > 1.5 ||
      b.w < 0.4 ||
      b.angle ||
      b.type === 'towel' ||
      b.type === 'barrier'
    )
      continue
    exclude(p, b)
  }
  const level = surface + sea.sample(p.x, p.s)
  const breath = sin(p.swimTime * (2.4 + panic * 1.6))
  const target = level - 1.54 + 0.05 * breath - (move ? 0.139 : 0.023) * cos(phase)
  // Damped flotation, with downward momentum carried through entry.
  p.vy += dt * (82 * (target - p.y) - 11 * p.vy)
  p.y += dt * p.vy
  p.sway = (move ? 0.24 : 0.06) * sin(phase) + 0.05 * panic * breath
  // Track the last stroke in world space. The animal separates from
  // patrol gradually, then closes the lateral gap before surfacing.
  const h = p.hunt
  const ease = 1 - exp(-dt * (1.25 + panic * panic * 3))
  h.x += (p.x - h.x) * ease
  h.s += (p.s - h.s) * ease
  h.weight = min(1, h.weight + dt / (p.swimLimit * 0.83))
  if (p.swimTime < 0.45) return
  for (const l of ladders) {
    const pos = grip(l)
    const dx = p.x - pos.x,
      ds = p.s - pos.s
    const front = dx * l.dx + ds * l.ds
    if (
      front < -0.1 ||
      front > 0.65 ||
      abs(dx * l.ds - ds * l.dx) > 0.53 ||
      inputX * l.dx + inputS * l.ds > -0.32
    )
      continue
    p.swimming = false
    p.escape = l
    p.vx = p.vs = p.vy = 0
    return
  }
}
