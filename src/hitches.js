// Diagnostic only. Observe submitted state without querying the driver.
// A long task can include a GC pause, but Chrome does not identify it as one.
export function uploadBytes(gl, args, sub) {
  if (args.at(-1) == null) return 0
  const i = sub ? 4 : 3
  if (args.length < 9) {
    const image = args.at(-1)
    return (image?.width || 0) * (image?.height || 0) * 4
  }
  const format = args[6],
    type = args[7]
  const channels =
    format === gl.RED || format === gl.RED_INTEGER
      ? 1
      : format === gl.RG
        ? 2
        : format === gl.RGB
          ? 3
          : 4
  return (
    args[i] *
    args[i + 1] *
    channels *
    (type === gl.FLOAT || type === gl.UNSIGNED_INT
      ? 4
      : type === gl.HALF_FLOAT || type === gl.UNSIGNED_SHORT
        ? 2
        : 1)
  )
}
export class HitchLog {
  events = []
  frames = []
  tasks = []
  constructor() {
    const kinds = globalThis.PerformanceObserver?.supportedEntryTypes ?? []
    for (const type of ['longtask', 'gc'])
      if (kinds.includes(type)) {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            this.tasks.push(e)
            for (let i = this.frames.length - 1; i >= 0; i--) {
              const f = this.frames[i]
              if (f.end < e.startTime) break
              if (f.start < e.startTime + e.duration) f.tasks.push(e)
            }
          }
        }).observe({ type })
      }
  }
  reset() {
    this.events.length = 0
    this.calls = this.bytes = this.created = 0
    this.submission = null
    this.start = performance.now()
  }
  tick(gap, room, at) {
    const end = performance.now()
    if (gap > 40) {
      const f = {
        start: this.start,
        end,
        at,
        gap,
        room,
        events: this.events.slice(),
        submission: this.submission,
        uploads: this.calls,
        bytes: this.bytes,
        created: this.created,
        tasks: this.tasks.filter((e) => e.startTime + e.duration > this.start),
      }
      this.frames.push(f)
      if (this.frames.length > 120) this.frames.shift()
      console.info('[perf] ' + describe(f))
    }
    this.reset()
    if (this.tasks.length > 128) this.tasks.splice(0, 64)
  }
}
export function describe(f) {
  const tasks = f.tasks.map((e) => e.entryType + ' ' + Math.round(e.duration) + 'ms')
  const detail = []
  const frame = f.submission
  if (frame) {
    detail.push('steps ' + frame.steps + ' submit ' + frame.submit.toFixed(1) + 'ms')
    for (const [pass, cost] of Object.entries(frame.cpu)) {
      if (cost >= 1) detail.push(pass + ' ' + cost.toFixed(1) + 'ms')
    }
  }
  return [
    'R' + f.room,
    Math.round(f.gap) + 'ms @' + (f.at / 1000).toFixed(2) + 's',
    f.uploads + ' uploads ' + f.bytes + ' B',
    f.created + ' GPU creates',
    ...detail,
    ...f.events,
    ...tasks,
  ].join(' ')
}

function wrap(api, key, observe) {
  const original = api[key]
  if (original)
    api[key] = function (...args) {
      observe(...args)
      return original.apply(this, args)
    }
}

export function traceDevice(device, log) {
  for (const key of [
    'createTexture',
    'createBuffer',
    'createBindGroup',
    'createComputePipelineAsync',
    'createShaderModule',
    'createQuerySet',
    'createCommandEncoder',
  ]) {
    wrap(device, key, (d) => {
      log.created++
      if (key !== 'createCommandEncoder')
        log.events.push(key + (typeof d?.size === 'number' ? ' ' + d.size + 'B' : ''))
    })
  }
}
export function traceGL(gl, log, target, pass, traceDraws = true) {
  const programs = new WeakMap()
  let current,
    serial = 0
  wrap(gl, 'linkProgram', (p) => programs.set(p, { id: ++serial, seen: new Set() }))
  wrap(gl, 'useProgram', (p) => (current = programs.get(p)))
  for (const fn of ['bufferData', 'bufferSubData']) {
    wrap(gl, fn, (target, a, b, offset = 0, length) => {
      const data = fn === 'bufferData' ? a : b
      const bytes =
        typeof data === 'number'
          ? data
          : length
            ? length * data.BYTES_PER_ELEMENT
            : data.byteLength - offset * data.BYTES_PER_ELEMENT
      if (fn === 'bufferData' || bytes >= 65536)
        log.events.push(
          pass() + ' ' + fn + (target === gl.ELEMENT_ARRAY_BUFFER ? ' index ' : ' ') + bytes + 'B',
        )
    })
  }
  wrap(gl, 'compileShader', () => log.events.push('compile'))
  for (const fn of [
    'texImage2D',
    'texSubImage2D',
    'compressedTexSubImage2D',
    'compressedTexImage2D',
  ]) {
    wrap(gl, fn, (...a) => {
      const n = fn.startsWith('compressed')
        ? a.at(-1)?.byteLength || 0
        : uploadBytes(gl, a, fn === 'texSubImage2D')
      if (n) {
        log.calls++
        log.bytes += n
        log.events.push(pass() + ' ' + fn + ' ' + n + 'B')
      } else if (a.at(-1) == null) log.events.push(pass() + ' allocate ' + a[3] + 'x' + a[4])
    })
  }
  for (const fn of ['texStorage2D', 'renderbufferStorage', 'renderbufferStorageMultisample']) {
    wrap(gl, fn, (...a) => log.events.push(pass() + ' ' + fn + ' ' + a.slice(-2).join('x')))
  }
  if (!traceDraws) return
  // Disabled tests retain their old parameters in WebGL. Ignore those
  // stale values or every trip through stencil invents new first draws.
  const flags = new Map([
    [gl.BLEND, 1],
    [gl.STENCIL_TEST, 2],
    [gl.DEPTH_TEST, 3],
    [gl.CULL_FACE, 4],
  ])
  const groups = new Int32Array(5)
  const values = new Int32Array(20)
  let enabled = 1
  wrap(gl, 'enable', (k) => {
    const i = flags.get(k)
    if (i) enabled |= 1 << i
  })
  wrap(gl, 'disable', (k) => {
    const i = flags.get(k)
    if (i) enabled &= ~(1 << i)
  })
  let channel = 0
  for (const [fn, group] of [
    ['blendEquationSeparate', 1],
    ['blendFuncSeparate', 1],
    ['stencilOp', 2],
    ['stencilFunc', 2],
    ['stencilMask', 2],
    ['depthFunc', 3],
    ['depthMask', 3],
    ['colorMask', 0],
    ['cullFace', 4],
    ['frontFace', 0],
  ]) {
    const k = ++channel
    wrap(gl, fn, (a, b, c, d) => {
      const v = Math.imul(k * 23 + Number(a), 131) + (Number(b) || 0)
      const value = Math.imul(Math.imul(v, 131) + (Number(c) || 0), 131) + (Number(d) || 0)
      groups[group] ^= values[k] ^ value
      values[k] = value
    })
  }
  function draw(mode) {
    if (!current) return
    let hash = enabled
    for (let i = 0; i < groups.length; i++)
      if (enabled & (1 << i)) hash = Math.imul(hash, 131) ^ groups[i]
    const rt = target()
    const t = rt?.texture
    const layout = rt
      ? (((t.type * 31 + t.format) * 5 + rt.textures.length) * 8 + rt.samples) * 8 +
        (rt.depthBuffer ? 1 : 0) +
        (rt.stencilBuffer ? 2 : 0)
      : 0
    const id = hash ^ Math.imul(layout, 0x9e3779b1) ^ mode
    if (!current.seen.has(id)) {
      current.seen.add(id)
      log.events.push(
        pass() +
          ' first P' +
          current.id +
          '/' +
          (hash >>> 0).toString(16) +
          ' ' +
          (rt
            ? [
                t.format,
                t.type,
                rt.samples,
                rt.depthBuffer ? 'D' : '',
                rt.stencilBuffer ? 'S' : '',
              ].join('/')
            : 'canvas'),
      )
    }
  }
  for (const fn of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'drawElementsInstanced'])
    wrap(gl, fn, draw)
}
