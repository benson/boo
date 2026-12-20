import { startup, nextFrame } from './startup.js'
import archive from './pipelines.json' with { type: 'json' }

// Stable across program link order, hot loads and the production minifier.
function stamp(text) {
  let a = 2166136261,
    b = 5381
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = Math.imul(b, 33) ^ c
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
const ids = new WeakMap(),
  attrs = new WeakMap()
export const pipelines = { cold: [], replayed: 0, seen: new Map(), warmed: new Set() }
const flags = [
  'BLEND',
  'DEPTH_TEST',
  'STENCIL_TEST',
  'CULL_FACE',
  'SAMPLE_ALPHA_TO_COVERAGE',
  'POLYGON_OFFSET_FILL',
]
const setters = [
  'blendEquationSeparate',
  'blendFuncSeparate',
  'depthFunc',
  'depthMask',
  'stencilFunc',
  'stencilMask',
  'stencilOp',
  'colorMask',
  'cullFace',
  'frontFace',
  'polygonOffset',
]
export function watchPipelines(renderer, trace) {
  const g = renderer.getContext(),
    sources = new WeakMap()
  const hook = (key, fn) => {
    const native = g[key]
    g[key] = function (...args) {
      fn(...args)
      return native.apply(g, args)
    }
  }
  hook('shaderSource', (sh, s) => sources.set(sh, stamp(s)))
  hook('attachShader', (p, sh) => ids.set(p, (ids.get(p) || '') + sources.get(sh)))
  if (!trace) return
  window.booPipelines = pipelines
  const get = g.getAttribLocation.bind(g)
  g.getAttribLocation = (p, name) => {
    const index = get(p, name)
    if (!attrs.has(p)) attrs.set(p, [])
    attrs.get(p)[index] = name
    return index
  }
  const vaos = new WeakMap(),
    formats = new WeakMap(),
    fbos = new WeakMap(),
    textures = new Map()
  let program,
    vao,
    fbo,
    unit = 0,
    rb
  hook('useProgram', (p) => (program = p))
  hook('bindVertexArray', (v) => {
    if (v && !vaos.has(v)) vaos.set(v, { a: [] })
    vao = vaos.get(v)
  })
  for (const fn of ['vertexAttribPointer', 'vertexAttribIPointer'])
    hook(fn, (i, size, type, ...rest) => {
      const int = fn.endsWith('IPointer')
      const normalized = int ? false : rest.shift()
      const [stride, offset] = rest
      vao.a[i] = [
        size,
        type,
        normalized,
        stride,
        stride ? offset % stride : 0,
        int,
        vao.a[i]?.[6] || 0,
      ]
      vao.key = null
    })
  hook('vertexAttribDivisor', (i, d) => {
    if (vao.a[i]) vao.a[i][6] = d
    else vao.a[i] = [, , , , , , d]
    vao.key = null
  })
  hook('disableVertexAttribArray', (i) => {
    if (vao) {
      delete vao.a[i]
      vao.key = null
    }
  })
  hook('bindFramebuffer', (t, f) => {
    if (t === g.READ_FRAMEBUFFER) return
    if (f && !fbos.has(f)) fbos.set(f, { slots: new Map() })
    fbo = fbos.get(f)
  })
  hook('bindRenderbuffer', (t, b) => (rb = b))
  hook('renderbufferStorage', (t, f) => formats.set(rb, [f, 0]))
  hook('renderbufferStorageMultisample', (t, n, f) => formats.set(rb, [f, n]))
  hook('activeTexture', (u) => (unit = u))
  hook('bindTexture', (t, tex) => textures.set(unit, tex))
  for (const fn of ['texStorage2D', 'texImage2D', 'texStorage3D'])
    hook(fn, (t, l, f) => {
      const obj = textures.get(unit)
      if (obj) formats.set(obj, [f, 0])
    })
  function attach(t, slot, object) {
    if (!fbo || t === g.READ_FRAMEBUFFER) return
    if (object) fbo.slots.set(slot, object)
    else fbo.slots.delete(slot)
    fbo.key = null
  }
  for (const fn of ['framebufferRenderbuffer', 'framebufferTexture2D'])
    hook(fn, (t, s, k, o) => attach(t, s, o))
  hook('framebufferTextureLayer', attach)
  let mask = flags.reduce((m, k, i) => (g.isEnabled(g[k]) ? m | (1 << i) : m), 0)
  const state = [
    [g.FUNC_ADD, g.FUNC_ADD],
    [1, 0, 1, 0],
    [g.getParameter(g.DEPTH_FUNC)],
    [true],
    [g.ALWAYS, 0, 255],
    [255],
    [g.KEEP, g.KEEP, g.KEEP],
    [true, true, true, true],
    [g.BACK],
    [g.CCW],
    [0, 0],
  ]
  // Intern the few distinct values of each state setter. Compare references
  // on repeat draws without serializing a descriptor on the hot path.
  const variants = state.map((args) => [args])
  const requires = [1, 1, 2, 2, 4, 4, 4, 0, 8, 0, 32]
  function set(i, args) {
    find: for (const known of variants[i]) {
      if (known.length !== args.length) continue
      for (let j = 0; j < known.length; j++) if (args[j] !== known[j]) continue find
      state[i] = known
      return
    }
    variants[i].push(args)
    state[i] = args
  }
  for (const [i, fn] of setters.entries()) hook(fn, (...a) => set(i, a))
  hook('blendFunc', (s, d) => set(1, [s, d, s, d]))
  hook('blendEquation', (e) => set(0, [e, e]))
  const switches = new Map(flags.map((k, i) => [g[k], 1 << i]))
  for (const fn of ['enable', 'disable'])
    hook(fn, (c) => {
      const bit = switches.get(c)
      if (bit) {
        mask = fn === 'enable' ? mask | bit : mask & ~bit
      }
    })
  const diagnostics = new Set()
  // A repeated draw needs only a short signature. Keep the verbose
  // descriptor for first sightings and the offline catalog.
  const visited = new WeakMap()
  function record(mode, type, instanced) {
    if (!program || !vao || pipelines.replaying) return
    const id = ids.get(program)
    if (!id) return
    if (!vao.key) {
      const names = attrs.get(program)
      const rows = []
      vao.a.forEach((a, i) => {
        // Matrix columns following the named base use consecutive
        // locations, which can start at a different index on another GPU.
        if (a[0])
          rows.push([names?.[i] ?? i - Math.max(0, names?.indexOf('instanceMatrix') ?? 0), ...a])
      })
      vao.key = JSON.stringify(rows.sort((a, b) => String(a[0]).localeCompare(String(b[0]))))
    }
    if (fbo && !fbo.key)
      fbo.key = JSON.stringify(
        [...fbo.slots]
          .map(([s, o]) => [s, ...(formats.get(o) ?? [g.RGBA8, 0])])
          .sort((a, b) => a[0] - b[0]),
      )
    let signatures = visited.get(vao)
    if (!signatures || signatures.layout !== vao.key || signatures.program !== program) {
      signatures = { layout: vao.key, program, warm: [], live: [] }
      visited.set(vao, signatures)
    }
    const bucket = startup.loading ? signatures.warm : signatures.live
    const target = fbo?.key
    check: for (const row of bucket) {
      if (
        row.mask !== mask ||
        row.target !== target ||
        row.mode !== mode ||
        row.type !== type ||
        row.instanced !== instanced
      )
        continue
      for (let i = 0; i < state.length; i++) {
        if ((!requires[i] || mask & requires[i]) && state[i] !== row.state[i]) continue check
      }
      return
    }
    bucket.push({ mask, target, mode, type, instanced, state: state.slice() })
    const key = JSON.stringify([
      mask,
      ...state.map((v, i) => (requires[i] && !(mask & requires[i]) ? null : v)),
    ])
    const desc =
      '["' +
      id +
      '",' +
      vao.key +
      ',' +
      (fbo?.key ?? '[]') +
      ',' +
      key +
      ',' +
      mode +
      ',' +
      type +
      ',' +
      instanced +
      ']'
    if (startup.loading) {
      pipelines.warmed.add(desc)
      return
    }
    if (!pipelines.seen.has(desc)) {
      startup.trace?.events.push('first ' + id + '/' + stamp(desc))
      pipelines.seen.set(desc, true)
      if (!pipelines.warmed.has(desc) && !diagnostics.has(desc)) {
        diagnostics.add(desc)
        const label = 'R' + startup.room + ' ' + id + ' ' + stamp(desc)
        pipelines.cold.push(label)
        startup.trace?.events.push('cold PSO ' + label)
      }
    }
  }
  for (const fn of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'])
    hook(fn, (mode, count, type) =>
      record(mode, fn.includes('Elements') ? type : 0, fn.includes('Instanced')),
    )
}

const replayed = new WeakMap()
function dummy(g, spec, resources) {
  const fb = g.createFramebuffer()
  resources.push(() => g.deleteFramebuffer(fb))
  g.bindFramebuffer(g.FRAMEBUFFER, fb)
  const outputs = []
  for (const [slot, format, samples] of spec.length
    ? spec
    : [
        [g.COLOR_ATTACHMENT0, g.RGBA8, 0],
        [g.DEPTH_ATTACHMENT, g.DEPTH_COMPONENT24, 0],
      ]) {
    const b = g.createRenderbuffer()
    resources.push(() => g.deleteRenderbuffer(b))
    g.bindRenderbuffer(g.RENDERBUFFER, b)
    if (samples) g.renderbufferStorageMultisample(g.RENDERBUFFER, samples, format, 1, 1)
    else g.renderbufferStorage(g.RENDERBUFFER, format, 1, 1)
    g.framebufferRenderbuffer(g.FRAMEBUFFER, slot, g.RENDERBUFFER, b)
    if (slot >= g.COLOR_ATTACHMENT0 && slot <= g.COLOR_ATTACHMENT15) outputs.push(slot)
  }
  g.drawBuffers(outputs)
  return fb
}
// Use linked Three programs after the asynchronous poll and material warm
// draws. They already have sampler assignments and the room UBO. Vertex
// locations are linker-specific, so resolve attributes by name on this GPU.
export async function replay(renderer) {
  const g = renderer.getContext(),
    targets = new Map(),
    resources = []
  const programs = new Map(renderer.info.programs.map((p) => [ids.get(p.program), p]))
  const todo = archive.filter((row) => {
    const p = programs.get(row[0])
    return p && !replayed.get(p)?.has(row)
  })
  if (!todo.length) return
  const assigned = new Set()
  const vertices = g.createBuffer(),
    indices = g.createBuffer(),
    vao = g.createVertexArray()
  pipelines.replaying = true
  try {
    g.bindVertexArray(vao)
    g.bindBuffer(g.ARRAY_BUFFER, vertices)
    g.bufferData(g.ARRAY_BUFFER, 4096, g.STATIC_DRAW)
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, indices)
    g.bufferData(g.ELEMENT_ARRAY_BUFFER, 16, g.STATIC_DRAW)
    g.viewport(0, 0, 1, 1)
    g.scissor(0, 0, 1, 1)
    g.enable(g.SCISSOR_TEST)
    let start = performance.now()
    for (const row of todo) {
      const [id, layout, format, [bits, ...args], mode, type, instanced] = row
      const p = programs.get(id)
      const key = JSON.stringify(format)
      if (!targets.has(key)) targets.set(key, dummy(g, format, resources))
      else g.bindFramebuffer(g.FRAMEBUFFER, targets.get(key))
      flags.forEach((name, i) => g[bits & (1 << i) ? 'enable' : 'disable'](g[name]))
      args.forEach((a, i) => {
        if (a) g[setters[i]](...a)
      })
      g.useProgram(p.program)
      // Some linked variants have not been bound by Three yet. Unit zero
      // cannot serve both a cube and a 2D sampler. Separate temporary units
      // and invalidate Three's cache so the next real draw reassigns them.
      if (!assigned.has(p)) {
        const samplers = p
          .getUniforms()
          .seq.filter((u) => u.type === g.SAMPLER_CUBE || u.type === g.SAMPLER_2D)
        if (samplers.some((u) => u.type === g.SAMPLER_CUBE)) {
          for (const u of samplers) {
            const unit = u.type === g.SAMPLER_CUBE ? 1 : 0
            if (u.size) g.uniform1iv(u.addr, new Int32Array(u.size).fill(unit))
            else g.uniform1i(u.addr, unit)
            u.cache.length = 0
          }
        }
        assigned.add(p)
      }
      const active = []
      for (const [name, n, t, norm, stride, offset, integer, divisor] of layout) {
        const index =
          typeof name === 'string'
            ? p.getAttributes()[name].location
            : (p.getAttributes().instanceMatrix?.location ?? 0) + name
        g.enableVertexAttribArray(index)
        active.push(index)
        if (integer) g.vertexAttribIPointer(index, n, t, stride, offset)
        else g.vertexAttribPointer(index, n, t, norm, stride, offset)
        g.vertexAttribDivisor(index, divisor)
      }
      const n = mode === g.POINTS ? 1 : 3
      if (type) {
        if (instanced) g.drawElementsInstanced(mode, n, type, 0, 1)
        else g.drawElements(mode, n, type, 0)
      } else if (instanced) g.drawArraysInstanced(mode, 0, n, 1)
      else g.drawArrays(mode, 0, n)
      for (const i of active) g.disableVertexAttribArray(i)
      if (!replayed.has(p)) replayed.set(p, new Set())
      replayed.get(p).add(row)
      pipelines.warmed.add(JSON.stringify(row))
      pipelines.replayed++
      if (performance.now() - start >= 3) {
        await nextFrame()
        start = performance.now()
      }
    }
  } finally {
    pipelines.replaying = false
    g.bindVertexArray(null)
    g.deleteVertexArray(vao)
    g.deleteBuffer(vertices)
    g.deleteBuffer(indices)
    resources.forEach((f) => f())
    g.bindRenderbuffer(g.RENDERBUFFER, null)
    renderer.resetState()
  }
}
