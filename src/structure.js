// Reduced-order lateral modes of a floating hall. Coordinates X (across)
// and S (down the route), SI throughout. One diaphragm per ~4 m bay.
// The end diaphragms carry the entrance and return corridors.
const { min, max, exp, hypot, sqrt, sin, tanh } = Math
const g = 9.81
export const fixed = 1 / 120

function mode() {
  return { x: 0, v: 0, a: 0, load: 0 }
}
function integrate(m, dt) {
  m.v += m.a * dt
  m.x += m.v * dt
}

// Kind numbers match the hinge metadata in lived.py and plant.py.
// Effective lengths include the grip/lead mass distribution. A wound
// reel turns against a small eccentric load with much higher inertia.
const properties = [
  null,
  [0.11, 0.28, 0.11], // receiver lead
  [0.16, 0.35, 0.08], // reel
  [0.18, 0.044, 0.014], // pole in retaining clips
  [0.28, 0.058, 0.025], // safety wires
  [0.12, 0.125, 0.04], // flex conduit
  [0.065, 0.28, 0.14], // emergency pull
  [0.11, 0.083, 0.032], // two-chain suspension
]

export function structure(length, raw = []) {
  const count = Math.max(2, Math.ceil(length / 4))
  const pitch = length / count
  const bays = Array.from({ length: count }, (_, i) => ({
    s: (i + 0.5) * pitch,
    x: mode(),
    z: mode(),
  }))
  const joints = []
  for (let i = 0; i < raw.length; i += 8) {
    const [kind, x, s, y, ax, as, ay, l] = raw.slice(i, i + 8)
    const [loss, stop, drag] = properties[kind]
    const horizontal = hypot(ax, as)
    // Swing in the plane perpendicular to the hinge. Pull cords also
    // have a second independent mode across the corridor.
    joints.push({
      kind,
      x,
      s,
      y,
      axis: [ax, ay, -as],
      u: -as / horizontal,
      v: ax / horizontal,
      l,
      loss,
      stop,
      drag,
      primary: mode(),
      secondary: mode(),
      bay: bays[min(count - 1, max(0, Math.floor(s / pitch)))],
    })
  }
  return { bays, joints, pitch }
}

function wallLoad(h, speed) {
  // Change in integrated hydrostatic load plus incident momentum flux
  // over the submerged 56 cm wall. No load from still, level water.
  const depth = max(0, 0.56 + h)
  return 1000 * (g * 0.5 * (depth * depth - 0.56 * 0.56) + depth * max(0, speed) ** 2)
}

export function drive(frame, sea, body, elapsed) {
  const { bays, pitch } = frame
  const before = frame.before
  const v = body && before ? min(2, max(-2, (body.y - before.y) / elapsed)) : 0
  const lateral = body && before ? min(1, max(-1, (body.x - before.x) / elapsed)) : 0
  frame.before = body ? { ...body } : null
  const left = sea?.d.left + 0.52,
    right = sea?.d.right - 0.52
  const mass = 5400 * pitch
  for (const bay of bays) {
    const s = bay.s
    let across = 0,
      along = 0
    if (sea) {
      const pressure = (x, s, field, d) => wallLoad(sea.sample(x, s), d * sea.sample(x, s, field))
      across = pitch * (pressure(right, s, sea.u, 1) - pressure(left, s, sea.u, -1))
      if (bay === bays[0] || bay === bays.at(-1)) {
        const d = bay === bays[0] ? -1 : 1
        const edge = d < 0 ? 0.53 : sea.d.length - 0.53
        for (let i = 0; i < 8; i++) {
          const dx = (right - left) / 8
          along += d * dx * pressure(left + (i + 0.5) * dx, edge, sea.w, d)
        }
      }
    }
    if (body) {
      // Added-mass pressure from the approaching crown. Estimate squeeze
      // velocity over a 10 m radius, attenuated through the open depth.
      // This only loads the structure. It adds nothing to the water sim.
      const gap = max(1, body.depth)
      const flow = 2 * tanh((10 * v) / (4 * gap))
      const area = pitch * 5
      const ds = s - body.s
      const patch = area * 500 * exp(-hypot(body.x, ds) / 12 - gap / 9)
      const thrust = patch * flow * Math.abs(flow)
      across += patch * lateral * Math.abs(lateral) - (thrust * body.x) / 10
      along += (thrust * ds) / 10
    }
    bay.x.load = 1.6 * tanh(across / (1.6 * mass))
    bay.z.load = 1.6 * tanh(along / (1.6 * mass))
  }
}

function pendulum(m, j, acceleration, wind) {
  const inertia = j.kind === 2 ? 0.038 : 1
  const k = inertia / j.l
  const friction = 2 * j.loss * sqrt(g * k)
  const air = 0.6 * j.drag * wind * Math.abs(wind)
  m.a = k * ((air - acceleration) * Math.cos(m.x) - g * sin(m.x)) - friction * m.v
  integrate(m, fixed)
  if (Math.abs(m.x) > j.stop) {
    m.x = Math.sign(m.x) * j.stop
    m.v *= -0.18
  }
}

export function stepStructure({ bays, pitch, joints }) {
  // Spring connections carry stress between neighbouring bays. Evaluate
  // all reactions before moving any bay (unbiased in both directions).
  const coupling = (56 / pitch) ** 2
  for (let i = 0; i < bays.length; i++) {
    for (const axis of ['x', 'z']) {
      const m = bays[i][axis]
      const bending = (bays[i - 1]?.[axis].x ?? m.x) + (bays[i + 1]?.[axis].x ?? m.x) - 2 * m.x
      m.a = m.load + coupling * bending - 11 * m.x - 1.65 * m.v
    }
  }
  for (const b of bays) {
    integrate(b.x, fixed)
    integrate(b.z, fixed)
  }
  for (const j of joints) {
    const { u, v, bay } = j
    pendulum(j.primary, j, u * bay.x.a + v * bay.z.a, j.wind ?? 0)
    if (j.kind === 6) pendulum(j.secondary, j, v * bay.x.a - u * bay.z.a, j.cross ?? 0)
  }
}
