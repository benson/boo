// Offline asset build. Capture only from the real headless room routes.
// The production build consumes the checked-in file without requiring a GPU.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const root = process.env.PSO_ROOT || 'art/turnstiles/build/pipelines'
const runs = {
  record: { QUALITY: 'balanced', COLD: 'route' },
  high: { QUALITY: 'high', COLD: 'route', STRIDE: '5' },
  matrix: { COLD: 'matrix' },
  plunge: { COLD: 'sample', QUALITY: 'high' },
}
const keys = new Set()
const merge = process.argv.slice(2)
for (const name of merge.length ? merge : Object.keys(runs)) {
  const folder = root + '/' + name
  if (!merge.length) {
    mkdirSync(folder, { recursive: true })
    const run = spawnSync(process.execPath, ['tools/playthrough.mjs'], {
      stdio: 'inherit',
      env: { ...process.env, ...runs[name], PSO: 'record', ASYNC_FEEDBACK: '1', SHOTS: folder },
    })
    if (run.status !== 0) throw Error('Recording failed in ' + name)
  }
  for (const k of JSON.parse(readFileSync(folder + '/pso.json')).keys) keys.add(k)
}
if (!keys.size) throw Error('No active states')
writeFileSync('src/pipelines.json', '[\n' + [...keys].sort().join(',\n') + '\n]\n')
console.log(keys.size + ' pipeline combinations')
