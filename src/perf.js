import { pipelines } from './pipelines.js'
import { measureTransfers, transfers } from './readback.js'
import { experiment } from './ablate.js'
import { guardFeedback } from './feedback-guard.js'
import { HitchLog, traceGL, describe } from './hitches.js'
import { startup } from './startup.js'
// Diagnostic only. End the current interval before starting another, even
// inside Reflector.onBeforeRender. WebGL forbids nested elapsed queries.
export const enabled =
  typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf')
let gl,
  ext,
  renderer,
  frame,
  label,
  start,
  query,
  last,
  panel,
  next = 0,
  room,
  tierGrid,
  activeTier
const frames = [],
  pending = [],
  pool = [],
  allocations = new Map()
export const deviceInfo = {}
// Metal can omit pass timestamps or return an unwritten query as zero.
// Never turn a missing marker into negative work (or a timestamp since boot).
export function readMPMTimes(frame, labels, ticks) {
  for (let i = 0; i < labels.length; i++) {
    const name = labels[i],
      start = i * 2 - (name === 'MPM copy' ? 1 : 0)
    const a = ticks[start],
      b = ticks[start + 1]
    if (!a || !b || b < a) {
      frame.invalidIntervals = (frame.invalidIntervals || 0) + 1
      continue
    }
    frame.gpu[name] = (frame.gpu[name] || 0) + Number(b - a) / 1e6
  }
}
function trackMemory() {
  // Count actual GL storage, including pooled MRTs and multisample attachments.
  const bytes = new Map([
    [gl.R8, 1],
    [gl.R16F, 2],
    [gl.RG16F, 4],
    [gl.RGBA16F, 8],
    [gl.RGBA32F, 16],
    [gl.RG32F, 8],
    [gl.DEPTH_COMPONENT16, 2],
    [gl.RGB8, 3],
  ])
  const bindings = new Map()
  let unit = gl.TEXTURE0,
    rb
  function hook(name, record) {
    const fn = gl[name].bind(gl)
    gl[name] = (...args) => {
      record(...args)
      return fn(...args)
    }
  }
  hook('activeTexture', (u) => (unit = u))
  hook('bindTexture', (target, t) => bindings.set(unit * 100000 + target, t))
  hook('bindRenderbuffer', (_, b) => (rb = b))
  for (const name of ['deleteTexture', 'deleteRenderbuffer'])
    hook(name, (t) => allocations.delete(t))
  function storage(target, levels, format, w, h, d = 1) {
    let total = 0
    for (let i = 0; i < levels; i++) total += Math.max(1, w >> i) * Math.max(1, h >> i)
    allocations.set(
      bindings.get(unit * 100000 + target),
      total * (bytes.get(format) ?? 4) * d * (target === gl.TEXTURE_CUBE_MAP ? 6 : 1),
    )
  }
  hook('texStorage2D', storage)
  hook('texStorage3D', storage)
  hook('renderbufferStorageMultisample', (_, samples, f, w, h) =>
    allocations.set(rb, w * h * samples * (bytes.get(f) ?? 4)),
  )
  hook('renderbufferStorage', (_, f, w, h) => allocations.set(rb, w * h * (bytes.get(f) ?? 4)))
}
function reset() {
  frames.length = 0
  last = null
}
function poll() {
  if (!ext || !pending.length) return
  const lost = gl.getParameter(ext.GPU_DISJOINT_EXT)
  while (pending.length) {
    const [q, f, key] = pending[0]
    if (!lost && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break
    pending.shift()
    if (lost) f.invalid = true
    else f.gpu[key] = (f.gpu[key] || 0) + gl.getQueryParameter(q, gl.QUERY_RESULT) * 1e-6
    if (!lost && f.bucket && key === 'GL frame') {
      f.bucket.count++
      f.bucket.ms += f.gpu[key]
    }
    f.open--
    pool.push(q)
  }
}
let simulation = 0,
  copies = 0
export function copyTime(t) {
  const now = performance.now()
  copies += now - t
  return now
}
export function simulationTime(t) {
  simulation += performance.now() - t
}
export function initPerf(r) {
  if (!enabled) return
  if (!renderer) {
    renderer = r
    gl = r.getContext()
    ext = gl.getExtension('EXT_disjoint_timer_query_webgl2')
    deviceInfo.timer = !!ext
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    deviceInfo.gpuName = debug
      ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER)
    // Avoid serializing every pass on tile renderers. On Apple the old
    // summed query time exceeded frame time by nearly sixfold.
    if (/Apple|Metal/i.test(deviceInfo.gpuName)) {
      ext = null
      deviceInfo.timer = false
    }
    measureTransfers()
    // Keep the A/B timer free of the optional state observer.
    startup.watch(gl)
    if (!experiment) {
      startup.trace = new HitchLog()
      startup.trace.reset()
      traceGL(
        gl,
        startup.trace,
        () => r.getRenderTarget(),
        () => label ?? 'load',
        false,
      )
    }
    trackMemory()
    if (import.meta.env?.DEV) deviceInfo.guard = guardFeedback(gl, () => label ?? 'warmup')
    renderer.info.autoReset = false
    const host = document.createElement('aside')
    host.style.cssText =
      'position:fixed;top:0;left:0;max-height:94vh;overflow:auto;z-index:99999;background:#07131bef;color:#dfecf4;padding:9px;pointer-events:auto'
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML =
      '<button>Copy report</button><pre style="margin:5px 0;font:11px/1.2 monospace"></pre>'
    panel = root.querySelector('pre')
    const button = root.querySelector('button')
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(format(report()) + '\n' + navigator.userAgent)
        button.textContent = 'Copied'
      } catch {
        button.textContent = 'Select report below'
        getSelection().selectAllChildren(panel)
      }
    }
    for (const e of ['pointerdown', 'click', 'mousedown'])
      host.addEventListener(e, (e) => e.stopPropagation())
    document.body.append(host)
    if (experiment) {
      const status = setInterval(() => {
        if (experiment.done) {
          panel.textContent = format(report(), true)
          clearInterval(status)
        }
      }, 500)
    }
    window.booPerf = { reset, report, experiment, text: () => format(report()) }
  }
}

export function begin(r, n, tier, sea) {
  if (!enabled) return
  initPerf(r)
  if (room !== n || activeTier !== tier) {
    activeTier = tier
    tierGrid = tier.grid
    room = n
    reset()
  }
  poll()
  renderer.info.reset()
  tris = 0
  const now = performance.now()
  frame = {
    cpu: {},
    bucket: experiment?.sample(),
    geometry: {},
    gpu: {},
    open: 0,
    time: last ? now - last : 0,
    steps: (sea?.frames.length ?? 0) * 2,
  }
  last = now
  frame.cpu.Physics = simulation
  frame.cpu['Feedback poll'] = copies
  copies = 0
  simulation = 0
  mark('Pose')
}
let tris = 0
export function mark(name) {
  if (!frame || label === name) return
  const now = performance.now()
  const total = renderer.info.render.triangles
  if (label) frame.geometry[label] = (frame.geometry[label] || 0) + total - tris
  tris = total
  if (query && (!experiment || !name)) {
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    pending.push([query, frame, experiment ? 'GL frame' : label])
    frame.open++
    query = null
  }
  if (label) frame.cpu[label] = (frame.cpu[label] || 0) + now - start
  label = name
  if (experiment && name && query) {
    start = now
    return
  }
  if (name && ext && pending.length < 1024) {
    query = pool.pop() || gl.createQuery()
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query)
  } else if (name && ext) frame.invalid = true
  start = now
}
export function finish(field, size) {
  if (!frame) return
  mark(null)
  const { calls, triangles } = renderer.info.render
  Object.assign(frame, {
    calls,
    triangles,
    internal: size.x + '×' + size.y,
    res: field?.image?.width + '×' + field?.image?.height,
  })
  if (startup.trace) {
    frame.submit = performance.now() - last
    startup.trace.submission = frame
  }
  frames.push(frame)
  if (frames.length > 120) frames.shift()
  frame = null
  if (start >= next) {
    panel.textContent = format(report(), true)
    next = start + 600
  }
}
export function currentFrame() {
  return frame
}
function report() {
  poll()
  const ok = frames.filter((f) => !f.open && !f.invalid)
  const latest = ok.at(-1)
  const data = {
    ...deviceInfo,
    startup: startup.report(),
    pipelines,
    transfers: { ...transfers },
    room,
    tierGrid,
    frames: ok.length,
    invalidIntervals: ok.reduce((n, f) => n + (f.invalidIntervals || 0), 0),
    res: latest?.res,
    internal: latest?.internal,
    dpr: devicePixelRatio,
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    css: [innerWidth, innerHeight],
    MiB: Math.round([...allocations.values()].reduce((a, b) => a + b, 0) / 1048576),
    cpu: {},
    geometry: {},
    gpu: {},
  }
  for (const f of ok) {
    for (const k of ['calls', 'triangles', 'steps', 'time', 'mpm'])
      data[k] = (data[k] || 0) + (f[k] || 0) / ok.length
    for (const kind of ['cpu', 'gpu', 'geometry'])
      for (const [k, v] of Object.entries(f[kind]))
        data[kind][k] = (data[kind][k] || 0) + v / ok.length
  }
  return data
}
function format(r, compact = false) {
  const row = (k, c, g) =>
    k.padEnd(21) + [c, g].map((v) => (v == null ? '—' : v.toFixed(3)).padStart(8)).join('')
  return [
    ...(experiment ? [experiment.format()] : []),
    ...(r.guard ? [`Checked ${r.guard.draws} draws and ${r.guard.blits} blits for feedback`] : []),
    'Room ' + r.room + ' · ' + r.frames + ' frames · ' + (r.time || 0).toFixed(1) + ' ms',
    r.css.join('×') + ' CSS · DPR ' + r.dpr + ' · ' + r.width + '×' + r.height,
    'Internal ' + r.internal,
    Math.round(r.calls || 0) + ' calls · ' + Math.round(r.triangles || 0) + ' tris',
    '~' + r.MiB + ' MiB GL textures + attachments',
    'Grid ' +
      r.res +
      ' · ' +
      (r.steps || 0).toFixed(1) +
      ' steps · ' +
      (r.mpm || 0).toFixed(1) +
      ' MPM',
    'Startup ms · first frame ' +
      Math.round(r.startup.firstFrame || 0) +
      ' · reveal ' +
      Math.round(r.startup.reveal || 0),
    ...(compact
      ? []
      : [
          'Startup checkpoints in ms ' +
            r.startup.stages.map(([stage, at]) => stage + ' ' + at).join(' / '),
          ...r.startup.assets.map(
            ([name, start, end, bytes]) =>
              name +
              ' ' +
              start +
              '-' +
              end +
              'ms ' +
              (bytes ? bytes + ' network B' : 'local cache'),
          ),
        ]),
    'Top gaps ≤60s (ms @ s) ' +
      r.startup.hitches.map((h) => Math.round(h.gap) + '@' + (h.at / 1000).toFixed(1)).join(' '),
    r.startup.links +
      ' links · ' +
      r.startup.late.length +
      ' late ' +
      r.startup.late.map((l) => '#' + l.program + ' R' + l.room + ' +' + l.ms + 'ms').join(' '),
    ...r.startup.stalls
      .slice(compact ? -1 : -120)
      .map((f) => (compact ? describe(f).slice(0, 120) : describe(f))),
    'PSO replay ' + pipelines.replayed + ' / cold PSO ' + pipelines.cold.length,
    ...(compact ? [] : pipelines.cold),
    'Pass                      CPU     GPU',
    ...[...new Set([...Object.keys(r.cpu), ...Object.keys(r.gpu)])].map((k) =>
      row(k, r.cpu[k], r.gpu[k]),
    ),
    'ms/frame · GL timer ' + r.timer + ' · MPM timer ' + !!r.timestamps,
    ...(r.invalidIntervals ? [r.invalidIntervals + ' MPM timer intervals unavailable'] : []),
    'Tris · ' +
      Object.entries(r.geometry)
        .filter(([, v]) => v > 1000)
        .map(([name, v]) => name + ' ' + Math.round(v / 1000) + 'k')
        .join(' · '),
    'WebGPU feedback ' +
      transfers.asyncReads +
      ' · CPU ms/submit ' +
      (transfers.submit / Math.max(1, transfers.asyncReads)).toFixed(3),
    'WebGPU boundary copies ' + transfers.boundaries + ' / worker reads ' + transfers.workerReads,
    'Largest particle return ' + transfers.peakLedgerBytes + ' B',
    'PBO reads ' +
      transfers.reads +
      ' · busy polls ' +
      transfers.misses +
      ' · backpressure ' +
      transfers.skipped,
    'CPU ms/poll ' +
      (transfers.fence / Math.max(1, transfers.polls)).toFixed(3) +
      ' · ms/read map ' +
      (transfers.map / Math.max(1, transfers.reads)).toFixed(3) +
      ' apply ' +
      (transfers.apply / Math.max(1, transfers.reads + transfers.asyncReads)).toFixed(3),
    r.gpuName,
  ].join('\n')
}
