import { grip } from './swimming.js'
import { dt, speed } from './waves.js'

// Dimensions from carriers.py and the template origins in plant.py.
// Offsets are measured up from the hull bottom to the standing plane.
export function thickness(b) {
  return (
    {
      wash: 0.19,
      beam: 0.47,
      bench: 0.42,
      partition: 1.26,
      stage: 0.83,
      marker: 0.345,
      refuge: 0.355,
    }[b.type] ?? 0.39
  )
}
export function hulls(b) {
  if (b.type === 'pontoon') {
    const h = b.top + b.draft
    return [-1, 1].map((side) => ({
      x: (side * (b.w - b.beam)) / 2,
      w: b.beam,
      l: b.l,
      h,
      keel: h,
      solid: 1,
    }))
  }
  if (b.rig?.hung) {
    const h = thickness(b)
    return [{ x: 0, w: b.w, l: b.l, keel: h, h, solid: 1 }]
  }
  if (b.type === 'pad')
    return [-0.514, 0.514].map((x) => ({ x, w: 0.406, l: 1.086, keel: 0.587, h: 0.346, solid: 1 }))
  if (b.type === 'grille') return [{ x: 0, w: b.w, l: b.l, keel: 0.158, h: 0.158, solid: 0.46 }]
  if (b.type === 'board' || b.type === 'bank')
    return [
      {
        x: 0,
        w: b.w,
        l: b.l,
        keel: b.type === 'board' ? 0.664 : 0.735,
        h: b.type === 'board' ? 0.664 : 0.735,
        solid: 1,
      },
    ]
  return []
}
// Project hulls onto the shallow gravity mode. The integral of a unit tent
// is one, so smoothing over the mode depth preserves displaced volume.
const D = (speed * speed) / 9.81
// Two successive depth averages give a triangular footprint of radius 2D.
function cdf(x, radius) {
  const t = Math.min(1, Math.max(0, 1 - Math.abs(x) / radius))
  return x < 0 ? 0.5 * t * t : 1 - 0.5 * t * t
}
function cover(x, w, radius) {
  return cdf(x + w / 2, radius) - cdf(x - w / 2, radius)
}

// Horizontal section in hall metres. R is the blocked fraction of the
// water column, GB are wall velocities, A the vertical piston speed.
// Rasterize the exported Bath footings once. Reuse the same collider
// and rail transforms as the models for the moving section each tick.
export function section(sea, grid) {
  const { nx, ns, dx, ds } = grid
  const { left, round } = sea.d
  const base = new Uint8Array(nx * ns * 4),
    data = base.slice()
  // Keep exact bounds of all writes on each row. Reuse the GPU mask
  // when the final encoded texels (including velocity) are unchanged.
  // Include the *previous* spans too so retreating hulls clear their wake.
  const words = new Uint32Array(data.buffer)
  const previous = new Uint32Array(words.length)
  const lo = new Int32Array(ns).fill(nx),
    hi = new Int32Array(ns)
  const oldLo = new Int32Array(ns).fill(nx),
    oldHi = new Int32Array(ns)
  let initial = true
  function track(x0, x1, s0, s1) {
    for (let j = s0; j < s1; j++) {
      lo[j] = Math.min(lo[j], x0)
      hi[j] = Math.max(hi[j], x1)
    }
  }
  let pixels = base
  function stamp(x, s, w, l, block = 1, vx = 0, vs = 0, piston = 0, hole = 0) {
    const x0 = Math.max(0, Math.floor((x - w / 2 - left) / dx)),
      x1 = Math.min(nx, Math.ceil((x + w / 2 - left) / dx))
    const s0 = Math.max(0, Math.floor((s - l / 2) / ds)),
      s1 = Math.min(ns, Math.ceil((s + l / 2) / ds))
    if (pixels === data) track(x0, x1, s0, s1)
    for (let j = s0; j < s1; j++)
      for (let i = x0; i < x1; i++) {
        const a = Math.abs(left + (i + 0.5) * dx - x),
          b = Math.abs((j + 0.5) * ds - s)
        const r = hole ? Math.hypot(a, b) : 0
        if (hole && (r < hole || r > w * 0.5)) continue
        const k = (i + j * nx) * 4
        const cover = Math.min(1, (w / 2 - a) / dx + 0.5, (l / 2 - b) / ds + 0.5)
        const weight = Math.round(255 * block * (block === 1 ? +(cover >= 0.5) : cover))
        if (!weight || weight < pixels[k]) continue
        pixels[k] = weight
        pixels[k + 1] = 128 + Math.round(Math.max(-126, Math.min(126, vx * 40)))
        pixels[k + 2] = 128 + Math.round(Math.max(-126, Math.min(126, vs * 40)))
        pixels[k + 3] = 128 + Math.round(Math.max(-126, Math.min(126, piston * 64)))
      }
  }
  for (const b of sea.access?.masonry ?? []) stamp(b.x, b.s, b.w, b.l)
  if (round) {
    // The Drain lining consists of twenty tangent panels on a 15 m apothem.
    for (let j = 0; j < ns; j++)
      for (let i = 0; i < nx; i++) {
        const x = left + (i + 0.5) * dx,
          y = (j + 0.5) * ds - 16
        const a = (Math.round((Math.atan2(x, y) * 10) / Math.PI) * Math.PI) / 10
        if (x * Math.sin(a) + y * Math.cos(a) >= 15)
          base.set([255, 128, 128, 128], 4 * (i + j * nx))
      }
  }
  const history = new Map()
  const drives = (sea.edges ?? []).flatMap((b) => hulls(b).map((shape) => ({ b, shape })))
  // The same swept boundary for the two thin uprights on a moving
  // tray prevents a rod from jumping between binary wall cells.
  for (const ladder of sea.access?.ladders ?? [])
    if (ladder.b.dock || ladder.b.rig?.hung) {
      for (const side of [-0.32, 0.32])
        drives.push({
          ladder,
          side,
          shape: { x: 0, w: 0.072, l: 0.072, h: D, keel: D, solid: Math.PI / 4 },
        })
    }
  const flux = drives.length ? new Float32Array(nx * ns) : null
  // The tent kernel is separable. Evaluate the two X factors and roll
  // terms once per column, then reuse them on every row. JS arithmetic is
  // double precision, so keep the scratch arrays at that precision too.
  const column = drives.length ? new Float64Array(nx * 4) : null
  // A moving solid excludes its own volume. The difference of its two
  // waterplane integrals is the swept normal flux (rear negative, bow
  // positive). Hold the local level fixed across the difference so waves
  // cannot feed themselves. Pitch and roll change draft along the hull.
  function sweep(drive, elapsed) {
    const { shape: q } = drive
    // A shallow float only entrains the water down to its keel. Use
    // that draft for both averages, keeping at least two grid cells.
    const draft = drive.b?.draft ?? (drive.ladder?.b.dock ? 0.072 : D)
    const radius = 2 * Math.min(D, Math.max(dx, ds, draft))
    const g = drive.ladder && grip(drive.ladder)
    const b = g
      ? {
          x: g.x - drive.side * drive.ladder.ds,
          s: g.s + drive.side * drive.ladder.dx,
          y: sea.sample(g.x, g.s),
          roll: 0,
          tilt: 0,
        }
      : drive.b
    const now = { x: b.x + q.x, s: b.s, y: b.y - q.keel + b.roll * q.x, r: b.roll, t: b.tilt }
    const old = drive.old ?? now
    drive.old = now
    if (!g)
      b.motion = {
        vx: (now.x - old.x) / elapsed,
        vs: (now.s - old.s) / elapsed,
        vy: (now.y - old.y - (now.r - old.r) * q.x) / elapsed,
        spin: (now.r - old.r) / elapsed,
        pitch: (now.t - old.t) / elapsed,
      }
    const level = sea.sample(now.x, now.s)
    // A through-going rail occupies the full layer on both samples.
    // Only its horizontal travel displaces water.
    if (g) old.y = now.y
    if (
      level <
      Math.min(old.y, now.y) -
        0.5 *
          (q.w * Math.max(Math.abs(old.r), Math.abs(now.r)) +
            q.l * Math.max(Math.abs(old.t), Math.abs(now.t)))
    )
      return
    const x0 = Math.max(0, Math.floor((Math.min(old.x, now.x) - left - q.w / 2 - radius) / dx))
    const x1 = Math.min(nx, Math.ceil((Math.max(old.x, now.x) - left + q.w / 2 + radius) / dx))
    const s0 = Math.max(0, Math.floor((Math.min(old.s, now.s) - q.l / 2 - radius) / ds))
    const s1 = Math.min(ns, Math.ceil((Math.max(old.s, now.s) + q.l / 2 + radius) / ds))
    track(x0, x1, s0, s1)
    const halfW = q.w / 2,
      halfL = q.l / 2
    for (let i = x0; i < x1; i++) {
      const x = left + (i + 0.5) * dx,
        u = x - now.x,
        v = x - old.x
      column[i * 4] = cover(u, q.w, radius)
      column[i * 4 + 1] = cover(v, q.w, radius)
      column[i * 4 + 2] = level - now.y - now.r * Math.min(halfW, Math.max(-halfW, u))
      column[i * 4 + 3] = level - old.y - old.r * Math.min(halfW, Math.max(-halfW, v))
    }
    for (let j = s0; j < s1; j++) {
      const s = (j + 0.5) * ds,
        u = s - now.s,
        v = s - old.s
      const aRow = cover(u, q.l, radius),
        bRow = cover(v, q.l, radius)
      const aPitch = now.t * Math.min(halfL, Math.max(-halfL, u))
      const bPitch = old.t * Math.min(halfL, Math.max(-halfL, v))
      for (let i = x0; i < x1; i++) {
        const k = j * nx + i
        if (data[k * 4] === 255) continue
        const a =
          column[i * 4] * aRow * Math.min(q.h, Math.max(0, column[i * 4 + 2] + aPitch)) * q.solid
        const b0 =
          column[i * 4 + 1] *
          bRow *
          Math.min(q.h, Math.max(0, column[i * 4 + 3] + bPitch)) *
          q.solid
        if (!a && !b0) continue
        flux[k] += (a - b0) / elapsed
        // G=255 reserves a swept cell. BA encode signed m/s at 1/8192.
        const rate = Math.max(0, Math.min(65535, 32768 + Math.round(flux[k] * 8192)))
        data[4 * k] = Math.min(254, Math.round(data[4 * k] + (255 * a) / D))
        data[4 * k + 1] = 255
        data[4 * k + 2] = rate >> 8
        data[4 * k + 3] = rate & 255
      }
    }
  }
  // Keep a dirty rectangle per horizontal slab, including cleared texels.
  // Before the first dynamic sweep the GPU can already hold the static base.
  const patches = Array.from({ length: Math.ceil(ns / 64) }, () => ({}))
  return {
    patches,
    prime() {
      data.set(base)
      previous.set(words)
      initial = false
    },
    base,
    data,
    update(ticks = 1) {
      data.set(base)
      pixels = data
      lo.fill(nx)
      hi.fill(0)
      for (const l of sea.access?.ladders ?? []) {
        if (l.b.dock || l.b.rig?.hung) continue
        const { x, s } = grip(l)
        for (const side of [-0.32, 0.32]) {
          // Keep sub-cell rods impermeable on the coarsest grid.
          stamp(
            x - l.ds * side,
            s + l.dx * side,
            Math.max(dx, 0.072),
            Math.max(ds, 0.072),
            1,
            l.b.rig?.vx,
            l.b.rig?.vs,
          )
        }
      }
      for (const b of sea.cables ?? [])
        for (const f of b.floats) {
          // Fractional obstruction below the waterplane. The vertical
          // piston vanishes when fully submerged (constant volume).
          const d = (f.level ?? 0) - f.y
          const contact = Math.sqrt(Math.max(0, 1 - (d / 0.173) ** 2))
          if (f.wet > 0)
            stamp(
              f.x,
              f.s,
              0.192,
              1 / 6,
              Math.min(0.6, 0.1 + 0.065 * f.wet),
              f.vx,
              0,
              -f.vy * contact * 2,
            )
        }
      if (flux) {
        flux.fill(0)
        for (const drive of drives) sweep(drive, ticks * dt)
      }
      for (const b of sea.bodies ?? []) {
        if (b.dock || b.type === 'pad' || b.rig.hung) continue
        const { x, s, w, l, type } = b
        const old = history.get(b) ?? b
        const elapsed = ticks * dt
        const vx = (x - old.x) / elapsed,
          vs = (s - old.s) / elapsed,
          vz = (old.y - b.y) / elapsed
        if (old === b) history.set(b, { x, s, y: b.y })
        else {
          old.x = x
          old.s = s
          old.y = b.y
        }
        // Surface floats reflect part of the flux, transmitting the rest
        // underneath. Account for immersion and retain the ring aperture.
        const ring = type === 'ring'
        stamp(
          x,
          s,
          ring ? 1.74 : w,
          ring ? 1.74 : l,
          type === 'noodle' ? 0.28 : 0.61,
          vx,
          vs,
          vz,
          ring ? 0.48 : 0,
        )
      }
      for (const rect of patches) {
        rect.left = nx
        rect.right = 0
        rect.top = ns
        rect.bottom = 0
      }
      let changed = initial
      if (initial) previous.set(words)
      for (let j = 0; j < ns; j++) {
        const end = j * nx + Math.max(hi[j], oldHi[j])
        for (let i = j * nx + Math.min(lo[j], oldLo[j]); i < end; i++) {
          if (words[i] === previous[i]) continue
          const rect = patches[j >> 6]
          const x = i - j * nx
          rect.left = Math.min(rect.left, x)
          rect.right = Math.max(rect.right, x + 1)
          rect.top = Math.min(rect.top, j)
          rect.bottom = j + 1
          previous[i] = words[i]
          changed = true
        }
      }
      oldLo.set(lo)
      oldHi.set(hi)
      initial = false
      return changed
    },
  }
}
