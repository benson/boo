// Only invalidate scratch depth while its framebuffer is still bound. Colour
// is always consumed. Refraction depth is sampled by water and gaze.
const depth = []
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
