// Camera stations on the actual ledges and jump route, in game coordinates.
export function landmarks({ n, mode }) {
  const { p, render, renderer } = window.check
  const views = {
    2: [
      [-3.6, 58, 0.32, 0.19, 0.02],
      [4, 43, 0.5, -1.02, -0.1],
    ],
    3: [[0, 13, 2.4, -0.34, -0.09]],
    4: [[0, 11, 9.5, 0.44, -0.21]],
    5: [[0, 10, 0.53, 0.5, 0.06]],
    6: [
      [0, 9, 0.43, -0.51, 0.13],
      [0, 19, 0.43, -1.5, 0.085],
      [0, 9, 0.43, -1.54, 0.43],
    ],
    7: [[1.1, 13.78, 1.37, -0.55, -0.06]],
    8: [[-0.17, 30.54, 6.3, -0.23, -0.19]],
    9: [
      [-0.68, 13.68, 0.88, -0.88, 0.065],
      [1.32, 20.36, 0.8, -1.36, 0.08],
    ],
    10: [[1.45, 13.4, 0.225, 0.68, 0.135]],
    11: [
      [-1.31, 10.6, 0.72, 0.52, -0.05],
      [-0.94, 28.6, 0.55, 1.14, -0.23],
    ],
    12: [[-0.93, 13, 9.45, -0.53, -0.17]],
  }
  const shots = {}
  const film = mode === 'film' && n === 8
  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  for (const [j, [x, s, y, yaw, pitch]] of views[n].entries()) {
    Object.assign(p, { x, s, y, yaw, pitch })
    for (let i = 0; i < (film ? 480 : 20); i++) {
      p.time += 1 / 60
      render()
      if (film && i % 2 === 0) {
        canvas.getContext('2d').drawImage(renderer.domElement, 0, 0, 1280, 720)
        shots['dew-' + String(i / 2).padStart(4, '0')] = canvas.toDataURL('image/webp', 0.94)
      }
    }
    shots[['route', 'detail', 'pipe'][j]] = renderer.domElement.toDataURL('image/webp', 0.95)
  }
  return { shots }
}
