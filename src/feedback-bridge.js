import * as T from 'three'

// WebGL textures cannot be bound directly in WebGPU. Encode one binary16
// component per opaque canvas pixel before post overwrites the drawing
// buffer. Alpha stays one to avoid premultiplication during the import.
// The last row carries just the red channels used by sight and gaze.
const width = 256
export function feedbackBridge(device, stats) {
  const uniforms = {
    water: { value: null },
    sight: { value: null },
    gaze: { value: null },
    count: { value: 0 },
  }
  const strip = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
      uniform sampler2D water,sight,gaze;
      uniform int count;
      void main(){
        int i=int(gl_FragCoord.y)*256+int(gl_FragCoord.x);
        uint bits=0u;
        if(i<count){
          int w=textureSize(water,0).x;
          vec4 v=texelFetch(water,ivec2((i/4)%w,(i/4)/w),0);
          bits=packHalf2x16(vec2(v[i%4],0.));
        }else{
          int k=i-count;
          if(k<9)bits=uint(round(texelFetch(sight,ivec2(k%3,k/3),0).r*255.));
          else if(k<34)bits=uint(round(texelFetch(gaze,ivec2((k-9)%5,(k-9)/5),0).r*255.));
        }
        gl_FragColor=vec4(float(bits&255u),float(bits>>8),0.,255.)/255.;
      }`,
    }),
  )
  strip.frustumCulled = false
  const slots = Array.from({ length: 5 }, () => ({}))
  let packet,
    disabled = false,
    serial = 0,
    applied = 0,
    cursor = 0
  device.lost.then(() => {
    disabled = true
  })
  function enqueue(renderer, w, array, owner, done) {
    const canvas = renderer.domElement
    const name = !(array instanceof Uint8Array) ? 'water' : w === 3 ? 'sight' : 'gaze'
    const n = name === 'water' ? array.length : 0
    if (disabled || canvas.width < width || canvas.height * width < n + 34) return null
    if (!packet) {
      for (let tries = 0; tries < slots.length; tries++) {
        const slot = slots[cursor]
        cursor = (cursor + 1) % slots.length
        if (!slot.busy) {
          packet = slot
          break
        }
      }
      if (!packet) {
        stats.skipped++
        return false
      }
      packet.water = packet.sight = packet.gaze = null
      uniforms.count.value = 0
    }
    if (packet[name]) return false
    if (n) uniforms.count.value = n
    uniforms[name].value = renderer.getRenderTarget().texture
    packet[name] = { array, owner, done }
    return true
  }
  function fail(error) {
    disabled = true
    console.warn('Falling back to fenced WebGL feedback', error)
  }
  // A gaze-only packet is one row. Never shrink a water slot for it.
  // On displays faster than the fluid clock this used to destroy both
  // resources on practically every packet.
  function reserve(slot, height) {
    const bytes = width * height * 4
    if (slot.bytes >= bytes || slot.busy) return
    slot.texture?.destroy()
    slot.buffer?.destroy()
    slot.texture = device.createTexture({
      size: [width, height],
      format: 'rgba8unorm',
      usage:
        GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    slot.buffer = device.createBuffer({
      size: bytes,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    slot.bytes = bytes
  }
  function prepare(sea) {
    for (const slot of slots) reserve(slot, Math.ceil((8 * sea.nx * sea.ns + 34) / width))
  }
  function flush(renderer, camera) {
    if (!packet) return
    const slot = packet
    packet = null
    const id = ++serial
    const n = uniforms.count.value
    const height = Math.ceil((n + 34) / width)
    const size = [width, height]
    const bytes = width * height * 4
    const start = performance.now()
    try {
      reserve(slot, height)
      renderer.setRenderTarget(null)
      renderer.setViewport(0, 0, width, height)
      renderer.autoClear = false
      try {
        renderer.render(strip, camera)
      } finally {
        renderer.autoClear = true
        renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height)
      }
      const source = renderer.domElement
      device.queue.copyExternalImageToTexture(
        { source, origin: [0, source.height - height], flipY: true },
        { texture: slot.texture },
        size,
      )
      const encoder = device.createCommandEncoder()
      encoder.copyTextureToBuffer(
        { texture: slot.texture },
        { buffer: slot.buffer, bytesPerRow: width * 4 },
        size,
      )
      device.queue.submit([encoder.finish()])
      slot.busy = true
      slot.buffer
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          try {
            if (disabled || id <= applied) return
            applied = id
            const t = performance.now()
            const data = new Uint8Array(slot.buffer.getMappedRange())
            if (slot.water) {
              const { array, owner, done } = slot.water
              for (let i = 0; i < n; i++) {
                const bits = data[4 * i] | (data[4 * i + 1] << 8)
                array[i] = array instanceof Uint16Array ? bits : T.DataUtils.fromHalfFloat(bits)
              }
              done(array, owner)
            }
            for (const part of [slot.sight, slot.gaze]) {
              if (!part) continue
              const offset = 4 * (n + (part === slot.gaze ? 9 : 0))
              for (let i = 0; i < part.array.length; i += 4) part.array[i] = data[offset + i]
              part.done(part.array, part.owner)
            }
            stats.asyncReads++
            stats.bytes += bytes
            stats.apply += performance.now() - t
          } finally {
            slot.buffer.unmap()
          }
        })
        .catch(fail)
        .finally(() => {
          slot.water = slot.sight = slot.gaze = null
          slot.busy = false
        })
      stats.submit += performance.now() - start
    } catch (error) {
      fail(error)
    }
  }
  return { enqueue, flush, strip, prepare }
}
