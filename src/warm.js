import * as T from 'three'
import { complete, drained, nextFrame, progress } from './startup.js'

// Use the actual formats (including MRT count and MSAA) but private small
// attachments. No warm draw can mutate a previous room's water or history.
const scratch = new Map()
function target(kind) {
  if (kind === 'display') return null
  if (!scratch.has(kind)) {
    const [precision, count, samples] = kind.split('/')
    const type = precision.includes('32')
      ? T.FloatType
      : precision.includes('16')
        ? T.HalfFloatType
        : T.UnsignedByteType
    scratch.set(
      kind,
      new T.WebGLRenderTarget(4, 4, {
        type,
        format: precision.startsWith('red')
          ? T.RedFormat
          : precision.startsWith('rg')
            ? T.RGFormat
            : T.RGBAFormat,
        count: Number(count) || 1,
        samples: Number(samples) || 0,
        resolveDepthBuffer: false,
      }),
    )
  }
  return scratch.get(kind)
}

const uploaded = new WeakMap()
function forget({ target }) {
  uploaded.delete(target)
  target.removeEventListener('dispose', forget)
}
export function textures(objects) {
  const maps = new Set()
  function add(tex) {
    if (
      tex?.isTexture &&
      !tex.isRenderTargetTexture &&
      !tex.isDepthTexture &&
      tex.image &&
      tex.version > 0 &&
      uploaded.get(tex) !== tex.version
    )
      maps.add(tex)
  }
  for (const object of objects) {
    const m = object.material
    if (!m) continue
    for (const v of Object.values(m)) add(v)
    for (const u of Object.values(m.uniforms ?? {})) add(u?.value)
  }
  return [...maps]
}
export async function upload(renderer, maps, notify) {
  let previous = performance.now(),
    bytes = 0
  for (const [i, tex] of maps.entries()) {
    const size = tex.image.width * tex.image.height * 4
    if (i && (bytes + size > 4 * 1024 * 1024 || performance.now() - previous > 2)) {
      await nextFrame()
      previous = performance.now()
      bytes = 0
    }
    renderer.initTexture(tex)
    uploaded.set(tex, tex.version)
    tex.addEventListener('dispose', forget)
    bytes += size
    notify((i + 1) / maps.length)
  }
}

// Flatten hidden and out-of-frustum objects, including peeker poses. Borrow
// the real material, geometry, attributes and instance buffers without
// reparenting live objects or dispatching scene callbacks.
function proxy(source, material) {
  const item = Object.create(source)
  item.children = []
  item.visible = true
  item.frustumCulled = false
  item.matrixAutoUpdate = false
  item.matrixWorldAutoUpdate = false
  item.layers = new T.Layers()
  item.material = material
  if (item.isInstancedMesh) item.count = 1
  return item
}
export function collect(root) {
  const list = []
  root.traverse((o) => {
    if (!o.material || !o.layers.mask) return
    for (const m of [o.material].flat()) list.push(proxy(o, m))
  })
  return list
}

const prepared = new WeakMap()
export async function warmBatch(renderer, camera, batches, min, max) {
  const gl = renderer.getContext()
  const draws = []
  for (const [kind, items, world] of batches) {
    const rt = target(kind)
    renderer.setRenderTarget(rt)
    const stage = new T.Scene()
    if (world) {
      stage.fog = world.fog
      stage.environment = world.environment
      for (const o of world.children) if (o.isLight) stage.children.push(o)
    }
    const objects = items.map((o) => proxy(o, o.material))
    stage.children.push(...objects)
    renderer.compile(stage, camera)
    const representatives = []
    for (const o of objects) {
      const program = renderer.properties.get(o.material).currentProgram
      if (!program) continue
      let passes = prepared.get(program)
      if (!passes) prepared.set(program, (passes = new Set()))
      const key =
        kind + ':' + o.material.blending + ':' + o.material.transparent + ':' + o.material.side
      if (!passes.has(key)) {
        passes.add(key)
        representatives.push(o)
      }
    }
    stage.children = stage.children.filter((o) => o.isLight).concat(representatives)
    if (representatives.length) draws.push({ stage, rt })
  }
  renderer.setRenderTarget(null)
  const range = max - min
  await complete(renderer, (f) => progress(min + range * 0.8 * f, 'Linking shaders'))
  for (const [i, { stage, rt }] of draws.entries()) {
    renderer.setRenderTarget(rt)
    if (!rt) {
      renderer.setScissor(0, 0, 4, 4)
      renderer.setScissorTest(true)
    }
    // Some particle and light draws have no 'position' and start at
    // zero live elements. Force a nonempty submission on the scratch FBO.
    const ranges = new Map()
    try {
      for (const o of stage.children) {
        const g = o.geometry
        if (!g || ranges.has(g)) continue
        ranges.set(g, [g.drawRange, g.instanceCount])
        if (g.isInstancedBufferGeometry) g.instanceCount = 1
        g.drawRange = { start: 0, count: o.isPoints ? 1 : 3 }
      }
      renderer.render(stage, camera)
    } finally {
      for (const [g, [range, count]] of ranges) {
        g.drawRange = range
        if (g.isInstancedBufferGeometry) g.instanceCount = count
      }
      renderer.setScissorTest(false)
      renderer.setRenderTarget(null)
    }
    progress(min + range * (0.8 + (0.2 * (i + 1)) / draws.length), 'Warming render passes')
    if (i % 4 === 3) await nextFrame()
  }
  await drained(gl)
}

// Three creates PMREM's hidden cube conversion and GGX filter materials
// during its first environment lookup. Queue them against the matching
// target first, holding their program references through the real bake.
export async function prelinkProbe(renderer, texture) {
  const prepare = Object.create(renderer)
  prepare.render = (object, cam) => renderer.compile(object, cam)
  const pmrem = new T.PMREMGenerator(prepare)
  const rt = pmrem.fromCubemap(texture)
  await complete(renderer, (f) => progress(0.62 + 0.04 * f, 'Linking reflections'))
  return {
    texture: rt.texture,
    dispose() {
      rt.dispose()
      pmrem.dispose()
    },
  }
}
