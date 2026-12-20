// World cells shared by the main, planar, probe and mirror cameras.
// A rect emits throughout its front half-space. Only cull if the *most*
// favourable corner is behind the plane. No distance or energy cutoff.
// Each row is one uint, four receivers per word, eight lights per receiver.
export function binLight(words, index, position, normal, width, length, origin) {
  const dx = width / 4,
    ds = length / 16
  const a = normal.x * dx,
    b = normal.y,
    c = -normal.z * ds
  const h =
    normal.x * (origin - position.x) -
    normal.y * position.y -
    normal.z * position.z +
    Math.max(a, 0) +
    Math.max(b, 0) +
    Math.max(c, 0) +
    0.01
  for (let s = 0; s < 16; s++) {
    for (let y = 0; y < 8; y++) {
      const r = h + s * c + y * b
      const bits =
        (r >= 0 ? 1 : 0) |
        (r + a >= 0 ? 256 : 0) |
        (r + 2 * a >= 0 ? 65536 : 0) |
        (r + 3 * a >= 0 ? 16777216 : 0)
      words[s * 8 + y] |= bits << index
    }
  }
}
export const receiverMask = `
uniform bool indirectOnly;
uint lightsAt(vec3 p){
  vec3 q=vec3((p.x-bounds.x)*4./bounds.y,p.y,-p.z*16./bounds.z);
  if(any(lessThan(q,vec3(0.))) || any(greaterThanEqual(q,vec3(4.,8.,16.))))return 255u;
  if(indirectOnly)return 0u;
  ivec3 k=ivec3(q);
  return (cells[k.z*2+k.y/4][k.y%4] >> uint(8*k.x)) & 255u;
}
`
