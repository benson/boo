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
  const warm = impact ? 38 : 16,
    count = impact ? 36 : 20
  for (let i = 0; i < warm + count; i++) {
    if (i === warm) timer.reset()
    simulate(rest)
    simulate(rest)
    render()
    if (impact) await p.sea?.zones?.pending
    if (i === warm + count - 1) shots.fixed = renderer.domElement.toDataURL()
    await pause()
  }
  for (let j = 0; j < 60 && timer.report().frames < count; j++) await pause()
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
  return { shots, result }
}
