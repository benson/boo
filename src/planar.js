import * as T from 'three'

// A reflected ray from below has to cross the water plane before it can
// see the room. Clip that plane against the view, retaining a wide apron
// for reflected service bays, the slide, rough mips and rays bent by chop.
// Return the surviving polygon in NDC, before the oblique depth clip.
const verts = new Float32Array(16 * 3)
const geometry = new T.BufferGeometry()
const position = new T.BufferAttribute(verts, 3).setUsage(T.DynamicDrawUsage)
geometry.setAttribute('position', position)
geometry.setIndex(Array.from({ length: 14 }, (_, i) => [0, i + 1, i + 2]).flat())
export const aperture = new T.Mesh(
  geometry,
  new T.ShaderMaterial({
    colorWrite: false,
    depthTest: false,
    depthWrite: false,
    stencilWrite: true,
    stencilFunc: T.AlwaysStencilFunc,
    stencilRef: 1,
    stencilZPass: T.ReplaceStencilOp,
    vertexShader: 'void main(){gl_Position=vec4(position,1.);}',
    fragmentShader: 'void main(){gl_FragColor=vec4(0.);}',
  }),
)
aperture.frustumCulled = false
aperture.renderOrder = -100000
aperture.onAfterRender = (r) => {
  if (!masking) return
  const stencil = r.state.buffers.stencil,
    gl = r.getContext()
  stencil.setFunc(gl.EQUAL, 1, 255)
  stencil.setOp(gl.KEEP, gl.KEEP, gl.KEEP)
  stencil.setLocked(true)
}
let masking = false
let src = new Float64Array(32),
  dst = new Float64Array(32)
function clip(n, a, b, c) {
  let m = 0
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const p = src[j] * a + src[j + 1] * b + c,
      q = src[i] * a + src[i + 1] * b + c
    if (p < 0 !== q < 0) {
      const t = p / (p - q)
      dst[m++] = src[j] + t * (src[i] - src[j])
      dst[m++] = src[j + 1] + t * (src[i + 1] - src[j + 1])
    }
    if (q >= 0) {
      dst[m++] = src[i]
      dst[m++] = src[i + 1]
    }
  }
  const tmp = src
  src = dst
  dst = tmp
  return m
}
const screen = [-1, -1, 1, -1, 1, 1, -1, 1]
function bounds(cam, length) {
  const e = cam.matrixWorld.elements,
    p = cam.projectionMatrix.elements
  const x = e[1] / p[0],
    y = e[5] / p[5],
    z = -e[9],
    d = -e[13]
  src.set(screen)
  let n = clip(8, x, y, z)
  // At the intersection, x = eye.x + d * ray.x/ray.y (and similarly z).
  for (let k = 0; k < 4; k++) {
    const i = k < 2 ? 0 : 2,
      sign = k % 2 ? -1 : 1
    const side = (i === 0 ? 26 : k === 2 ? length + 26 : 26) + sign * e[12 + i]
    n = clip(
      n,
      x * side + (sign * d * e[i]) / p[0],
      y * side + (sign * d * e[4 + i]) / p[5],
      z * side - sign * d * e[8 + i],
    )
  }
  return n
}
const clear = new T.Color()
export function restrictPlanar(renderer, scene, cam, length) {
  const rt = renderer.getRenderTarget()
  const n = bounds(cam, length)
  let left = 1,
    right = -1,
    bottom = 1,
    top = -1,
    area = 0
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
    const x = src[i],
      y = src[i + 1]
    left = Math.min(left, x)
    right = Math.max(right, x)
    bottom = Math.min(bottom, y)
    top = Math.max(top, y)
    area += src[j] * y - src[j + 1] * x
    position.setXYZ(i / 2, x, y, 0)
  }
  if (area > 7.92) return renderer.render(scene, cam)
  const old = scene.background,
    alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(old, 1)
  renderer.clear()
  renderer.setClearColor(clear, alpha)
  if (!n) return
  const w = rt.width / 2,
    h = rt.height / 2
  renderer.setScissor(
    Math.floor((1 + left) * w),
    Math.floor((1 + bottom) * h),
    Math.ceil((right - left) * w) + 1,
    Math.ceil((top - bottom) * h) + 1,
  )
  renderer.setScissorTest(true)
  scene.background = null
  renderer.autoClear = false
  // Skip the stencil draw if the rectangle is already tight.
  masking = (right - left) * (top - bottom) - area * 0.5 > 0.035
  if (masking) {
    position.needsUpdate = true
    geometry.setDrawRange(0, (n / 2 - 2) * 3)
    scene.add(aperture)
  }
  try {
    renderer.render(scene, cam)
  } finally {
    if (masking) {
      scene.remove(aperture)
      const s = renderer.state.buffers.stencil
      s.setLocked(false)
      s.setTest(false)
      masking = false
    }
    renderer.setScissorTest(false)
    scene.background = old
    renderer.autoClear = true
  }
}
