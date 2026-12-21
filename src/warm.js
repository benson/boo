import { idleFrame, chunk } from './idle.js'
import * as T from 'three'
import { complete, drained, progress } from './startup.js'

// Use the actual formats (including MRT count and MSAA) but private small
// attachments. No warm draw can mutate a previous room's water or history.
const scratch = new Map()
function target(kind) {
  if (kind === 'display') return null
  if (!scratch.has(kind)) {
    const [precision, count, samples, depth] = kind.split('/')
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
        depthBuffer: depth !== 'none',
        stencilBuffer: depth === 'stencil',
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
// A room never uploads speculative GPU textures during play. During
// the loading screen allow eight small transfers per idle slice.
const ready = new WeakSet()
export async function upload(renderer, maps, notify) {
  let bytes = 0,
    previous = performance.now()
  const gl = renderer.getContext?.()
  if (gl && maps.length) await idleFrame()
  for (const [i, tex] of maps.entries()) {
    const { width, height } = tex.image
    const row = width * 4,
      size = row * height
    const tiled =
      gl &&
      size > chunk &&
      typeof ImageBitmap !== 'undefined' &&
      tex.image instanceof ImageBitmap &&
      tex.format === T.RGBAFormat &&
      tex.type === T.UnsignedByteType &&
      !tex.mipmaps.length
    if (!tiled) {
      if (i && (bytes + size > chunk * 8 || performance.now() - previous > 2)) {
        await idleFrame()
        previous = performance.now()
        bytes = 0
      }
      renderer.initTexture(tex)
      bytes += size
    } else {
      // Let Three own the storage, cache key, sampler state and disposal.
      // dataReady=false reserves immutable storage without a whole-image copy.
      const source = tex.source
      source.dataReady = false
      try {
        renderer.initTexture(tex)
      } finally {
        source.dataReady = true
      }
      const handle = renderer.properties.get(tex).__webglTexture
      if (!ready.has(handle)) {
        const rows = Math.max(1, Math.floor(chunk / row))
        for (let y = 0; y < height; y += rows) {
          const h = Math.min(height - y, rows)
          if (bytes + h * row > chunk * 8 || performance.now() - previous > 2) {
            await idleFrame()
            previous = performance.now()
            bytes = 0
          }
          renderer.state.bindTexture(gl.TEXTURE_2D, handle)
          gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y)
          try {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, width, h, gl.RGBA, gl.UNSIGNED_BYTE, tex.image)
            if (y + h === height && tex.generateMipmaps) gl.generateMipmap(gl.TEXTURE_2D)
          } finally {
            gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0)
            renderer.state.unbindTexture()
          }
          bytes += h * row
        }
        ready.add(handle)
      }
    }
    uploaded.set(tex, tex.version)
    tex.addEventListener('dispose', forget)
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
  item.onBeforeRender = T.Object3D.prototype.onBeforeRender
  item.onAfterRender = T.Object3D.prototype.onAfterRender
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
      // Link identity alone misses Metal pipelines differing in the
      // vertex layout, target attachments or material state.
      const m = o.material
      const key = [
        kind,
        m.id,
        o.geometry.id,
        o.isInstancedMesh && o.id,
        m.blending,
        m.blendSrc,
        m.blendDst,
        m.blendEquation,
        m.side,
        m.depthFunc,
        m.depthTest,
        m.depthWrite,
        m.colorWrite,
        m.stencilWrite,
        m.stencilFunc,
        m.stencilZPass,
        m.transparent,
        m.alphaToCoverage,
        o.isInstancedMesh,
        o.isPoints,
        ...Object.values(o.geometry.attributes).map((a) => a.array?.constructor.name + a.itemSize),
      ].join(':')
      if (!passes.has(key)) {
        passes.add(key)
        representatives.push(o)
      }
    }
    const lights = stage.children.filter((o) => o.isLight)
    for (let i = 0; i < representatives.length; i += 24) {
      const group = representatives.slice(i, i + 24)
      draws.push({ stage, rt, children: lights.concat(group) })
      // Submit alternate indices through Three's VAO cache, once per buffer.
      for (const o of group) {
        for (const index of o.warmIndices ?? [])
          draws.push({ stage, rt, children: [...lights, o], index })
        if (o.warmIndices) o.warmIndices.length = 0
      }
    }
  }
  renderer.setRenderTarget(null)
  const range = max - min
  await complete(renderer, (f) => progress(min + range * 0.8 * f, 'Linking shaders'))
  let start = -Infinity
  for (const [i, { stage, rt, children, index }] of draws.entries()) {
    if (performance.now() - start >= 3) {
      await idleFrame()
      start = performance.now()
    }
    stage.children = children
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
        ranges.set(g, [g.drawRange, g.instanceCount, g.index])
        if (index) g.index = index
        if (g.isInstancedBufferGeometry) g.instanceCount = 1
        g.drawRange = { start: 0, count: o.isPoints ? 1 : 3 }
      }
      renderer.render(stage, camera)
    } finally {
      for (const [g, [range, count, original]] of ranges) {
        g.index = original
        g.drawRange = range
        if (g.isInstancedBufferGeometry) g.instanceCount = count
      }
      renderer.setScissorTest(false)
      renderer.setRenderTarget(null)
    }
    progress(min + range * (0.8 + (0.2 * (i + 1)) / draws.length), 'Warming render passes')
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
