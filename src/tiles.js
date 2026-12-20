// Only invalidate scratch depth while its framebuffer is still bound. Colour
// is always consumed. Refraction depth is sampled by water and gaze.
const depth = []
// Tighten the row range with lateral clipping in 32-row bands. Preserve
// every surviving triangle and its original order. Snap outwards so small
// camera movements usually reuse the previous index upload.
export function clipBands(planes, length, halfWidth, height, geometry, shared) {
  const { widthSegments: cols, heightSegments: rows } = geometry.parameters
  const cache = geometry.userData
  const source = (cache.source ??= geometry.index)
  if (shared) {
    geometry.index = source
    geometry.setDrawRange(0, Infinity)
    return true
  }
  const ranges = (cache.ranges ??= new Int32Array(Math.ceil(rows / 32) * 2).fill(-1))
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
    if (lo !== ranges[i] || hi !== ranges[i + 1]) dirty = true
    ranges[i] = lo
    ranges[i + 1] = hi
  }
  const index = (geometry.index = cache.compact ??= source.clone())
  if (dirty) {
    let at = 0
    for (let row = 0; row < rows; row++) {
      const i = (row >> 5) * 2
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
export function retireDepth(renderer) {
  const target = renderer.getRenderTarget()
  if (!target?.depthBuffer || target.depthTexture) return
  const gl = renderer.getContext()
  depth[0] = gl.DEPTH_ATTACHMENT
  gl.invalidateFramebuffer(gl.DRAW_FRAMEBUFFER, depth)
}
