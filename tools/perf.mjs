export async function bench({ n, mode }) {
  const { p, simulate, render, renderer } = window.check,
    timer = window.booPerf
  const rest = new Set(),
    shots = {}
  const impact = mode === 'impact'
  if (impact) {
    await window.check.mpmReady
    Object.assign(p, { x: 1.6, s: 4.8, y: 2, grounded: null })
  }
  p.pitch = -0.38
  const pause = () => new Promise((resolve) => requestAnimationFrame(resolve))
  const warm = impact ? 38 : mode === 'steady' ? 60 : 16,
    count = impact ? 36 : mode === 'steady' ? 100 : 20
  if (mode === 'steady') timer.reset()
  for (let i = 0; i < warm + count; i++) {
    if (i === warm) {
      // On an uncapped renderer a cold FFT can fill the timer query
      // queue before the first warmup draws finish. Drain once outside
      // the measurement interval, with a finite wait for lost queries.
      if (mode === 'steady' && n === 13) {
        for (let j = 0; j < 100 && timer.report().frames < warm; j++)
          await new Promise((resolve) => setTimeout(resolve, 10))
      }
      timer.reset()
    }
    simulate(rest)
    simulate(rest)
    render()
    if (impact) await p.sea?.zones?.pending
    if (i === warm + count - 1) shots.fixed = renderer.domElement.toDataURL()
    await pause()
    // Headless rAF has no vsync. Avoid overrunning the profiler's 1024
    // query cap (and dropping feedback packets) on long High captures.
    // Only pace the image harness, never the live game or ablation clock.
    const submitted = i < warm ? i + 1 : i - warm + 1
    if (mode === 'steady' && submitted % 8 === 0) {
      for (let j = 0; j < 50 && timer.report().frames < submitted - 8; j++)
        await new Promise((resolve) => setTimeout(resolve, 2))
    }
  }
  // An uncapped headless rAF can run hundreds of times while the FFT's
  // last batches are pending. Wait outside the timed loop in wall time.
  for (let j = 0; j < 200 && timer.report().frames < count; j++)
    await new Promise((resolve) => setTimeout(resolve, 10))
  const result = timer.report()
  if (!result.frames) throw Error('No valid frames')
  if (!impact && n === 1) {
    // Exercise the report without user input or touching the system clipboard.
    const button = document.querySelector('aside')?.shadowRoot?.querySelector('button')
    let text
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (s) => {
          text = s
        },
      },
    })
    try {
      await button.onclick()
    } finally {
      delete navigator.clipboard
    }
    if (!text?.includes('DPR') || !text.includes('Feedback') || !text.includes('Post'))
      throw Error('Incomplete overlay')
  }
  if (mode === 'steady') {
    // Same point with the entire free surface behind the camera. Include
    // the resolved image and counters so the before revision can run too.
    timer.reset()
    p.pitch = 1.5
    for (let i = 0; i < 8; i++) {
      simulate(rest)
      simulate(rest)
      render()
      if (i === 7) shots.ceiling = renderer.domElement.toDataURL()
      await pause()
    }
    for (let i = 0; i < 60 && timer.report().frames < 8; i++) await pause()
    const sky = timer.report()
    if (!sky.frames) throw Error('No ceiling samples')
    result.ceiling = { gpu: sky.gpu, calls: sky.calls, triangles: sky.triangles }
  }
  return { shots, result }
}
