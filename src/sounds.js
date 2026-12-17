// Sample bank for audio.js. Names are files in public/audio/<name>.m4a.
// Every recording's source and licence is listed in public/audio/CREDITS.md.
const n = (base, count) => Array.from({ length: count }, (_, i) => base + '-' + (i + 1))

export const bank = {
  steps: {
    tile: n('step-tile', 6),
    wet: n('step-wet', 6),
    towel: n('step-towel', 4),
    rope: n('step-rope', 4),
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
  pa: n('pa', 2),
  groan: n('groan', 4),
  moan: n('moan', 4),
  creak: n('creak', 4),
  squeak: n('squeak', 4),
  knock: n('knock', 3),
  splash: n('splash', 2),
}

const loopsUsed = ['tone-hall', 'hvac', 'deep', 'underwater', 'slide', 'roar', 'breath', 'breath-fast']
bank.all = [...new Set([...Object.values(bank).flatMap((v) => (Array.isArray(v) ? v : Object.values(v).flat())), ...loopsUsed])]

// Per-room acoustics and levels (dB). Each room is a tiled hall of its own size.
export const rooms = {
  1: { ir: 'hall', tone: -21.5, hvac: -24, lap: -23, deep: -34, dripEvery: 2.2, length: 32 },
  2: { ir: 'hall-long', tone: -21.5, hvac: -26, lap: -22, deep: -32, dripEvery: 2.6, length: 107 },
  3: { ir: 'hall', tone: -22.5, hvac: -24, lap: -22, deep: -32, dripEvery: 1.8, length: 51 },
  4: { ir: 'tower', tone: -21.5, hvac: -26, lap: -23, deep: -30, dripEvery: 2.4, length: 72 },
}
