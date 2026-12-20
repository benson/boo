// Only invalidate scratch depth while its framebuffer is still bound. Colour
// is always consumed. Refraction depth is sampled by water and gaze.
const depth = []
// Tighten the row range with lateral clipping in 32-row bands. Preserve
// full transverse resolution even in distant bands. Snap outwards so small
// camera movements usually reuse the previous index upload.
export function clipBands(planes, length, halfWidth, height, geometry, shared, camera, pixels) {
  const { widthSegments: cols, heightSegments: rows } = geometry.parameters
  const cache = geometry.userData
  const source = (cache.source ??= geometry.index)
  if (shared) {
    geometry.index = source
    geometry.setDrawRange(0, Infinity)
    return true
  }
  const ranges = (cache.ranges ??= new Int32Array(Math.ceil(rows / 32) * 2).fill(-1))
  const steps = (cache.steps ??= new Uint8Array(Math.ceil(rows / 32)))
  // Project one along-pool cell onto the image. Coarsen only the
  // foreshortened axis and share every vertex at band boundaries.
  // Shading (including normals) still samples the full solver textures.
  const pitch = camera
    ? (pixels *
        0.5 *
        camera.projectionMatrix.elements[5] *
        (Math.abs(camera.position.y) + 0.4) *
        length) /
      rows
    : Infinity
  const first = geometry.drawRange.start / (6 * cols)
  const end = first + geometry.drawRange.count / (6 * cols)
  let dirty = false
  for (let i = 0, row = 0; row < rows; row += 32, i += 2) {
    const z = length * (row / rows - 1)
    const far = length * (Math.min(rows, row + 32) / rows - 1)
    let left = -halfWidth,
      right = halfWidth
    for (const { normal: n, constant } of planes) {
      const d = constant + Math.abs(n.y) * height + n.z * (n.z > 0 ? far : z)
      if (n.x > 0) left = Math.max(left, -d / n.x)
      if (n.x < 0) right = Math.min(right, -d / n.x)
    }
    const culled = left > right || row >= end || row + 32 <= first
    const lo = culled
      ? 0
      : Math.max(0, 32 * Math.floor((((left / halfWidth + 1) * cols) / 2 - 1) / 32))
    const hi = culled
      ? 0
      : Math.min(cols, 32 * Math.ceil((((right / halfWidth + 1) * cols) / 2 + 1) / 32))
    const d = camera ? Math.max(0, z - camera.position.z, camera.position.z - far) : 0
    const step = pitch < 0.15 * d * d ? 4 : pitch < 0.45 * d * d ? 2 : 1
    if (lo !== ranges[i] || hi !== ranges[i + 1] || steps[i / 2] !== step) dirty = true
    steps[i / 2] = step
    ranges[i] = lo
    ranges[i + 1] = hi
  }
  const index = (geometry.index = cache.compact ??= source.clone())
  if (dirty) {
    let at = 0
    for (let row = 0, step; row < rows; row += step) {
      const i = (row >> 5) * 2
      step = Math.min(steps[i / 2], rows - row)
      if (step > 1) {
        for (let x = ranges[i]; x < ranges[i + 1]; x++) {
          const a = row * (cols + 1) + x,
            b = a + step * (cols + 1)
          index.array[at++] = a
          index.array[at++] = b
          index.array[at++] = a + 1
          index.array[at++] = b
          index.array[at++] = b + 1
          index.array[at++] = a + 1
        }
        continue
      }
      const lo = (row * cols + ranges[i]) * 6
      const hi = (row * cols + ranges[i + 1]) * 6
      if (hi === lo) continue
      index.array.set(source.array.subarray(lo, hi), at)
      at += hi - lo
    }
    index.clearUpdateRanges()
    if (at) index.addUpdateRange(0, at)
    index.needsUpdate = true
    cache.count = at
  }
  geometry.setDrawRange(0, cache.count)
  return cache.count > 0
}
// Conservatively clip complete grid rows against each frustum half-space.
// For an oblique plane the box corner furthest along its normal bounds
// the entire row. The vertex shader can displace vertices only in Y.
export function waterRows(planes, length, halfWidth, height, geometry) {
  let from = 0,
    to = length
  for (const { normal: n, constant } of planes) {
    const max = constant + Math.abs(n.x) * halfWidth + Math.abs(n.y) * height
    if (n.z > 0) to = Math.min(to, max / n.z)
    else if (n.z < 0) from = Math.max(from, max / n.z)
    else if (max < 0) return false
  }
  if (to < from) return false
  const { widthSegments, heightSegments } = geometry.parameters
  const first = Math.max(0, Math.floor((1 - to / length) * heightSegments) - 1)
  const end = Math.min(heightSegments, Math.ceil((1 - from / length) * heightSegments) + 1)
  geometry.setDrawRange(first * widthSegments * 6, (end - first) * widthSegments * 6)
  return true
}
// Project the water slab enlarged by the longest sampling ray. The
// 10th SSR probe travels 6.1232 m, always upwards. Transmission travels
// at most 1.2 m. Clip the twelve box edges at the near plane before the
// divide, then include the bilinear footprint. A close camera can require
// the entire frame even if the water itself covers only the bottom half.
export function sourceRect(rect, matrix, length, height, near, w, h) {
  const m = matrix.elements
  let minX = 1,
    minY = 1,
    maxX = -1,
    maxY = -1
  function project(x, y, z, d) {
    const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) / d
    const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) / d
    minX = Math.min(minX, u)
    maxX = Math.max(maxX, u)
    minY = Math.min(minY, v)
    maxY = Math.max(maxY, v)
  }
  const reach = 6.13
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? 1 : -1) * (11 + reach)
    const y = i & 2 ? height + reach : -height - 1.2
    const z = i & 4 ? reach : -length - reach
    const d = m[3] * x + m[7] * y + m[11] * z + m[15]
    if (d < near) continue
    project(x, y, z, d)
    if (d - 2 * x * m[3] < near) project(x + (near - d) / m[3], y, z, near)
    if (d + (reach - 1.2 - 2 * y) * m[7] < near) project(x, y + (near - d) / m[7], z, near)
    if (d + (-length - 2 * z) * m[11] < near) project(x, y, z + (near - d) / m[11], near)
  }
  const left = Math.max(0, Math.floor((1 + minX) * w * 0.5) - 2)
  const bottom = Math.max(0, Math.floor((1 + minY) * h * 0.5) - 2)
  const right = Math.min(w, Math.ceil((1 + maxX) * w * 0.5) + 2)
  const top = Math.min(h, Math.ceil((1 + maxY) * h * 0.5) + 2)
  if (right <= left || top <= bottom) return rect.set(0, 0, w, h)
  return rect.set(left, bottom, right - left, top - bottom)
}
export function retireDepth(renderer) {
  const target = renderer.getRenderTarget()
  if (!target?.depthBuffer || target.depthTexture) return
  const gl = renderer.getContext()
  depth[0] = gl.DEPTH_ATTACHMENT
  gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, depth)
}
