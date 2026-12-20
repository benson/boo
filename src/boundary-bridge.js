import * as T from 'three'
import { area } from './coupling.js'

// A separate copy because the MLS kernel needs the boundary before the
// gameplay packet flushes. Four RGB byte planes carry three float32 values.
// Alpha must be opaque during the cross-API canvas import.
const uniforms = { source: { value: null }, pitch: { value: 0 }, base: { value: 0 } }
export const boundaryStrip = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms,
    depthWrite: false,
    depthTest: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
 uniform highp sampler2D source;
 uniform int pitch,base;
 uint word(int k){
   int w=textureSize(source,0).x;
   return floatBitsToUint(texelFetch(source,ivec2((k/4)%w,k/4/w),0)[k%4]);
 }
 void main(){
   int i=base+int(gl_FragCoord.y)*pitch+int(gl_FragCoord.x);
   int k=(i/4)*3;
   uvec3 v=uvec3(word(k),word(k+1),word(k+2));
   gl_FragColor=vec4(vec3((v>>uint(8*(i%4)))&255u)/255.,1.);
 }`,
  }),
)
boundaryStrip.frustumCulled = false
const camera = new T.Camera()
export function decodeBoundary(bytes, array) {
  const out = new Uint32Array(array.buffer, array.byteOffset, array.length)
  for (let i = 0, j = 0; i < out.length; i += 3, j += 16) {
    for (let c = 0; c < 3; c++) {
      const k = j + c
      out[i + c] = bytes[k] | (bytes[k + 4] << 8) | (bytes[k + 8] << 16) | (bytes[k + 12] << 24)
    }
  }
}
export function boundaryBridge(device, stats) {
  const width = 256,
    height = (area * 8 * 4 * 4) / 3 / width
  const texture = device.createTexture({
    size: [width, height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  })
  const buffer = device.createBuffer({
    size: width * height * 4,
    usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
  })
  return async (renderer, array) => {
    const canvas = renderer.domElement
    const src = renderer.getRenderTarget()
    const w = Math.min(width, Math.max(1, Math.floor(canvas.width / 64)) * 64)
    if (canvas.width < 64) throw Error('MPM transfer requires at least 64 pixels')
    const rows = (array.length * 4) / 3 / w
    const clear = renderer.autoClear
    uniforms.source.value = src.texture
    uniforms.pitch.value = w
    renderer.setRenderTarget(null)
    renderer.autoClear = false
    try {
      for (let y = 0; y < rows;) {
        const h = Math.min(height, rows - y, canvas.height)
        uniforms.base.value = y * w
        renderer.setViewport(0, 0, w, h)
        renderer.render(boundaryStrip, camera)
        device.queue.copyExternalImageToTexture(
          { source: canvas, origin: [0, canvas.height - h], flipY: true },
          { texture },
          [w, h],
        )
        const commands = device.createCommandEncoder()
        commands.copyTextureToBuffer(
          { texture },
          { buffer, offset: y * w * 4, bytesPerRow: w * 4 },
          [w, h],
        )
        device.queue.submit([commands.finish()])
        y += h
      }
    } finally {
      renderer.autoClear = clear
      renderer.setViewport(0, 0, canvas.width, canvas.height)
      renderer.setRenderTarget(src)
    }
    await buffer.mapAsync(GPUMapMode.READ, 0, w * rows * 4)
    try {
      decodeBoundary(new Uint8Array(buffer.getMappedRange(0, w * rows * 4)), array)
      stats.boundaries++
    } finally {
      buffer.unmap()
    }
  }
}
