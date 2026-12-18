import { grip } from './swimming.js'
import { dt } from './waves.js'

// Horizontal section in hall metres. R is the blocked fraction of the
// water column, GB are wall velocities, A the vertical piston speed.
// Rasterize the exported Bath footings once. Reuse the same collider
// and rail transforms as the models for the moving section each tick.
export function section(sea, grid) {
  const { nx, ns, dx, ds } = grid
  const { left, round } = sea.d
  const base = new Uint8Array(nx * ns * 4),
    data = base.slice()
  let pixels = base
  function stamp(x, s, w, l, block = 1, vx = 0, vs = 0, piston = 0, hole = 0) {
    const x0 = Math.max(0, Math.floor((x - w / 2 - left) / dx)),
      x1 = Math.min(nx, Math.ceil((x + w / 2 - left) / dx))
    const s0 = Math.max(0, Math.floor((s - l / 2) / ds)),
      s1 = Math.min(ns, Math.ceil((s + l / 2) / ds))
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
  return {
    base,
    data,
    update(ticks = 1) {
      data.set(base)
      pixels = data
      for (const l of sea.access?.ladders ?? []) {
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
      for (const b of sea.bodies ?? []) {
        const { x, s, w, l, type, rig: r } = b
        const old = history.get(b) ?? b
        const elapsed = ticks * dt
        const vx = (x - old.x) / elapsed,
          vs = (s - old.s) / elapsed,
          vz = (old.y - b.y) / elapsed
        history.set(b, { x, s, y: b.y })
        // Surface floats reflect part of the flux, transmitting the rest
        // underneath. Account for immersion and retain the ring aperture.
        if (r.hung) {
          if (sea.sample(x, s) < b.y - 0.36) continue
          stamp(x, s, w, l, 0.44, vx, vs, vz)
        } else if (type === 'pad') {
          for (const side of [-0.514, 0.514]) stamp(x + side, s, 0.4, 1.04, 0.57, vx, vs, vz)
        } else {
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
      }
    },
  }
}
