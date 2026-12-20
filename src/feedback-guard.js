// Development-only state mirror. Inspect linked samplers on first use, never
// query GL state per draw. Unused texture units and READ_FRAMEBUFFER are
// not feedback. A DRAW attachment can alias any active sampler, even when
// the shader only reads another rectangle of that image.
export function guardFeedback(gl, pass) {
  const programs = new WeakMap(),
    locations = new WeakMap(),
    attachments = new WeakMap()
  const units = []
  let active = 0,
    draw = null,
    read = null,
    current = null
  const stats = { draws: 0, blits: 0 }
  const targets = new Map()
  for (const [target, types] of [
    [gl.TEXTURE_2D, ['SAMPLER_2D', 'SAMPLER_2D_SHADOW']],
    [gl.TEXTURE_3D, ['SAMPLER_3D']],
    [gl.TEXTURE_CUBE_MAP, ['SAMPLER_CUBE', 'SAMPLER_CUBE_SHADOW']],
    [gl.TEXTURE_2D_ARRAY, ['SAMPLER_2D_ARRAY', 'SAMPLER_2D_ARRAY_SHADOW']],
  ])
    for (const type of types)
      for (const prefix of ['', 'INT_', 'UNSIGNED_INT_']) {
        const id = gl[prefix + type]
        if (id !== undefined) targets.set(id, target)
      }
  function hook(name, before) {
    const original = gl[name]
    gl[name] = function (...args) {
      before(...args)
      return original.apply(gl, args)
    }
  }
  hook('activeTexture', (u) => (active = u - gl.TEXTURE0))
  hook('bindTexture', (target, t) => {
    ;(units[active] ??= new Map()).set(target, t)
  })
  hook('bindFramebuffer', (target, f) => {
    if (f && !attachments.has(f)) attachments.set(f, new Map())
    if (target !== gl.READ_FRAMEBUFFER) draw = attachments.get(f)
    if (target !== gl.DRAW_FRAMEBUFFER) read = attachments.get(f)
  })
  function attach(target, slot, t) {
    const f = target === gl.READ_FRAMEBUFFER ? read : draw
    if (t) f.set(slot, t)
    else f.delete(slot)
  }
  hook('framebufferTexture2D', (target, slot, face, t) => attach(target, slot, t))
  hook('framebufferTextureLayer', attach)
  hook('framebufferRenderbuffer', (target, slot, kind, r) => attach(target, slot, r))
  hook('linkProgram', (p) => programs.delete(p))
  hook('useProgram', (p) => (current = p))
  const locate = gl.getUniformLocation.bind(gl)
  gl.getUniformLocation = (p, name) => {
    const loc = locate(p, name)
    if (loc) locations.set(loc, name)
    return loc
  }
  function inspect() {
    let params = programs.get(current)
    if (params) return params
    params = new Map()
    const n = gl.getProgramParameter(current, gl.ACTIVE_UNIFORMS)
    for (let i = 0; i < n; i++) {
      const { type, size, name } = gl.getActiveUniform(current, i)
      const target = targets.get(type)
      if (target) params.set(name.replace(/\[0\]$/, ''), { target, slots: new Int32Array(size) })
    }
    programs.set(current, params)
    return params
  }
  function set(loc, value, offset = 0, length = 0) {
    const name = locations.get(loc)
    if (!name || !current) return
    const params = inspect()
    if (!params.size) return
    const sub = name.match(/\[(\d+)\]$/)
    const entry = params.get(sub ? name.slice(0, -sub[0].length) : name)
    if (!entry) return
    const start = sub ? Number(sub[1]) : 0
    if (typeof value === 'number') entry.slots[start] = value
    else
      for (let i = 0; i < (length || value.length - offset); i++)
        entry.slots[start + i] = value[i + offset]
  }
  hook('uniform1i', set)
  hook('uniform1iv', set)
  function check() {
    stats.draws++
    if (!draw?.size || !current) return
    for (const [name, { target, slots }] of inspect())
      for (const unit of slots) {
        const t = units[unit]?.get(target)
        if (!t) continue
        for (const [slot, image] of draw)
          if (image === t)
            throw Error(
              `WebGL feedback in ${pass()}: sampler ${name} unit ${unit} reads attachment ${slot}`,
            )
      }
  }
  for (const name of [
    'drawArrays',
    'drawElements',
    'drawRangeElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
  ])
    hook(name, check)
  hook('blitFramebuffer', (...args) => {
    stats.blits++
    if (!draw || !read) return
    const mask = args[8]
    for (const [slot, t] of read) {
      const bit =
        slot === gl.DEPTH_ATTACHMENT
          ? gl.DEPTH_BUFFER_BIT
          : slot === gl.STENCIL_ATTACHMENT
            ? gl.STENCIL_BUFFER_BIT
            : gl.COLOR_BUFFER_BIT
      if (mask & bit)
        for (const image of draw.values())
          if (t === image) throw Error('WebGL self-blit in ' + pass())
    }
  })
  return stats
}
