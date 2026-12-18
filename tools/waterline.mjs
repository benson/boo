// Matched overview and low camera positions, expressed as
// [lateral, route distance, eye elevation, yaw, pitch].
export function waterline({ n }) {
  const low = [
    [1.79, 4.47, 0.39, 0.53, 0.035],
    [-1.79, 9.39, 0.41, -0.43, 0.01],
    [1.85, 20.9, 0.53, 0.83, -0.11],
    [-3.15, 1, 0.38, -0.51, 0.34],
    [1.7, 7.73, 0.49, 0.61, 0.04],
    [1.85, 4.89, 0.55, 0.83, -0.046],
    [2.52, 8.27, 0.45, 0.78, 0.21],
    [-1.6, 5.5, 0.49, 2.38, 0.14],
    [1.95, 5.54, 0.34, 0.86, 0.17],
    [-1.38, 4.8, 0.52, -0.51, 0.12],
    [1.51, 5.26, 0.46, 0.73, 0.087],
    [-1.35, 38.34, 0.57, -0.59, 0.21],
  ]
  const route = [
    [0, 3.46, 2.15, -0.05, -0.38],
    [0.11, 3.62, 2.15, 0.06, -0.48],
    [0.12, 17.9, 4.65, 0.03, -0.65],
    [2.82, 1.22, 2.15, 0.42, 0.44],
    [0, 3.46, 2.15, 0, -0.36],
    [0.02, 3.61, 2.15, 0.04, -0.33],
    [0, 3.67, 2.15, 0.03, -0.34],
    [3.89, 28.89, 8.53, 1.39, -0.48],
    [0.04, 3.61, 2.15, 0, -0.41],
    [0, 3.34, 2.15, 0, -0.29],
    [0, 3.61, 2.15, 0.05, -0.37],
    [0, 3.6, 13, 0.03, -0.63],
    [-0.82, 1.66, 2.15, 0.02, -0.31],
  ]

  const { p, render, renderer } = window.check
  const shots = {}
  function take(name, [x, s, h, yaw, pitch]) {
    Object.assign(p, { x, s, y: h - 1.65, yaw, pitch, time: name === 'wash' ? p.time : 5 })
    render()
    shots[name] = renderer.domElement.toDataURL('image/webp', 0.95)
  }
  if (n === 1) take('pillar', [-3.65, 9.19, 1.25, 1.12, -0.17])
  take('hall', route[n - 1])
  if (low[n - 1]) take('line', low[n - 1])
  if (n === 3) take('ring', [-1.2, 24.9, 0.54, -0.7, -0.13])
  if (n === 1) {
    p.time = 0
    for (let i = 0; i < 58; i++) {
      window.check.waterStep()
      if (i % 10 === 9) render()
    }
    take('wash', [-5.76, 26.6, 0.235, 1.1, -0.12])
  }
  return { shots }
}
