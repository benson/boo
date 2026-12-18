import * as T from 'three'

// Tileable material map, made once. R is a contour field, G is the rim
// of individual bubbles, B and A break up the lines at two finer scales.
export function foamMap() {
  const size = 512,
    pixels = new Uint8Array(size * size * 4)
  let seed = 173
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const smooth = (x) => x * x * (3 - 2 * x)
  const field = new Float32Array(size * size)
  for (let n = 8; n <= 256; n *= 2) {
    const points = Float32Array.from({ length: n * n }, () => random() - 0.5)
    const at = (i, j) => points[(i % n) + (j % n) * n]
    for (let y = 0, k = 0; y < size; y++) {
      const v = (y * n) / size,
        j = Math.floor(v),
        b = smooth(v - j)
      for (let x = 0; x < size; x++, k++) {
        const u = (x * n) / size,
          i = Math.floor(u),
          a = smooth(u - i)
        field[k] +=
          ((1 - b) * ((1 - a) * at(i, j) + a * at(i + 1, j)) +
            b * ((1 - a) * at(i, j + 1) + a * at(i + 1, j + 1))) *
          (8 / n) ** 0.72
        if (n === 64) pixels[k * 4 + 3] = Math.max(0, Math.min(255, 128 + field[k] * 195))
      }
    }
  }
  for (let i = 0; i < field.length; i++) {
    pixels[4 * i] = Math.max(0, Math.min(255, 128 + field[i] * 190))
    pixels[4 * i + 2] = random() * 255
  }
  for (let i = 0; i < 7700; i++) {
    const cx = random() * size,
      cy = random() * size,
      r = 0.75 + random() ** 4 * 5
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const k = 4 * ((x & (size - 1)) + (y & (size - 1)) * size) + 1
        const rim = Math.max(0, 1 - Math.abs(Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) - r))
        pixels[k] = Math.max(pixels[k], 255 * rim)
      }
  }
  const map = new T.DataTexture(pixels, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}
