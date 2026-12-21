// The room uses MeshStandardMaterial, for which Three doesn't attach
// UniformsGroups. WebGL links std140 blocks at binding zero by default.
// This is the renderer's only block. Its layout is identical across stages.
export const rigSlots = 28 // idle slot plus three lanes of nine independent pontoons
export const hallBlock = `
layout(std140) uniform Hall {
 vec3 shift[${rigSlots}];
 vec3 lean[${rigSlots}];
 vec4 claw[16];
 vec4 eyeshine[8];
 mat4 arms[12];
 vec4 suspension[12];
 highp uvec4 cells[32];
};
`
const data = new Float32Array((2 * rigSlots + 16 + 8 + 48 + 12 + 32) * 4)
const receivers = new Uint32Array(data.buffer, data.byteLength - 512)
let buffer
export function updateHall(renderer, uniforms) {
  const gl = renderer.getContext()
  if (!buffer) {
    buffer = gl.createBuffer()
    gl.bindBuffer(gl.UNIFORM_BUFFER, buffer)
    gl.bufferData(gl.UNIFORM_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer)
    renderer.domElement.addEventListener('webglcontextrestored', () => (buffer = null), {
      once: true,
    })
  } else gl.bindBuffer(gl.UNIFORM_BUFFER, buffer)
  let i = 0
  for (const name of ['shift', 'lean', 'claw', 'eyeshine', 'arms', 'suspension']) {
    for (const v of uniforms[name].value) {
      v.toArray(data, i)
      i += v.isMatrix4 ? 16 : 4
    }
  }
  receivers.set(uniforms.cells.value)
  gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data)
  gl.bindBuffer(gl.UNIFORM_BUFFER, null)
}
