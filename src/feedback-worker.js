// Device-less Metal fallback. Synchronization, including any CPU mapping
// needed by the 2D canvas, stays on this dedicated worker.
const canvas = new OffscreenCanvas(1, 1)
const ctx = canvas.getContext('2d', { willReadFrequently: true })
self.onmessage = ({ data: { id, image } }) => {
  const { width, height } = image
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  ctx.drawImage(image, 0, 0)
  image.close()
  const bytes = ctx.getImageData(0, 0, width, height).data
  self.postMessage({ id, bytes }, [bytes.buffer])
}
