// The solver owns east/south faces. A packet consists of a signed count
// and signed sums of vx, vy, vs in 1/4096 m/s units. Deposit once, on
// unblocked cells, preserving the integral even at the edge of a mask.
export const side = 48,
  area = side ** 2,
  patch = 192
export const budgets = [
  { zones: 1, slots: 18432, dx: 0.12 },
  { zones: 2, slots: 36864, dx: 0.1 },
  { zones: 4, slots: 50688, dx: 0.08 },
]
export function deposit(out, packet, origins, config, grid, depth, bounds) {
  const { dx, ds, nx, ns, left, mask } = grid
  const scale = (config.dx / 2) ** 3 / (dx * ds)
  const cells = new Int32Array(25),
    weights = new Float64Array(25)
  out.fill(0)
  let balance = 0,
    exchanged = 0,
    changed = false
  for (let z = 0; z < origins.length; z++) {
    const o = origins[z]
    const x0 = Math.floor((o.x - left) / dx) - 6,
      s0 = Math.floor(o.s / ds) - 6
    o.cell = [x0, s0]
    for (let k = 0; k < area; k++) {
      const b = (z * area + k) * 4,
        m = packet[b]
      if (!m && !packet[b + 1] && !packet[b + 2] && !packet[b + 3]) continue
      changed = true
      balance += m
      exchanged += Math.abs(m)
      const x = (o.x + (k % side) * config.dx - left) / dx - 0.5
      const s = (o.s + Math.floor(k / side) * config.dx) / ds - 0.5
      let total = 0,
        east = 0,
        south = 0,
        n = 0
      const open = (i, j) => i < nx && j < ns && mask[4 * (j * nx + i)] !== 255
      // A returned particle can be inside a subcell ladder or pillar.
      // Expand the search until the nearest fluid stencil is found.
      for (let radius = 2; !n && radius <= patch; radius++) {
        for (
          let j = Math.max(0, s0, Math.round(s) - radius);
          j <= Math.min(ns - 1, s0 + patch - 1, Math.round(s) + radius);
          j++
        )
          for (
            let i = Math.max(0, x0, Math.round(x) - radius);
            i <= Math.min(nx - 1, x0 + patch - 1, Math.round(x) + radius);
            i++
          ) {
            if (
              radius > 2 &&
              Math.max(Math.abs(i - Math.round(x)), Math.abs(j - Math.round(s))) !== radius
            )
              continue
            if (!open(i, j) || n >= 25) continue
            const w = 1 / (1 + ((x - i) ** 2 + (s - j) ** 2) * 0.6) ** 2
            total += w
            if (open(i + 1, j)) east += w
            if (open(i, j + 1)) south += w
            cells[n] = 4 * ((z * patch + j - s0) * patch + i - x0)
            weights[n++] = w
          }
      }
      if (!n) throw Error('No wet receiver in the particle patch')
      for (let i = 0; i < n; i++) {
        const w = (scale * weights[i]) / total,
          a = cells[i]
        if (bounds) {
          const rect = bounds[z]
          const row = Math.floor(a / (4 * patch))
          const col = (a / 4) % patch
          rect.left = Math.min(rect.left, col)
          rect.top = Math.min(rect.top, row)
          rect.right = Math.max(rect.right, col + 1)
          rect.bottom = Math.max(rect.bottom, row + 1)
        }
        out[a] += m * w
        // Momentum uses staggered face areas. Do not bury it inside
        // solid cells. A fully enclosed pocket transfers it to the wall.
        const local = a / 4 - z * patch * patch
        const ix = x0 + (local % patch),
          js = s0 + Math.floor(local / patch)
        if (east && open(ix + 1, js))
          out[a + 1] += (packet[b + 1] * w * total) / (east * 4096 * depth)
        if (south && open(ix, js + 1))
          out[a + 2] += (packet[b + 3] * w * total) / (south * 4096 * depth)
        out[a + 3] += (packet[b + 2] * w) / 4096
      }
    }
  }
  return { balance, exchanged, changed }
}

// Signed planar distance and outward normal of an oriented box. The
// vertical extrusion is resolved at each occupied grid node in WGSL.
export function rasterSolid(
  out,
  z,
  o,
  dx,
  x,
  s,
  w,
  l,
  bottom,
  top,
  vx = 0,
  vy = 0,
  vs = 0,
  angle = 0,
  radius = 0,
) {
  const co = Math.cos(angle),
    si = Math.sin(angle)
  const halfX = 0.5 * (Math.abs(w * co) + Math.abs(l * si)) + 0.45
  const halfS = 0.5 * (Math.abs(w * si) + Math.abs(l * co)) + 0.45
  for (
    let j = Math.max(0, Math.ceil((s - o.s - halfS) / dx));
    j <= Math.min(47, (s - o.s + halfS) / dx);
    j++
  )
    for (
      let i = Math.max(0, Math.ceil((x - o.x - halfX) / dx));
      i <= Math.min(47, (x - o.x + halfX) / dx);
      i++
    ) {
      const X = o.x + i * dx - x,
        S = o.s + j * dx - s
      const a = X * co + S * si,
        b = S * co - X * si
      const A = Math.abs(a) - w * 0.5 + radius,
        B = Math.abs(b) - l * 0.5 + radius
      const d = Math.min(0, Math.max(A, B)) + Math.hypot(Math.max(0, A), Math.max(0, B)) - radius
      const k = (z * area + 48 * j + i) * 16
      if (d >= out[k + 8]) continue
      let u = 0,
        v = 0
      if (A > 0 && B > 0) {
        u = A / (d + radius)
        v = B / (d + radius)
      } else if (A > B) u = 1
      else v = 1
      u *= a >= 0 ? 1 : -1
      v *= b >= 0 ? 1 : -1
      out[k + 8] = d
      out[k + 9] = bottom - o.y
      out[k + 10] = top - o.y
      out[k + 11] = vy
      out[k + 12] = co * u - si * v
      out[k + 13] = si * u + co * v
      out[k + 14] = vx
      out[k + 15] = vs
    }
}
