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
    } else if (type === 'span') {
      // Board the outboard face of the gallery bridge. A ladder on the
      // flight itself would be inside the twin hulls, unreachable from outside.
      add(b, 0, 1, l / 2)
    } else if (type === 'tile' && n === 4 && b.dock) {
      continue
    } else if (type === 'service') {
      for (const station of [12, 24, 36])
        add(b, -Math.sign(x), 0, w / 2, (station - s) * -Math.sign(x))
    } else if (type === 'threshold') {
      // The Drain Shaft entry balcony is directly above the exit.
      if (b.top < 1) add(b, 0, 1, l / 2)
    } else if (type === 'tile' && l >= 5) {
      // The first buttresses in Light Hall straddle station 1.8. Leave
      // the full stroke and ascent corridor clear on both sides.
      const station = s < 0 ? (n === 11 ? 3.86 : 2.9) : -2.9
      for (const d of [-1, 1]) add(b, d, 0, w / 2, d * station)
    } else if (type === 'tile' && n === 2) {
      if (x !== 0 || Math.round(s) % 20 === 13) add(b, x < 0 ? -1 : 1, 0, w / 2)
    } else if (type === 'rest') {
      ladders.push({ b, dx: -1, ds: 0, reach: 1.15, along: 0, builtIn: true })
    } else if (
      ['tile', 'wet', 'marker', 'refuge', 'shadow', 'bench', 'stage', 'beam', 'raft'].includes(type)
    ) {
      if ((n === 1 || n === 9 || n === 11 || (n === 3 && type === 'tile')) && i++ % 2) continue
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
  // Feet enter first. Carry the incoming momentum through the interface.
  const speed = max(0, p.sea.sample(p.x, p.s, p.sea.v) - p.vy)
  p.entrySpeed = speed
  p.entryTime = p.time
  p.entering = true
  p.air ??= 1
  p.diving = false
  // Project vertical momentum of a 75 kg swimmer onto the impact patch.
  const footprint = 0.47
  const impulse = (75 * speed) / (1000 * Math.PI * footprint ** 2 * 0.14)
  p.sea.impact(p.x, p.s, min(10, impulse))
  p.swimming = true
  p.grounded = null
  p.coyote = p.buffer = p.sway = 0
  p.swimTime = 0
  p.swimLimit = max(5.5, 15.5 * (1 - p.stare / 6))
  p.panicRate = (6 - p.stare) / p.swimLimit
  p.stroke = 0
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
function exclude(p, b, underside) {
  const c0 = cos(b.angle || 0),
    s0 = sin(b.angle || 0)
  const dx = (p.x - b.x) * c0 + (p.s - b.s) * s0
  const ds = (p.s - b.s) * c0 - (p.x - b.x) * s0
  const a = b.w / 2 + 0.25 - abs(dx),
    c = b.l / 2 + 0.25 - abs(ds)
  if (a <= 0 || c <= 0) return
  if (p.y + 1.75 <= underside) {
    p.roof = min(p.roof, underside)
    return
  }
  const push = a < c ? Math.sign(dx || 1) * a : Math.sign(ds || 1) * c
  p.x += push * (a < c ? c0 : -s0)
  p.s += push * (a < c ? s0 : c0)
}

export function paddle(p, blocks, n, inputX, inputS, surface, dt, up = 0) {
  if (p.escape) return climb(p, dt)
  const sea = p.sea
  const { ladders, masonry } = (sea.access ??= access(blocks, n))
  p.swimTime += dt
  p.coyote = p.buffer = 0
  const depth = surface + sea.sample(p.x, p.s) - p.y - 1.65
  if (depth > 0.06) p.air = max(0, p.air - dt / 38)
  else if (depth < -0.025) p.air = min(1, p.air + dt / 4)
  if (p.air <= 0) p.gasp = true
  if (p.air > 0.14) p.gasp = false
  if (p.gasp) up = 1
  if (up < -0.15 && depth > 0.02) p.diving = true
  if (depth < 0.02 && up >= 0) p.diving = false
  const move = hypot(inputX, inputS, up)
  const cycle = p.stroke
  p.stroke += dt * (move ? 0.76 : 0.32)
  const phase = p.stroke * 2 * Math.PI
  const panic = p.stare / 6
  if (move && depth < 0.28 && Math.floor(p.stroke) !== Math.floor(cycle)) {
    sea.impact(p.x + 0.36 * inputX, p.s + 0.36 * inputS, 1.1)
  }
  // Stroke impulse, linear resistance and form drag in the local current.
  const pull = 3.55 * (1 + 0.74 * sin(phase))
  const coupling = exp(-0.5 * max(0, depth))
  const ux = p.vx - coupling * sea.sample(p.x, p.s, sea.u)
  const us = p.vs - coupling * sea.sample(p.x, p.s, sea.w)
  const resistance = 1.42 + 0.96 * hypot(ux, us)
  p.vx += dt * (pull * inputX - resistance * ux)
  p.vs += dt * (pull * inputS - resistance * us)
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
  p.roof = Infinity
  for (const b of masonry) exclude(p, b, -0.56)
  for (const b of sea.bodies ?? [])
    if (b.dock) {
      for (const side of [-1, 1]) {
        const offset = (side * (b.w - b.beam)) / 2
        exclude(
          p,
          { x: b.x + offset, s: b.s, w: b.beam, l: b.l },
          b.rig.dz - b.draft + offset * b.roll - b.tilt * (p.s - b.s),
        )
      }
    }
  for (const b of blocks) {
    if (b.y < -0.1 || b.y > 1.5 || b.w < 0.4 || b.type === 'towel' || b.type === 'barrier') continue
    exclude(p, b, b.floating ? -0.21 : b.y - 0.36)
  }
  const level = surface + sea.sample(p.x, p.s)
  // Displaced volume increases until the crown goes under. Passive
  // return uses full buoyancy. A swimmer actively sculls to trim it.
  const wet = min(1, max(0, (level - p.y) / 1.8))
  const relative = p.vy - coupling * max(-1, min(1, sea.sample(p.x, p.s, sea.v)))
  const buoyancy = 9.81 * ((wet * 1.8) / 1.565 - 1)
  if (p.entering && ((p.vy >= 0 && wet > 0.86) || p.swimTime > 1.35)) p.entering = false
  const trim = p.diving && !p.entering && depth > 0.03
  // Legs first during the fast part of the fall. Spread the arms to
  // brake as the shoulders submerge, increasing effective drag area.
  const brake = max(0, min(1, (p.swimTime - 0.53) / 0.21))
  const damping = p.entering
    ? 0.75 + 0.37 * abs(relative) + brake * 3.8
    : 1.65 + 0.82 * abs(relative)
  const effort = up > 0 ? up * min(1, max(0, (depth + 0.09) * 5)) : up
  p.vy += dt * ((trim ? 0.32 : buoyancy) + wet * (pull * effort - relative * damping))
  p.y += dt * p.vy
  if (p.y + 1.75 > p.roof) {
    p.y = p.roof - 1.75
    p.vy = min(0, p.vy)
  }
  // A treading swimmer hangs vertically. A diver levels out, with
  // knees and feet trailing behind the chest instead of straight down.
  const contact = p.y + (p.diving ? 1.03 : 0.22)
  if (depth > 0.06 && contact < sea.sample(p.x, p.s, sea.bed)) p.death = 0.001
  p.sway = (move ? 0.1 : 0.015) * sin(phase)
  // Track the last stroke in world space. The animal separates from
  // patrol gradually, then closes the lateral gap before surfacing.
  const h = p.hunt
  const ease = 1 - exp(-dt * (1.25 + panic * panic * 3))
  h.x += (p.x - h.x) * ease
  h.s += (p.s - h.s) * ease
  h.weight = min(1, h.weight + dt / (p.swimLimit * 0.83))
  if (p.swimTime < 0.45 || level - p.y > 2.48 || up < -0.5) return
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
