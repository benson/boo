// Sample bank for audio.js. Names are files in public/audio/<name>.m4a.
// Every recording's source and licence is listed in public/audio/CREDITS.md.
const n = (base, count) => Array.from({ length: count }, (_, i) => base + '-' + (i + 1))

export const bank = {
  steps: {
    tile: n('step-tile', 6),
    wet: n('step-wet', 6),
    towel: n('step-towel', 4),
    inflatable: n('step-float', 4),
    foam: n('step-float', 4),
    metal: n('step-metal', 4),
    splash: n('step-splash', 4),
  },
  land: {
    tile: n('land-tile', 3),
    wet: n('land-tile', 3),
  },
  cloth: n('cloth', 4),
  effort: n('effort', 3),
  drip: n('drip', 8),
  lap: n('lap', 3),
  chime: ['chime-1'],
  pa: n('pa', 3),
  groan: n('groan', 4),
  moan: n('moan', 4),
  creak: n('creak', 4),
  squeak: n('squeak', 4),
  knock: n('knock', 3),
  splash: n('splash', 2),
  clank: n('clank', 4),
  plunge: n('plunge', 4),
  stroke: n('stroke', 6),
  bubbles: n('bubbles', 5),
  gasp: ['gasp-1'],
  tick: n('tick', 6),
}

const loopsUsed = ['swell', 'wind', 'waves', 'buzz', 'pump', 'pipe', 'tone-hall', 'hvac', 'deep', 'underwater', 'slide', 'roar', 'breath', 'breath-fast', 'slosh', 'climb-out', 'ballast']
bank.all = [...new Set([...Object.values(bank).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat())), ...loopsUsed])]

// Per-room acoustics and levels (dB). Zone 1 rooms are tiled halls of
// different sizes; Zone 2 is the plant: concrete tunnels, tube lights, pumps.
// buzz/pump/pipe are optional machinery beds; paUnder puts the PA speaker
// under the water.
const lido = { tone: -21.5, hvac: -24, lap: -23, dripEvery: 2.2 }
const plant = { tone: -25, hvac: -30, lap: -24, dripEvery: 1.6, buzz: -24, pipe: -30, pump: -32 }
export const rooms = {
  1: { ...lido, ir: 'hall', deep: -34 },
  2: { ...lido, ir: 'hall-long', tone: -21.5, hvac: -26, lap: -22, deep: -32, dripEvery: 2.6 },
  3: { ...lido, ir: 'hall', tone: -22.5, lap: -22, deep: -32, dripEvery: 1.8 },
  4: { ...lido, ir: 'tower', hvac: -26, deep: -30, dripEvery: 2.4 },
  5: { ...plant, ir: 'tunnel', deep: -30, paUnder: true },
  6: { ...plant, paUnder: true, ir: 'hall-long', deep: -29, pump: -20, buzz: -28 },
  7: { ...plant, ir: 'lockers', deep: -29, pipe: -34, dripEvery: 1.2 },
  8: { ...plant, paUnder: true, ir: 'shaft', deep: -26, buzz: -30, pipe: null, lap: -20, dripEvery: 1.4 },
  // Zone 3, the Deep End: dim halls lit from below, the creature closer.
  9: { ...plant, paUnder: true, ir: 'hall-long', tone: -27, hvac: -34, buzz: null, pipe: null, pump: null, lap: -22, deep: -29, dripEvery: 3 },
  10: { ...plant, paUnder: true, ir: 'hall-long', tone: -26, hvac: -34, buzz: null, pipe: null, pump: null, lap: -21, deep: -29, dripEvery: 3, wave: true },
  11: { ...plant, paUnder: true, ir: 'hall', tone: -28, hvac: -36, buzz: -30, buzzY: -1.2, pipe: null, pump: null, lap: -23, deep: -28, dripEvery: 2.5 },
  12: { ...plant, paUnder: true, ir: 'shaft', tone: -27, hvac: -36, buzz: null, pipe: null, pump: null, lap: -24, deep: -26, dripEvery: 2.2 },
  // The Dry Room: small, warm, dry and still. Nothing below can be heard.
  13: { ...lido, ir: 'lockers', tone: -32, hvac: -30, deep: -90, dripEvery: null, dry: true },
  // Rooms without their own entry yet (new zones) borrow a dim, deep hall.
  default: { ...lido, ir: 'hall', deep: -26, tone: -26 },
}
export const roomSpec = (n) => rooms[n] || rooms.default
