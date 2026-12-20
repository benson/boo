// One clock for the title, room transitions, Auto and the diagnostic overlay.
export const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
export class Startup {
  constructor() {
    this.links = 0
    this.late = []
    this.hitches = []
    this.loading = true
  }
  watch(gl) {
    const link = gl.linkProgram
    gl.linkProgram = (program) => {
      link.call(gl, program)
      this.links++
      this.trace?.events.push('link P' + this.links)
      if (!this.loading)
        this.late.push({
          room: this.room,
          ms: Math.round(performance.now() - this.firstReveal),
          program: this.links,
        })
    }
  }
  begin(n) {
    this.room = n
    this.loading = true
    this.previous = undefined
  }
  reveal(now) {
    this.loading = false
    this.lastReveal = now
    this.firstReveal ??= now
    this.previous = now
    this.trace?.reset()
  }
  tick(now) {
    if (this.loading) return
    const gap = now - this.previous
    this.previous = now
    this.trace?.tick(gap, this.room, now - this.firstReveal)
    if (now - this.firstReveal > 60000 || !(gap > 0)) return
    if (this.hitches.length < 5 || gap > this.hitches.at(-1).gap) {
      this.hitches.push({ room: this.room, at: Math.round(now - this.firstReveal), gap })
      this.hitches.sort((a, b) => b.gap - a.gap)
      this.hitches.length = Math.min(5, this.hitches.length)
    }
  }
  eligible(now) {
    return !this.loading && now - this.lastReveal >= 3000
  }
  report() {
    return {
      firstFrame: this.firstFrame,
      reveal: this.firstReveal,
      links: this.links,
      late: this.late,
      hitches: this.hitches,
      stalls: this.trace?.frames ?? [],
    }
  }
}
export const startup = new Startup()
export function progress(amount, stage) {
  const meter = document.querySelector('#progress')
  meter.value = amount
  document.querySelector('#stage').textContent = stage + ' · ' + Math.round(amount * 100) + '%'
}
export async function complete(renderer, update) {
  // Three's WebGLProgram.isReady polls COMPLETION_STATUS_KHR without
  // requesting link status or enumerating uniforms. Poll every variant,
  // including programs no longer current on a shared material.
  const programs = renderer.info.programs.slice()
  let pending = programs
  while (pending.length) {
    pending = pending.filter((p) => !p.isReady())
    update(1 - pending.length / programs.length)
    if (pending.length) await nextFrame()
  }
}
export async function drained(gl) {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  try {
    while (true) {
      const state = gl.clientWaitSync(fence, 0, 0)
      if (state === gl.WAIT_FAILED) throw Error('Warm-up fence failed')
      if (state !== gl.TIMEOUT_EXPIRED) return
      await nextFrame()
    }
  } finally {
    gl.deleteSync(fence)
  }
}
