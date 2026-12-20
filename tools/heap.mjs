// Drive fixed ticks in page context, with the diagnostic overlay off.
// A retained heap alone misses garbage that V8 collected between snapshots.
import { writeFileSync } from 'node:fs'
export async function heap(page, out) {
  await page.evaluate(() => window.check.start(2))
  const client = await page.context().newCDPSession(page)
  const run = (n) =>
    page.evaluate(async (n) => {
      const c = window.check,
        rest = new Set()
      for (let i = 0; i < n; i++) {
        c.simulate(rest)
        c.simulate(rest)
        c.render()
        await new Promise(requestAnimationFrame)
      }
    }, n)
  await client.send('HeapProfiler.enable')
  async function snapshot() {
    await client.send('HeapProfiler.collectGarbage')
    let bytes = 0
    const chunk = (e) => {
      bytes += e.chunk.length
    }
    client.on('HeapProfiler.addHeapSnapshotChunk', chunk)
    await client.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false })
    client.off('HeapProfiler.addHeapSnapshotChunk', chunk)
    return { bytes, ...(await client.send('Runtime.getHeapUsage')) }
  }
  await run(120)
  const before = await snapshot()
  await client.send('HeapProfiler.startSampling', {
    samplingInterval: 8192,
    includeObjectsCollectedByMajorGC: true,
    includeObjectsCollectedByMinorGC: true,
  })
  const frames = 360
  await run(frames)
  const { profile } = await client.send('HeapProfiler.stopSampling')
  const after = await snapshot()
  const sites = {}
  function visit(node, caller) {
    const f = node.callFrame
    const source = f.url.split('/src/')[1]
    if (source) caller = source.split('?')[0] + ':' + (f.lineNumber + 1) + ' ' + f.functionName
    if (node.selfSize) sites[caller] = (sites[caller] ?? 0) + node.selfSize
    for (const c of node.children) visit(c, caller)
  }
  visit(profile.head, 'other')
  const allocations = Object.entries(sites)
    .map(([site, n]) => [site, Math.round(n / frames)])
    .sort((a, b) => b[1] - a[1])
  const bytesPerFrame = allocations.reduce((total, [, bytes]) => total + bytes, 0)
  const report = { before, after, frames, allocations, bytesPerFrame }
  writeFileSync(out + '/heap.json', JSON.stringify(report, null, 2))
  console.log(before, after, bytesPerFrame, allocations.slice(0, 12))
  // A leak check alone would pass even if every cable substep allocated
  // again. Leave room for sampling noise and differences between V8 builds.
  if (process.env.HEAP !== 'baseline' && bytesPerFrame > 1024 * 1024)
    throw Error('Lap Pool transient allocation exceeded 1 MiB/frame')
  if (!before.bytes || !after.bytes || after.usedSize - before.usedSize > 2 * 1024 * 1024)
    throw Error('Steady state retained heap growth')
}
