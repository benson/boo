import * as T from 'three'

// Fixed work, independent of display resolution, room and A/B variant.
// The recurrence depends on each pixel and cannot be constant-folded.
// Additive blending keeps the driver from eliminating overwritten draws.
const repetitions = 8
export function calibration() {
  const target = new T.WebGLRenderTarget(1024, 1024, { depthBuffer: false })
  const camera = new T.Camera()
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      name: 'GPU calibration',
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `
      void main(){
        vec4 v=vec4(gl_FragCoord.xy*.0007,.723,.48);
        for(int i=0;i<1152;i++){
          v=fract(v.wxyz*vec4(1.37,1.63,1.21,1.04)+v*.843);
        }
        gl_FragColor=vec4(v.xyz*.08,1.);
      }`,
    }),
  )
  mesh.frustumCulled = false
  const channel = new MessageChannel()
  function fence(gl) {
    return new Promise((resolve, reject) => {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (!sync) return reject(Error('Missing calibration fence'))
      gl.flush()
      channel.port1.onmessage = () => {
        const state = gl.clientWaitSync(sync, 0, 0)
        if (state === gl.TIMEOUT_EXPIRED) return channel.port2.postMessage(0)
        gl.deleteSync(sync)
        channel.port1.onmessage = null
        if (state === gl.WAIT_FAILED) reject(Error('Calibration fence failed'))
        else resolve()
      }
      channel.port2.postMessage(0)
    })
  }
  async function measure(renderer) {
    const gl = renderer.getContext()
    // Drain the preceding game frame and prime the actual pipeline.
    const old = renderer.getRenderTarget()
    renderer.setRenderTarget(target)
    renderer.render(mesh, camera)
    renderer.setRenderTarget(old)
    await fence(gl)
    const clear = renderer.autoClear
    const start = performance.now()
    renderer.setRenderTarget(target)
    renderer.autoClear = false
    try {
      for (let i = 0; i < repetitions; i++) renderer.render(mesh, camera)
    } finally {
      renderer.autoClear = clear
      renderer.setRenderTarget(old)
    }
    await fence(gl)
    return (performance.now() - start) / repetitions
  }
  return { measure, mesh }
}
