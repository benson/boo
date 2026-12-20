import { startup } from './startup.js'
import { traceDevice } from './hitches.js'
import { readBoundary, transfers } from './readback.js'
import { readMPMTimes, enabled, currentFrame, deviceInfo } from './perf.js'
import { hulls } from './boundaries.js'
import { speed } from './waves.js'
import { grip } from './swimming.js'
import * as T from 'three'
import { budgets, side, area, patch, deposit, rasterSolid } from './coupling.js'

let api, engine
export const computeDevice = () => api?.device

// Exercise the same bind layout and one workgroup of each kernel before
// publishing the device. Empty slots and grid, isolated from the live pool.
async function warmCompute(device, bind, pipelines) {
  const { UNIFORM, STORAGE, COPY_DST } = GPUBufferUsage
  const buffers = [96, 128 * 96, 128 * 16, 64, 16, 128 * 8].map((size, i) =>
    device.createBuffer({
      size,
      usage: i ? STORAGE : UNIFORM | COPY_DST,
    }),
  )
  try {
    const config = new Uint32Array(24)
    config[0] = config[20] = 128
    new Float32Array(config.buffer).set([0.04, 1 / 240], 2)
    device.queue.writeBuffer(buffers[0], 0, config)
    const group = device.createBindGroup({
      layout: bind,
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setBindGroup(0, group)
    for (const pipeline of pipelines) {
      pass.setPipeline(pipeline)
      pass.dispatchWorkgroups(1)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
    await device.queue.onSubmittedWorkDone()
  } finally {
    for (const b of buffers) b.destroy()
  }
}

async function init() {
  if (!globalThis.navigator?.gpu) return false
  const { default: source } = await import('./particles.wgsl?raw')
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter || adapter.info?.isFallbackAdapter) return false
  const timestamps = enabled && adapter.features.has('timestamp-query')
  deviceInfo.timestamps = timestamps
  const device = await adapter.requestDevice({
    requiredFeatures: timestamps ? ['timestamp-query'] : [],
  })
  if (startup.trace) traceDevice(device, startup.trace)
  const module = device.createShaderModule({ code: source })
  const info = await module.getCompilationInfo()
  const errors = info.messages.filter((m) => m.type === 'error')
  if (errors.length) throw Error(errors.map((m) => m.lineNum + ': ' + m.message).join('\n'))
  const bind = device.createBindGroupLayout({
    entries: ['uniform', 'storage', 'storage', 'read-only-storage', 'storage', 'storage'].map(
      (type, binding) => ({ binding, visibility: GPUShaderStage.COMPUTE, buffer: { type } }),
    ),
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bind] })
  const pipelines = await Promise.all(
    ['seed', 'scatter', 'integrate', 'gather', 'pack'].map((entryPoint) =>
      device.createComputePipelineAsync({ layout, compute: { module, entryPoint } }),
    ),
  )
  await warmCompute(device, bind, pipelines)
  device.lost.then(() => {
    api = null
    if (engine) engine.visible = false
  })
  device.onuncapturederror = (e) => {
    api = null
    if (engine) engine.visible = false
    console.warn(e.error.message)
  }
  api = { device, bind, pipelines }
  return true
}
export const mpmReady = init().catch((e) => {
  console.warn('Particle path unavailable', e.message)
  return false
})

// Read only occupied patches, never the room or colour buffers. Each
// wet column has its free surface, velocities and moving hide tangent.
const camera = new T.Camera(),
  boundary = new T.WebGLRenderTarget(1, 1, {
    type: T.FloatType,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
    depthBuffer: false,
  })
const u = {
  mask: {},
  height: {},
  velocity: {},
  bed: {},
  domain: { value: new T.Vector3() },
  origins: { value: Array.from({ length: 4 }, () => new T.Vector4()) },
  dx: {},
}
const sample = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: u,
    depthTest: false,
    depthWrite: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
 uniform sampler2D height,velocity,bed,mask;
 uniform vec4 origins[4];
 uniform vec3 domain;
 uniform float dx;
 void main(){
  ivec2 p=ivec2(gl_FragCoord.xy);
  vec3 o=origins[p.y/96].xyz;
  vec2 uv=(o.xz+vec2(p.x,p.y%48)*dx-vec2(domain.x,0.))/domain.yz;
  // Sample the incident flux over a kernel spanning the MLS grid
  // support. A single fine pixel may be a noisy impact derivative.
  vec2 h=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++)
    h+=texture2D(height,uv+vec2(i,j)*dx*.65/domain.yz).rg/9.;
  if(p.y%96<48){
   // A patch can straddle a wall. Clamped edge texels and ghost
   // cells must never supply new mass outside the wet domain.
   bool dry=any(lessThan(uv,vec2(0.)))||any(greaterThanEqual(uv,vec2(1.)))||texture2D(mask,uv).r>.999;
   gl_FragColor=vec4(h.x-o.y,texture2D(velocity,uv).xy,dry?-100.:clamp(h.y,-6.,6.));return;
  }
  vec2 a=texture2D(bed,uv).ba,X=vec2(dx/domain.y,0.),S=vec2(0.,dx/domain.z);
  vec2 grad=vec2(texture2D(bed,uv+X).b-texture2D(bed,uv-X).b,
                 texture2D(bed,uv+S).b-texture2D(bed,uv-S).b)/(.2e1*dx);
  gl_FragColor=vec4(a.x-o.y,clamp(a.y,-5.,5.),grad);
 }`,
  }),
)
sample.frustumCulled = false

function populate(data, origins, sea, p, dx) {
  const { left, right, length, round } = sea.d
  for (let z = 0; z < origins.length; z++) {
    const o = origins[z]
    for (let i = 0; i < area; i++) {
      const a = (z * area + i) * 16
      data.fill(0, a + 8, a + 16)
      data[a + 8] = 100
    }
    const box = (...args) => rasterSolid(data, z, o, dx, ...args)
    for (const b of sea.access?.masonry ?? []) box(b.x, b.s, b.w, b.l, -0.56, 12)
    if (round)
      for (let i = 0; i < 20; i++) {
        const a = (i * Math.PI) / 10
        box(15 * Math.cos(a), 16 + 15 * Math.sin(a), 0.46, 5, -0.56, 12, 0, 0, 0, a)
      }
    else {
      for (const x of [left, right]) box(x, length / 2, 0.3, length, -0.56, 12)
      for (const s of [0, length]) box(0, s, right - left, 0.3, -0.56, 12)
    }
    for (const b of sea.edges ?? []) {
      const parts = hulls(b)
      if (!parts.length)
        box(b.x, b.s, b.w, b.l, b.y - 0.36, b.y, b.rig?.vx, b.rig?.vz, b.rig?.vs, b.angle)
      for (const q of parts) {
        const m = b.motion
        const bottom = b.y - q.keel + b.roll * q.x
        box(
          b.x + q.x,
          b.s,
          q.w,
          q.l,
          bottom,
          bottom + q.h,
          m?.vx,
          (m?.vy ?? 0) + q.x * (m?.spin ?? 0),
          m?.vs,
        )
      }
    }
    for (const l of sea.access?.ladders ?? []) {
      const g = grip(l)
      for (const t of [-0.32, 0.32])
        box(
          g.x - l.ds * t,
          g.s + l.dx * t,
          0.072,
          0.072,
          -0.53,
          g.y + 0.55,
          l.b.rig?.vx,
          0,
          l.b.rig?.vs,
        )
    }
    for (const b of sea.cables ?? []) {
      if (Math.abs(b.x - o.cx) > 3.5 || Math.abs(b.s - o.cs) > 8) continue
      for (const f of b.floats)
        box(f.x, f.s, 0.2, 0.17, f.y - 0.17, f.y + 0.17, f.vx, f.vy, 0, 0, 0.063)
    }
    for (const q of p.grab?.joints ?? []) {
      if (Math.abs(q.y) > 1.8) continue
      box(q.x, q.s, 2 * q.r, 2 * q.r, q.y - q.r, q.y + q.r, q.vx, q.vy, q.vs, 0, q.r * 0.98)
    }
    // The column SDF stores one interval. Use the section intersecting
    // the sheet and retain its normal speed for the particle solve.
    const swimmer = sea.bather
    if (swimmer?.section) {
      const {
        x,
        s,
        y,
        yaw,
        vy,
        section: { a, b },
      } = swimmer
      box(x, s, 2 * a, 2 * b, y - 0.35, y + 0.43, 0, vy, 0, yaw, Math.min(a, b) * 0.94)
    }
    if (p.swimming) box(p.x, p.s, 0.45, 0.38, p.y, p.y + 1.55, p.vx, p.vy, p.vs, 0, 0.188)
  }
}

// Use the existing peak detector, moving volumes and measured skin
// velocities. A zone stays fixed until its final parcel has returned.
export function locate(m, sea, p) {
  const { dx, zones } = m.config
  // At the last doorway the nearest active interface is offshore.
  // Centre the normal patch search on the advancing wet front. A dry
  // column high on the emerged animal cannot launch a parcel.
  if (sea.n === 13) {
    let best = -Infinity,
      front
    for (let i = sea.nx; i < sea.h.length; i++) {
      const gap = sea.bed[i] - sea.h[i]
      if (gap < -0.6 || sea.bed[i] < -0.75 || sea.bed[i - sea.nx] > sea.h[i - sea.nx]) continue
      const speed = Math.abs(sea.v[i - sea.nx])
      if (speed < 0.24) continue
      const score = speed / (1 + Math.abs(gap))
      if (score > best) {
        best = score
        front = {
          x: sea.d.left + ((i % sea.nx) + 0.5) * sea.dx,
          s: (Math.floor(i / sea.nx) + 0.5) * sea.ds,
        }
      }
    }
    if (front) p = front
  }
  const proposals = []
  const propose = (x, s, energy) => {
    const d = Math.hypot(x - p.x, s - p.s)
    if (d < 13 && energy > 0.6 + 0.105 * d)
      proposals.push({ x, s, d, score: energy / (1 + 0.34 * d) })
  }
  // A plunging waterline can outrun gravity waves on the scale of
  // the intersected section. This only requests a local solve. The
  // wet face, column velocity and seed criteria still govern emission.
  const swimmer = sea.bather
  if (swimmer?.radius) {
    const { x, s, radius, vy } = swimmer
    const closing = sea.sample(x, s, sea.v) - vy
    if (vy < 0 && closing > 1.5 * Math.sqrt(9.81 * 2 * radius)) propose(x, s, closing)
  }
  const limb = p.grab?.hit
  if (limb) propose(limb.x, limb.s, 2 * Math.abs(limb.vy))
  if (p.swimming && (p.y ?? 0) + 1.8 > sea.sample(p.x, p.s))
    propose(p.x, p.s, 1 + Math.abs(p.vy ?? 0) + Math.hypot(p.vx ?? 0, p.vs ?? 0))
  for (const frame of sea.frames)
    for (let i = 0; i < frame.inputs.length; i += 4) {
      const a = frame.inputs
      if (Math.abs(a[i + 3]) > 1) propose(a[i], a[i + 1], 2 * Math.abs(a[i + 3]))
    }
  for (const b of sea.cables ?? [])
    if (Math.abs(b.x - p.x) < 3 && Math.abs(b.s - p.s) < 6) {
      for (const f of b.floats)
        if (Math.abs(f.vy) > 0.42 && Math.abs(f.s - p.s) < 1)
          propose(f.x, f.s + T.MathUtils.clamp(p.vs * 0.21, -0.8, 0.8), 3 + Math.abs(f.vy))
    }
  for (const e of sea.bursts) propose(e.x, e.s, e.strength)
  const { nx, ns, h, bed, v } = sea
  const X = (p.x - sea.d.left) / sea.dx,
    S = p.s / sea.ds
  for (let j = Math.max(1, Math.floor(S - 12 / sea.ds)); j < Math.min(ns - 1, S + 12 / sea.ds); j++)
    for (
      let i = Math.max(1, Math.floor(X - 12 / sea.dx));
      i < Math.min(nx - 1, X + 12 / sea.dx);
      i++
    ) {
      const k = j * nx + i
      // At low vertical speeds no slope can trigger a zone. Skip the
      // four neighbours unless the hide has reached this column.
      const breach =
        bed[k] > h[k] - 0.16 &&
        bed[k] > -0.5 &&
        (sea.n !== 13 || (bed[k] < h[k] + 0.6 && Math.abs(v[k - nx]) > 0.24))
      if (v[k] <= 0.23 && !breach) continue
      const slope =
        Math.hypot((h[k + 1] - h[k - 1]) / sea.dx, (h[k + nx] - h[k - nx]) / sea.ds) * 0.5
      if (
        v[k] > 1.1 ||
        (slope > 0.55 && v[k] > 0.23 && Math.hypot(sea.u[k], sea.w[k]) * slope > 0.42) ||
        breach
      )
        propose(
          sea.d.left + (i + 0.5) * sea.dx,
          (j + 0.5) * sea.ds,
          breach ? 4 : Math.min(3, v[k] + slope),
        )
    }
  proposals.sort((a, b) => b.score - a.score)
  for (const o of m.origins) o.feed = false
  // Draining zones still hold mass and cannot be reassigned. Counting
  // only this tick's feeds let distant swell crowd out the player splash.
  let occupied = m.origins.filter((o) => o.count).length
  for (const hit of proposals) {
    let { x, s } = hit
    x = T.MathUtils.clamp(x, sea.d.left + 0.85, sea.d.right - 0.85)
    s = T.MathUtils.clamp(s, 0.85, sea.d.length - 0.85)
    if (sea.d.round) {
      const ratio = Math.min(1, 14.15 / Math.hypot(x, s - 16))
      x *= ratio
      s = 16 + (s - 16) * ratio
    }
    const slot = m.origins.find(
      (o) => Math.max(Math.abs(o.cx - x), Math.abs(o.cs - s)) < side * dx * 0.78,
    )
    // Keep one patch available at the feet for abrupt plunge events.
    if (!slot?.feed && !slot?.count && hit.d > 3 && occupied >= zones - 1 && zones > 1) continue
    if (slot) {
      if (!slot.feed && !slot.count) occupied++
      slot.feed = true
      continue
    }
    const free = m.origins.findIndex((o) => !o.feed && !o.count)
    if (free < 0 && m.origins.length >= zones) continue
    occupied++
    m.origins[free < 0 ? m.origins.length : free] = {
      cx: x,
      cs: s,
      x: x - 23.5 * dx,
      s: s - 23.5 * dx,
      y: sea.sample(x, s) - dx * 16,
      feed: true,
      count: 0,
    }
  }
}
function allocate(config, sea) {
  const { device, bind } = api,
    { slots, zones } = config
  const { STORAGE, UNIFORM, COPY_DST, COPY_SRC, MAP_READ } = GPUBufferUsage
  const make = (size, usage = STORAGE) => device.createBuffer({ size, usage })
  const ledger = zones * area * 16,
    draw = slots * zones * 8
  const buffers = [
    make(96, UNIFORM | COPY_DST),
    make(slots * zones * 96),
    make(side * area * zones * 16, STORAGE | COPY_DST),
    make(area * zones * 64, STORAGE | COPY_DST),
    make(ledger, STORAGE | COPY_SRC | COPY_DST),
    make(draw, STORAGE | COPY_SRC),
  ]
  const timer = device.features.has('timestamp-query')
    ? {
        queries: device.createQuerySet({ type: 'timestamp', count: 64 }),
        resolve: make(512, GPUBufferUsage.QUERY_RESOLVE | COPY_SRC),
      }
    : null
  const staging = make(ledger + draw + (timer ? 512 : 0), MAP_READ | COPY_DST)
  const group = device.createBindGroup({
    layout: bind,
    entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
  })
  const packet = new Float32Array(4 * patch * patch * zones)
  const tex = new T.DataTexture(packet, patch, patch * zones, T.RGBAFormat, T.FloatType)
  return {
    config,
    sea,
    group,
    buffers,
    staging,
    timer,
    packet,
    dirty: Array.from({ length: zones }, () => ({
      left: patch,
      top: Infinity,
      right: 0,
      bottom: 0,
    })),
    tex,
    origins: [],
    tick: 0,
    active: 0,
    data: new Float32Array(zones * area * 16),
    raw: new Float32Array(zones * area * 8),
    points: new Uint16Array(slots * zones * 4),
    controls: new Float32Array(24),
    stats: {
      submits: 0,
      ms: 0,
      max: 0,
      count: 0,
      converted: 0,
      maxAge: 0,
      lagTicks: 0,
      received: 0,
    },
    dispose() {
      tex.dispose()
      for (const b of buffers) b.destroy()
      staging.destroy()
      timer?.queries.destroy()
      timer?.resolve.destroy()
    },
  }
}
async function compute(m, grid, steps, f) {
  const t = performance.now()
  const { device, pipelines } = api
  const { config, origins, controls, group, buffers, staging, stats } = m
  const n = origins.length,
    { dx } = config
  // Copy only the occupied window, with a rotating reserve of birth
  // slots. Never shrink it while any slot holds live particles.
  let slots = m.slots || area * 4
  if (origins.some((o) => o.count > slots * 0.12)) slots = Math.min(config.slots, slots + area * 4)
  m.slots = slots
  new Uint32Array(controls.buffer)[20] = config.slots
  const bytes = area * n * 16,
    draw = slots * n * 8
  new Uint32Array(controls.buffer).set([slots, m.tick++])
  controls.set([dx, 1 / 180], 2)
  origins.forEach((o, i) => controls.set([o.x, o.y, o.s, +o.feed], 4 + 4 * i))
  device.queue.writeBuffer(buffers[0], 0, controls)
  device.queue.writeBuffer(buffers[3], 0, m.data, 0, area * n * 16)
  const cmd = device.createCommandEncoder()
  cmd.clearBuffer(buffers[4], 0, bytes)
  const labels = [],
    timer = m.timer
  if (f) f.mpm = steps * 3
  function run(index) {
    const index0 = labels.length * 2
    if (timer) labels.push(['MPM seed', 'MPM scatter', 'MPM grid', 'MPM gather', 'MPM pack'][index])
    const pass = cmd.beginComputePass(
      timer
        ? {
            timestampWrites: {
              querySet: timer.queries,
              beginningOfPassWriteIndex: index0,
              endOfPassWriteIndex: index0 + 1,
            },
          }
        : undefined,
    )
    pass.setPipeline(pipelines[index])
    pass.setBindGroup(0, group)
    pass.dispatchWorkgroups((n * (index === 2 ? side * area : slots)) / 128)
    pass.end()
  }
  run(0)
  for (let i = 0; i < steps * 3; i++) {
    cmd.clearBuffer(buffers[2], 0, n * side * area * 16)
    run(1)
    run(2)
    run(3)
  }
  run(4)
  cmd.copyBufferToBuffer(buffers[4], 0, staging, 0, bytes)
  cmd.copyBufferToBuffer(buffers[5], 0, staging, bytes, draw)
  if (timer) {
    // Chrome exposes timestamps on pass boundaries. Measure the ledger
    // and parcel copies from the end of pack to the next pass boundary.
    const end = labels.length * 2
    // Empty passes may be elided on Metal. Repack just the first
    // workgroup after staging (idempotent, outside the measured copy).
    const marker = cmd.beginComputePass({
      timestampWrites: {
        querySet: timer.queries,
        beginningOfPassWriteIndex: end,
        endOfPassWriteIndex: end + 1,
      },
    })
    marker.setPipeline(pipelines[4])
    marker.setBindGroup(0, group)
    marker.dispatchWorkgroups(1)
    marker.end()
    labels.push('MPM copy')
    cmd.resolveQuerySet(timer.queries, 0, labels.length * 2, timer.resolve, 0)
    cmd.copyBufferToBuffer(timer.resolve, 0, staging, bytes + draw, labels.length * 16)
  }
  device.queue.submit([cmd.finish()])
  if (f) f.cpu['MPM submit'] = performance.now() - t
  await staging.mapAsync(GPUMapMode.READ, 0, bytes + draw + labels.length * 16)
  const mapped = f ? performance.now() : 0
  const ready = staging.getMappedRange(0, bytes + draw + labels.length * 16)
  try {
    if (timer && f) {
      const q = new BigUint64Array(ready, bytes + draw)
      readMPMTimes(f, labels, q)
    }
    const result = deposit(
      m.packet,
      new Int32Array(ready, 0, bytes / 4),
      origins,
      config,
      grid,
      speed ** 2 / 9.81,
      m.dirty,
    )
    m.points.set(new Uint16Array(ready, bytes, draw / 2))
    m.drawCount = draw / 8
    m.renderZones = n
    m.active -= result.balance
    let check = 0
    for (let z = 0; z < n; z++) {
      let count = 0
      for (let i = z * slots * 4 + 3; i < (z + 1) * slots * 4; i += 4) if (m.points[i]) count++
      origins[z].count = count
      check += count
    }
    if (check !== m.active) throw Error('Parcel ledger mismatch ' + check + ' vs ' + m.active)
    stats.count = m.active
    stats.converted += result.exchanged
    stats.max = Math.max(stats.max, m.active)
    stats.submits++
    stats.ms += performance.now() - t
    stats.maxAge = Math.max(stats.maxAge, m.sea.time - m.time)
    m.available = true
    m.hasFlux = result.changed
  } finally {
    staging.unmap()
    if (f) f.cpu['MPM return'] = performance.now() - mapped
  }
}

// The ledger is RGBA32F. Include the previous footprint so cells that
// ceased depositing get overwritten by exact zeros, even after a gap.
export function uploadLedger(renderer, m) {
  const gl = renderer.getContext()
  const handle = renderer.properties.get(m.tex).__webglTexture
  if (!handle) {
    m.tex.source.dataReady = false
    m.tex.needsUpdate = true
    try {
      renderer.initTexture(m.tex)
    } finally {
      m.tex.source.dataReady = true
    }
  }
  if (!m.hasFlux) return
  renderer.state.bindTexture(gl.TEXTURE_2D, renderer.properties.get(m.tex).__webglTexture)
  gl.pixelStorei(gl.UNPACK_ROW_LENGTH, patch)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  let bytes = 0
  try {
    for (const rect of m.dirty) {
      const { left, top, right, bottom } = rect
      const old = rect.previous
      const x = Math.min(left, old?.left ?? patch),
        y = Math.min(top, old?.top ?? Infinity)
      const w = Math.max(right, old?.right ?? 0) - x,
        h = Math.max(bottom, old?.bottom ?? 0) - y
      if (w > 0) bytes += w * h * 16
      if (w > 0)
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          x,
          y,
          w,
          h,
          gl.RGBA,
          gl.FLOAT,
          m.packet,
          4 * (y * patch + x),
        )
      rect.previous = { left, top, right, bottom }
      rect.left = patch
      rect.top = Infinity
      rect.right = rect.bottom = 0
    }
  } finally {
    transfers.peakLedgerBytes = Math.max(transfers.peakLedgerBytes, bytes)
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0)
    renderer.state.unbindTexture()
  }
}
export function receive(sea, uniforms, renderer) {
  uniforms.patchCount.value = 0
  const m = sea.zones
  if (!api || !m?.available || m !== engine) return null
  m.available = false
  m.stats.received++
  m.stats.lagTicks += Math.round((sea.time - m.time) * 60)
  uploadLedger(renderer, m)
  uniforms.patchCount.value = m.origins.length
  m.origins.forEach((o, i) => uniforms.patchOrigin.value[i].fromArray(o.cell))
  m.visible = m.active > 0
  m.version = m.tick
  if (!m.active) {
    m.origins.length = 0
    m.slots = 0
  }
  return m.hasFlux ? m.tex : null
}
function markResolved(m, sea) {
  for (const e of sea.bursts) {
    if (
      !m.origins.some(
        (o) => o.feed && Math.max(Math.abs(e.x - o.cx), Math.abs(e.s - o.cs)) < m.config.dx * 17,
      )
    )
      continue
    e.resolved = true
    for (const jet of e.fan) jet.resolved = true
  }
}
export function prepareMPM(sea, tier, renderer) {
  if (!api || !sea || engine?.busy || sea.isolated || sea.exchange) return
  const config = budgets[tier.grid > 400 ? 2 : tier.grid > 200 ? 1 : 0]
  if (engine?.sea !== sea || (engine.config !== config && !engine.active)) {
    engine?.dispose()
    engine = sea.zones = allocate(config, sea)
    if (renderer) {
      uploadLedger(renderer, engine)
      boundary.setSize(side, side * 2 * config.zones)
      renderer.initRenderTarget(boundary)
    }
  }
}
export function dispatch(renderer, sea, p, tier, output, bed, grid) {
  if (!api || !p || p.title || sea.isolated || !bed || sea.exchange) return
  p = sea.swimmer ?? p
  if (engine?.busy) {
    if (engine.sea === sea) markResolved(engine, sea)
    return
  }
  prepareMPM(sea, tier)
  const m = engine
  locate(m, sea, p)
  const n = m.origins.length
  if (!n) return
  const { dx } = m.config
  markResolved(m, sea)
  m.origins.forEach((o, i) => u.origins.value[i].set(o.x, o.y, o.s, 0))
  boundary.setSize(side, side * 2 * m.config.zones)
  u.mask.value = grid.texture
  u.height.value = output.texture
  u.velocity.value = output.textures[1]
  u.bed.value = bed
  u.domain.value.set(sea.d.left, sea.d.right - sea.d.left, sea.d.length)
  u.dx.value = dx
  renderer.setRenderTarget(boundary)
  renderer.render(sample, camera)
  const f = currentFrame()
  if (f) f.open++
  const copy = readBoundary(renderer, side, side * 2 * n, m.raw.subarray(0, n * area * 8))
  // Snapshot moving colliders and the ledger mask on the dispatch tick.
  // Only the first two vec4s per column come from the asynchronous copy.
  populate(m.data, m.origins, sea, p, dx)
  if (m.mask?.length !== grid.mask.length) m.mask = new Uint8Array(grid.mask.length)
  m.mask.set(grid.mask)
  grid.mask = m.mask
  const steps = m.active ? Math.max(1, Math.min(3, Math.round((sea.time - m.time) * 60))) : 1
  m.time = sea.time
  m.busy = true
  m.pending = copy
    .then(() => {
      const received = f ? performance.now() : 0
      for (let z = 0; z < n; z++)
        for (let i = 0; i < area; i++) {
          const a = (z * area + i) * 16,
            b = (z * area * 2 + i) * 4
          for (let k = 0; k < 4; k++) {
            m.data[a + k] = m.raw[b + k]
            m.data[a + 4 + k] = m.raw[b + area * 4 + k]
          }
        }
      if (f) f.cpu['MPM transfer'] += performance.now() - received
      return compute(m, grid, steps, f)
    })
    .catch((e) => {
      console.error(e)
      api = null
      m.visible = false
    })
    .finally(() => {
      if (f) f.open--
      m.busy = false
    })
}

export { sample as boundaryPass }
