import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// Only ever clear caches in this disposable profile. Never open a user profile.
export async function coldChrome(chromium, options) {
  const root = mkdtempSync(join(tmpdir(), 'boo-cold-'))
  const start = () =>
    chromium.launchPersistentContext(root, {
      ...options,
      viewport: null,
      args: [...options.args, '--disable-gpu-shader-disk-cache'],
    })
  await (await start()).close()
  for (const name of [
    'ShaderCache',
    'GrShaderCache',
    'GraphiteDawnCache',
    'Default/GPUCache',
    'Default/DawnGraphiteCache',
    'Default/DawnWebGPUCache',
  ]) {
    rmSync(join(root, name), { recursive: true, force: true })
  }
  const context = await start()
  return {
    async newPage({ viewport }) {
      const page = context.pages()[0]
      await page.setViewportSize(viewport)
      await page.addInitScript(observe)
      return page
    },
    async close() {
      await context.close()
      rmSync(root, { recursive: true, force: true, maxRetries: 4 })
    },
  }
}

// Independent of the game's profiler. Also runs against the parent.
function observe() {
  const gl = WebGL2RenderingContext.prototype
  const log = (window.cold = { first: 0, reveal: 0, links: 0, premature: [], late: [], gaps: [] })
  // Count successful asynchronous pipeline builds separately. A device
  // without WebGPU uses the existing WebGL spray fallback.
  log.kernels = []
  if (window.GPUDevice) {
    const api = GPUDevice.prototype
    const build = api.createComputePipelineAsync
    api.createComputePipelineAsync = async function (descriptor) {
      const pipeline = await build.call(this, descriptor)
      log.kernels.push(descriptor.compute.entryPoint)
      if (log.reveal) log.late.push(['compute', descriptor.compute.entryPoint])
      return pipeline
    }
  }
  const link = gl.linkProgram
  gl.linkProgram = function (p) {
    log.links++
    if (log.reveal && !(window.check?.warming ?? document.querySelector('#play').disabled)) {
      log.late.push([window.check?.room?.n, Math.round(performance.now()), log.links])
    }
    link.call(this, p)
  }
  const status = gl.getProgramParameter
  if (location.search.includes('verify'))
    gl.getProgramParameter = function (p, k) {
      if (k === this.LINK_STATUS) {
        const ext = this.getExtension('KHR_parallel_shader_compile')
        if (ext && !status.call(this, p, ext.COMPLETION_STATUS_KHR)) {
          const info = this.getAttachedShaders(p).map((s) => this.getShaderSource(s).slice(0, 240))
          log.premature.push([
            window.check?.room?.n,
            info,
            new Error().stack.split('\n').slice(1, 12),
          ])
        }
      }
      return status.call(this, p, k)
    }
  // Observe framebuffer binding in JS. Calling getParameter for each draw
  // can itself stall a cold driver and would bias the comparison.
  let target = null,
    scissor = false
  const { bindFramebuffer, enable, disable, drawElements } = gl
  gl.bindFramebuffer = function (key, value) {
    if (key !== this.READ_FRAMEBUFFER) target = value
    bindFramebuffer.call(this, key, value)
  }
  gl.enable = function (key) {
    if (key === this.SCISSOR_TEST) scissor = true
    enable.call(this, key)
  }
  gl.disable = function (key) {
    if (key === this.SCISSOR_TEST) scissor = false
    disable.call(this, key)
  }
  gl.drawElements = function (...args) {
    drawElements.apply(this, args)
    if (!scissor && !target) {
      log.first = performance.now()
      Object.assign(gl, { bindFramebuffer, enable, disable, drawElements })
    }
  }
  const watcher = new MutationObserver(() => {
    if (document.body?.classList.contains('ready')) {
      log.reveal = performance.now()
      watcher.disconnect()
    }
  })
  watcher.observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] })
  let last
  function measure() {
    const now = performance.now()
    if (log.reveal && !document.querySelector('#play')?.disabled) {
      if (last && now - log.reveal <= 60000) log.gaps.push(now - last)
      last = now
    } else last = null
    requestAnimationFrame(measure)
  }
  requestAnimationFrame(measure)
}

export async function sample() {
  const c = window.check
  await c.start(1)
  const rest = new Set()
  const step = async () => {
    c.simulate(rest)
    c.simulate(rest)
    c.render()
    await new Promise(requestAnimationFrame)
  }
  for (let i = 0; i < 50; i++) await step()
  Object.assign(c.p, { x: 1.6, s: 4.8, y: 2, grounded: null, pitch: -0.45 })
  for (let i = 0; i < 110; i++) await step()
  if (!c.p.swimming) throw Error('No plunge')
  return window.booPerf?.report().startup
}
export function peek() {
  const { p, room, render } = window.check
  Object.assign(p, { x: 0, s: -2, y: 0.5, yaw: 0.44, pitch: 0, time: 0.4 })
  const state = room.encounters,
    site = state.sites[0]
  Object.assign(site, { hand: false, start: 0.2, end: 0.6 })
  state.last = p.time
  state.direction.setScalar(0)
  state.active = site
  render()
  if (!room.figures.Gaunt.visible) throw Error('No peripheral figure')
}
export async function matrix() {
  const c = window.check
  for (let n = 1; n <= 13; n++) {
    await c.start(n)
    if (n === 2) window.peekTest()
    for (const tier of ['balanced', 'low', 'high']) {
      c.tune(tier)
      c.simulate(new Set())
      c.simulate(new Set())
      for (let i = 0; i < 4; i++) {
        c.p.yaw = i * 1.57
        c.render()
      }
    }
  }
}
