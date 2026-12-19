// Sound for boo. Recorded samples (public/audio, credits in public/audio/CREDITS.md)
// played through Web Audio: HRTF panning for things in the room, a measured
// impulse response for the hall, and separate buses so the stare system can
// duck the world while the player's own body stays audible.
import { pumpClock, crest } from './game.js'
import { bank, roomSpec } from './sounds.js'

const { random, min, max, hypot, sin, cos } = Math
const pick = (list) => list[Math.floor(random() * list.length)]
const vary = (amount) => 1 + (random() * 2 - 1) * amount
const dB = (v) => 10 ** (v / 20)
// Overall level: a quiet mix with real dynamics, lifted so it plays at a
// normal listening level; the limiter catches the loudest splashes.
const makeup = dB(8)

let ctx, out, muffle, master, verb, verbOut, under
let world, body, below
let volume = 0.6,
  roomN = 1,
  allLoaded = false
const buffers = new Map(),
  decoded = new Map(),
  irs = new Map(),
  loops = []
let state = fresh()
let toyClock = new WeakMap(),
  machine = new WeakMap()
// Names to skip, for rendering stems offline (tools/audio).
export const mute = new Set()
const muted = (name) => mute.size && [...mute].some((m) => name.startsWith(m))

function fresh() {
  return {
    dripAt: 1 + random() * 2,
    fidgetAt: 8,
    paAt: 40 + random() * 50,
    groanAt: 25 + random() * 30,
    steps: 0,
    foot: 0,
    fall: 0,
    grounded: null,
    dead: false,
    ride: null,
    bedsDue: true,
    stroke: 0,
    dripUntil: 0,
    bodyDripAt: 0,
    winded: 0,
    leakAt: 0,
  }
}

function gainNode(dest, gain = 1) {
  const node = ctx.createGain()
  node.gain.value = gain
  if (dest) node.connect(dest)
  return node
}

// A bus has a dry path and its own reverb send, so ducking a bus ducks the
// echo of everything on it as well.
function makeBus() {
  const bus = gainNode(master)
  bus.send = gainNode(verb)
  return bus
}
function ride(bus, value, now, tau) {
  bus.gain.setTargetAtTime(value, now, tau)
  bus.send.gain.setTargetAtTime(value, now, tau)
}

async function fetchBuffer(name) {
  const res = await fetch(import.meta.env.BASE_URL + 'audio/' + name + '.m4a')
  if (!res.ok) throw new Error('audio ' + name + ' ' + res.status)
  return ctx.decodeAudioData(await res.arrayBuffer())
}

function load(names) {
  return Promise.all(
    names.map((name) => {
      if (!buffers.has(name))
        buffers.set(
          name,
          fetchBuffer(name)
            .then((b) => decoded.set(name, b))
            .catch((err) => console.warn(err)),
        )
      return buffers.get(name)
    }),
  )
}

function panner([x, y, s], ref) {
  const p = ctx.createPanner()
  p.panningModel = 'HRTF'
  p.distanceModel = 'inverse'
  p.refDistance = ref
  p.rolloffFactor = 1
  p.maxDistance = 500
  p.positionX.value = x
  p.positionY.value = y
  p.positionZ.value = -s
  return p
}

// Shared voice setup: source -> optional filter -> level -> (panner) -> bus,
// plus level -> wet -> the bus's reverb send.
function voice(buffer, { at, gain, wet, bus, rate, filter, ref }) {
  const src = ctx.createBufferSource()
  src.buffer = buffer
  src.playbackRate.value = rate
  let node = src
  if (filter) {
    const f = ctx.createBiquadFilter()
    f.type = filter.type || 'lowpass'
    f.frequency.value = filter.freq
    f.Q.value = filter.q ?? 0.7
    node = node.connect(f)
  }
  const level = gainNode(null, gain)
  node.connect(level)
  const pan = at && panner(at, ref)
  if (pan) level.connect(pan).connect(bus)
  else level.connect(bus)
  if (wet) level.connect(gainNode(bus.send, wet))
  return { src, level, pan }
}

// One-shot sample. `at` is a world position [x, y, s] for HRTF panning, or
// null for sounds inside the player's head. `wet` is the reverb send.
function play(name, { at = null, gain = 1, rate = 1, wet = 0.3, bus = world, delay = 0, filter, ref = 1 } = {}) {
  const buffer = decoded.get(name)
  if (!buffer || muted(name)) return null
  const v = voice(buffer, { at, gain, wet, bus, rate, filter, ref })
  v.src.start(ctx.currentTime + delay)
  return v
}

// Looping bed that fades in; returns the voice so callers can ride its level.
function loop(name, { at = null, gain = 1, wet = 0.2, bus = world, rate = 1, ref = 1.5, filter } = {}) {
  const buffer = decoded.get(name)
  if (!buffer || muted(name)) return null
  const v = voice(buffer, { at, gain: 0, wet, bus, rate, filter, ref })
  v.src.loop = true
  v.level.gain.setTargetAtTime(gain, ctx.currentTime, 1.2)
  v.src.start(ctx.currentTime, random() * buffer.duration)
  loops.push(v)
  return v
}

function stopLoops() {
  const now = ctx.currentTime
  for (const l of loops.splice(0)) {
    l.level.gain.cancelScheduledValues(now)
    l.level.gain.setTargetAtTime(0, now, 0.3)
    l.src.stop(now + 2)
  }
}

export function startAudio(context) {
  if (ctx) return ctx.resume()
  ctx = context || new AudioContext({ latencyHint: 'interactive' })
  // Final stage: a gentle limiter so a big splash never clips.
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -6
  limiter.knee.value = 6
  limiter.ratio.value = 8
  limiter.attack.value = 0.003
  limiter.release.value = 0.25
  limiter.connect(ctx.destination)
  out = gainNode(limiter, volume)
  // Everything above the water goes through `muffle`, closed when you go under.
  muffle = ctx.createBiquadFilter()
  muffle.type = 'lowpass'
  muffle.frequency.value = 20000
  muffle.Q.value = 0.5
  muffle.connect(out)
  master = gainNode(muffle, makeup)
  verb = ctx.createConvolver()
  verbOut = gainNode(master)
  verb.connect(verbOut)
  world = makeBus()
  body = makeBus()
  below = makeBus()
  under = gainNode(out, 0)
  state.bedsDue = true
  loadRoom(roomN)
  return load(bank.all).then(() => (allLoaded = true))
}

function loadRoom(n) {
  const spec = roomSpec(n)
  if (!irs.has(spec.ir)) irs.set(spec.ir, fetchBuffer('ir/' + spec.ir).catch(() => null))
  return irs.get(spec.ir).then((ir) => {
    if (ir && roomN === n) verb.buffer = ir
  })
}

function startBeds(room) {
  const spec = roomSpec(room.n),
    L = room.length
  stopLoops()
  // Air handling and the faint wash of a big wet room, everywhere at once.
  loop('tone-hall', { gain: dB(spec.tone), wet: 0 })
  loop('hvac', { gain: dB(spec.hvac), wet: 0.05, at: [7, 6, L * 0.6], ref: 8 })
  // Plant machinery: tube lights overhead, water in the pipes, the pumps.
  // Each tube fixture has its own hum: alternating the clean tube buzz and a
  // rougher ballast, each slightly off pitch from the next.
  state.tubes = []
  if (spec.buzz)
    [0.2, 0.55, 0.85].forEach((f, i) => {
      const at = [random() * 6 - 3, spec.buzzY ?? 2.7, L * f]
      state.tubes.push(at)
      loop(i % 2 ? 'ballast' : 'buzz', { gain: dB(spec.buzz + (i % 2 ? -3 : 0)), wet: 0.15, at, ref: 1, rate: vary(0.02), filter: spec.buzzY < 0 ? { freq: 600 } : undefined })
    })
  state.tickAt = 3 + random() * 8
  if (spec.pipe) for (const f of [0.3, 0.7]) loop('pipe', { gain: dB(spec.pipe), wet: 0.3, at: [random() < 0.5 ? -5 : 6, 1.5, L * f], ref: 2 })
  if (spec.wave) state.swell = loop('swell', { gain: 0, wet: 0.12, at: [0, 0, L], ref: 2 })
  if (spec.dry) state.paAt = state.groanAt = Infinity
  if (spec.paUnder) state.paAt = room.n === 5 ? 6 + random() * 8 : 25 + random() * 30
  state.pumps = spec.pump ? [0.25, 0.5, 0.75].map((f) => loop('pump', { gain: dB(spec.pump), wet: 0.4, at: [0, -1, L * f], ref: 5, rate: vary(0.03) })).filter(Boolean) : []
  // Water lapping against the tiled islands, at most one emitter every few metres.
  let last = spec.dry ? Infinity : -Infinity
  for (const b of [...room.blocks].sort((a, c) => a.s - c.s)) {
    if (b.floating || b.s - last < 6) continue
    last = b.s
    const side = random() < 0.5 ? -1 : 1
    loop(pick(bank.lap), { gain: dB(spec.lap), wet: 0.5, at: [b.x + side * (b.w / 2 + 0.2), 0, b.s], ref: 1.5 })
  }
  state.deep = loop('deep', { bus: below, gain: 0, wet: 0, filter: { freq: 160 } })
  state.breath = loop('breath', { bus: body, gain: dB(-32), wet: 0.02 })
  state.breathFast = loop('breath-fast', { bus: body, gain: 0, wet: 0.02 })
  // Water right at your chin while you swim, and the pool heard from inside
  // it; both silent until you are in.
  state.slosh = loop('slosh', { bus: body, gain: 0, wet: 0.3 })
  state.inside = loop('underwater', { bus: under, gain: 1, wet: 0 })
}

export function resetAudio(n) {
  roomN = n
  state = fresh()
  toyClock = new WeakMap()
  machine = new WeakMap()
  if (!ctx) return
  loadRoom(n)
  const now = ctx.currentTime
  for (const p of [muffle.frequency, master.gain, under.gain]) p.cancelScheduledValues(now)
  muffle.frequency.setValueAtTime(20000, now)
  master.gain.setTargetAtTime(makeup, now, 0.4)
  under.gain.setTargetAtTime(0, now, 0.2)
  for (const b of [world, body, below]) ride(b, 1, now, 0.3)
}

export function pauseAudio() {
  ctx?.suspend()
}

export function setVolume(v) {
  volume = v
  if (out) out.gain.value = v
}

function surface(b) {
  if (!b) return 'tile'
  if (b.type === 'ring' || b.type === 'raft') return 'inflatable'
  if (['seat', 'ladder', 'pad', 'bank', 'down'].includes(b.type)) return 'metal'
  return { wet: 'wet', towel: 'towel', rope: 'rope', noodle: 'foam', beam: 'pipe', grille: 'grate' }[b.type] || 'tile'
}

// Slow, uneven pitch drift on a playing voice, as from a speaker under water.
function warble(v, delay = 0) {
  const at = ctx.currentTime + delay
  for (const [hz, depth] of [[0.43, 0.011], [1.7, 0.004]]) {
    const lfo = ctx.createOscillator()
    lfo.frequency.value = hz * vary(0.2)
    const g = gainNode(v.src.playbackRate, depth)
    lfo.connect(g)
    lfo.start(at)
    lfo.stop(at + v.src.buffer.duration + 1)
  }
}

// One foot coming down, alternating left and right of the body.
function footstep(p, kind, weight = 1) {
  const side = (state.foot = 1 - state.foot) ? 0.13 : -0.13
  const at = [p.x + cos(p.yaw) * side, p.y + 0.02, p.s - sin(p.yaw) * side]
  const o = { at, bus: body, ref: 1.6, wet: 0.55 }
  if (kind === 'rope') {
    // Lane-rope floats: a hollow plastic knock, water slapping, a cable creak.
    play(pick(bank.knock), { ...o, gain: dB(-12) * weight * vary(0.3), rate: vary(0.12) })
    play(pick(bank.steps.splash), { ...o, gain: dB(-17) * weight * vary(0.3), rate: vary(0.1) })
    if (random() < 0.3) play(pick(bank.creak), { ...o, gain: dB(-22) * vary(0.3), rate: vary(0.1) })
    return
  }
  if (kind === 'pipe' || kind === 'grate') {
    // A hollow steel pipe rings low; a grate rattles in its frame.
    play(pick(bank.steps.metal), { ...o, gain: dB(-2) * weight * vary(0.2), rate: (kind === 'pipe' ? 0.78 : 1.1) * vary(0.05) })
    if (kind === 'grate') play(pick(bank.clank), { ...o, gain: dB(-24) * weight * vary(0.3), rate: 1.6 * vary(0.1), filter: { type: 'highpass', freq: 900 } })
    return
  }
  const set = bank.steps[kind] || bank.steps.tile
  // Creeping (slow walk) lands softly: quieter and duller.
  const soft = weight < 0.8 ? { type: 'lowpass', freq: 1800 + 4000 * weight } : undefined
  const trim = { towel: -4, inflatable: -9, foam: -9, metal: -3 }[kind] || 0
  play(pick(set), { ...o, gain: dB(1 + trim) * weight * vary(0.18), rate: vary(0.05), filter: soft })
  // Body weight: the heel's low thud, which the close-miked takes lack.
  if (kind === 'tile' || kind === 'wet' || kind === 'towel')
    play(pick(bank.land.tile), { ...o, wet: 0.2, gain: dB(-13 + trim) * weight * vary(0.2), rate: 0.85 * vary(0.06), filter: { freq: 450 } })
  if (kind === 'wet' && random() < 0.5) play(pick(bank.steps.splash), { ...o, gain: dB(-18) * weight * vary(0.3), rate: vary(0.08) })
  if (kind === 'inflatable') play(pick(bank.squeak), { ...o, gain: dB(-16) * weight * vary(0.3), rate: vary(0.12) })
}

function listener(p) {
  const l = ctx.listener,
    t = ctx.currentTime,
    y = p.y + 1.65
  if (l.positionX) {
    l.positionX.setValueAtTime(p.x, t)
    l.positionY.setValueAtTime(y, t)
    l.positionZ.setValueAtTime(-p.s, t)
    l.forwardX.setValueAtTime(-sin(p.yaw), t)
    l.forwardY.setValueAtTime(0, t)
    l.forwardZ.setValueAtTime(-cos(p.yaw), t)
    l.upX.setValueAtTime(0, t)
    l.upY.setValueAtTime(1, t)
    l.upZ.setValueAtTime(0, t)
  } else {
    l.setPosition(p.x, y, -p.s)
    l.setOrientation(-sin(p.yaw), 0, -cos(p.yaw), 0, 1, 0)
  }
}

function die(p) {
  const now = ctx.currentTime
  state.dead = true
  // Swimming, it was always the thing below that ended it.
  const swim = p.swimming || p.escape
  const stared = swim || p.y > 0
  if (stared) {
    // The thing below takes you: a vast low groan, then the water closes over.
    play('roar', { bus: below, gain: dB(-3), wet: 0 })
    play(pick(bank.moan), { bus: below, gain: dB(-6), rate: 0.3, wet: 0, filter: { freq: 300 } })
  }
  const t = now + (stared ? 0.6 : 0.15)
  if (swim) {
    // Dragged under from the surface: a heavy churn, then bubbles past your ears.
    play(pick(bank.plunge), { bus: body, gain: dB(-5), rate: 0.7, wet: 0.3, delay: t - now - 0.1, filter: { freq: 1600 } })
    play(pick(bank.bubbles), { bus: under, gain: dB(2), wet: 0, delay: t - now + 0.05 })
    play(pick(bank.bubbles), { bus: under, gain: dB(-3), rate: 0.75, wet: 0, delay: t - now + 0.45 })
  } else play(pick(bank.splash), { at: [p.x, 0, p.s + 0.4], gain: dB(-2), wet: 0.4, bus: body, delay: t - now - 0.15, ref: 2 })
  // Under the surface: the hall goes dull and distant, then everything fades.
  muffle.frequency.cancelScheduledValues(now)
  muffle.frequency.setValueAtTime(20000, t)
  muffle.frequency.exponentialRampToValueAtTime(350, t + 0.2)
  ride(world, 0.3, t, 0.2)
  const u = loop('underwater', { bus: under, gain: 1, wet: 0 })
  if (u) u.level.gain.setTargetAtTime(1, t, 0.05)
  under.gain.setValueAtTime(0, now)
  under.gain.setTargetAtTime(dB(-4), t, 0.08)
  under.gain.setTargetAtTime(0, t + 1.4, 0.35)
  master.gain.setTargetAtTime(0, t + 0.9, 0.35)
}

// In the water. Everything here reads state the game already keeps:
// p.swimming and p.escape (the ladder), the stroke clock, and how high the
// ears sit above the local water surface, measured as view.js measures the
// camera's immersion.
function swim(p, room, now) {
  const t = p.time,
    wet = p.swimming || p.escape
  if (wet) {
    const level = (p.sea?.sample ? p.sea.sample(p.x, p.s) : 0) + (room.n === 10 && !p.sea?.stream ? crest(t, p.s) : 0)
    const ear = p.y + 1.57 - level
    // 0 with the ears clear, 1 with the head under. Treading water the ears
    // ride the waterline, so every stroke dips them in and out.
    const sub = min(1, max(0, -ear / 0.12))
    muffle.frequency.setTargetAtTime(18000 * (420 / 18000) ** sub, now, 0.025)
    // Deeper down the pool's own noise thins out and the deep takes over.
    state.depth = max(0, level - p.y - 1.65)
    under.gain.setTargetAtTime(dB(-5) * sub * (1 - 0.65 * min(1, state.depth / 12)), now, 0.04)
    if (!state.wet) {
      // Going in: the body hits, then the rush of bubbles as you go under.
      const force = min(1, max(0.35, (p.entrySpeed ?? state.fall) / 10))
      play(pick(bank.plunge), { at: [p.x, 0, p.s], bus: body, gain: dB(-1) * (0.45 + 0.55 * force), rate: vary(0.04), wet: 0.6, ref: 2 })
      // Heard from under the surface the same hit is one dull, heavy rush.
      play(pick(bank.plunge), { bus: under, gain: dB(3) * force, rate: 0.8 * vary(0.04), wet: 0, filter: { freq: 900 } })
      play(pick(bank.bubbles), { bus: under, gain: dB(-2) * force, rate: vary(0.08), wet: 0, delay: 0.1 })
      state.stroke = Math.floor(p.stroke * 2)
      state.shock = true
    }
    if (sub > 0.7 && !state.under) {
      state.under = true
      state.underAt = t
    } else if (sub < 0.2 && state.under) {
      state.under = false
      // Back up after a real dunk: water streams off your head and you gulp air.
      const held = t - state.underAt
      if (held > 0.15) play(pick(bank.steps.splash), { bus: body, gain: dB(-16) * vary(0.2), rate: vary(0.08), wet: 0.2 })
      if (state.shock || held > 0.5) {
        // The first breath after going in is the cold-shock gasp.
        play(pick(bank.gasp), { bus: body, gain: dB(state.shock ? -9 : -14) * vary(0.15), rate: vary(0.05), wet: 0.08, delay: 0.04 })
        state.shock = false
      } else if (held > 0.15) play(pick(bank.effort), { bus: body, gain: dB(-20) * vary(0.2), wet: 0.05, delay: 0.05 })
    }
    // Holding your breath under: as air runs low, a little escapes; when it
    // runs out the rest goes in one burst and you claw for the surface.
    if (sub > 0.8 && p.air !== undefined) {
      if (p.air < 0.45 && t > state.leakAt) {
        state.leakAt = t + 0.6 + 3 * p.air + random()
        play(pick(bank.bubbles), { bus: under, gain: dB(-14 + 8 * (0.45 - p.air)) * vary(0.3), rate: 1.25 * vary(0.1), wet: 0 })
      }
      if (p.gasp && !state.outOfAir) play('bubbles-5', { bus: under, gain: dB(-2), wet: 0 })
    }
    state.outOfAir = !!p.gasp
    // A duck dive: the surface closes over your head.
    if (p.diving && !state.diving) play(pick(bank.bubbles), { bus: under, gain: dB(-8), rate: 0.9 * vary(0.1), wet: 0, delay: 0.1 })
    state.diving = !!p.diving
    state.sub = sub
    state.fall = 0
    state.steps = p.steps
  } else if (state.wet) {
    state.depth = 0
    muffle.frequency.setTargetAtTime(20000, now, 0.05)
    under.gain.setTargetAtTime(0, now, 0.05)
    state.under = false
  }

  if (p.swimming) {
    const moving = hypot(p.vx, p.vs) > 0.6,
      half = Math.floor(p.stroke * 2)
    state.slosh?.level.gain.setTargetAtTime(state.sub > 0.8 ? 0 : dB(moving ? -15 : -21), now, 0.15)
    if (half !== state.stroke) {
      state.stroke = half
      const pull = half % 2 === 0,
        at = [p.x - sin(p.yaw) * 0.45, 0, p.s + cos(p.yaw) * 0.45],
        o = { at, bus: body, ref: 1.2, wet: 0.45, rate: vary(0.08) }
      if (state.sub > 0.8) {
        // A stroke with your head under: dull churn and your own bubbles.
        play(pick(bank.stroke), { ...o, gain: dB(-12) * vary(0.2), filter: { freq: 700 } })
        if (pull) play(pick(bank.bubbles), { bus: under, gain: dB(-10) * vary(0.3), rate: vary(0.1), wet: 0 })
      } else if (moving) {
        // The arms' pull breaks the surface; the kick stays under it.
        play(pick(bank.stroke), { ...o, gain: dB(pull ? -4 : -16) * vary(0.2), filter: pull ? undefined : { freq: 1100 } })
        if (pull && random() < 0.6) play(pick(bank.effort), { bus: body, gain: dB(-24) * vary(0.3), wet: 0.05, delay: 0.15 })
      } else if (pull) {
        // Treading water: small sculling sounds close in front.
        play(pick(bank.stroke), { ...o, gain: dB(-17) * vary(0.3), filter: { freq: 2200 } })
      }
    }
  } else state.slosh?.level.gain.setTargetAtTime(0, now, 0.4)

  if (p.escape && !state.escape) {
    // A hand slaps onto the rung, the body heaves out, water pours off it,
    // a foot finds the bottom rung.
    const l = p.escape,
      at = [p.x + l.dx * 0.3, p.y + 1.4, p.s + l.ds * 0.3],
      o = { at, bus: body, ref: 1.4, wet: 0.45 }
    play(pick(bank.steps.metal), { ...o, gain: dB(-9) * vary(0.2), rate: 1.3 * vary(0.05) })
    play(pick(bank.stroke), { ...o, at: [p.x, 0, p.s], gain: dB(-7), rate: 0.85 })
    play(pick(bank.effort), { bus: body, gain: dB(-14) * vary(0.2), wet: 0.05, delay: 0.08 })
    play('climb-out', { ...o, at: [p.x, 0.3, p.s], gain: dB(-3), delay: 0.15 })
    play(pick(bank.steps.metal), { ...o, at: [p.x, p.y + 0.4, p.s], gain: dB(-7) * vary(0.2), rate: 0.95 * vary(0.05), delay: 0.32 })
  }
  if (state.escape && !p.escape && !p.swimming) {
    state.dripUntil = t + 10
    state.winded = t + 6
    state.bodyDripAt = t + 0.2
  }
  // Out: water runs off you onto the deck, slower and slower.
  if (!wet && t < state.dripUntil && t > state.bodyDripAt) {
    const left = (state.dripUntil - t) / 10
    state.bodyDripAt = t + 0.12 + (1 - left) * 1.2 * random()
    play(pick(bank.drip), { at: [p.x + (random() - 0.5) * 0.4, p.y, p.s + (random() - 0.5) * 0.4], bus: body, gain: dB(-22) * left * vary(0.4), rate: 1.2 * vary(0.2), wet: 0.3, ref: 1 })
  }
  state.wet = wet
  state.escape = p.escape
}

export function sound(p, room) {
  if (!ctx || !allLoaded) return
  const now = ctx.currentTime,
    t = p.time,
    spec = roomSpec(room.n)
  listener(p)
  if (state.bedsDue) {
    state.bedsDue = false
    startBeds(room)
  }
  if (p.death) {
    if (!state.dead) die(p)
    return
  }

  // Stare: the thing below starts rising at 2.4 (as drawn in ocean.js); at
  // 3.9 the room goes silent; past 5.1 it is right under you.
  const silence = p.stare >= 3.9,
    rising = p.stare >= 5.1,
    approach = min(1, max(0, (p.stare - 2.4) / 3.6)) ** 3
  ride(world, silence ? dB(-36) : 1, now, silence ? 0.15 : 0.7)
  if (state.deep) {
    // Far below it cruises, so the rumble breathes on a slow, uneven cycle.
    const cruise = 0.5 + 0.5 * sin(t * 0.09) * sin(t * 0.037 + 1)
    // In the Silence stage even the deep goes quiet, until it starts to rise.
    const hush = silence && !rising ? 0.3 : 1
    const down = 1 + 2.5 * min(1, (state.depth || 0) / 10)
    state.deep.level.gain.setTargetAtTime(dB(spec.deep) * (hush * (0.6 + cruise) * down + 5 * approach), now, rising ? 0.3 : silence ? 0.25 : 1.2)
    state.deep.src.playbackRate.setTargetAtTime(0.8 + 0.3 * approach, now, 1)
  }
  if (rising && !state.risen) {
    state.risen = true
    // Close now: a humpback call slowed to a low, searching groan.
    play(pick(bank.groan), { bus: below, gain: dB(-14), rate: 0.45, wet: 0, filter: { freq: 700 } })
  }
  if (p.stare < 3) state.risen = false

  // Breathing: steady and quiet; fast and close once the room goes silent.
  // Swimming for the ladder, you are breathing hard from the first stroke.
  if (state.breath) {
    const hard = p.swimming || p.escape || t < state.winded
    // No breathing at all with your head under.
    const held = (p.swimming || p.escape) && state.sub > 0.5
    state.breath.level.gain.setTargetAtTime(silence || hard ? 0 : dB(-32), now, 0.6)
    state.breathFast.level.gain.setTargetAtTime(held ? 0 : silence ? dB(rising ? -14 : -19) : hard ? dB(-20) : 0, now, held ? 0.08 : 0.4)
  }

  swim(p, room, now)

  // Footsteps: stride lengthens with speed, as in a real gait.
  const ground = p.grounded,
    speed = hypot(p.vx, p.vs)
  // Just out of the water, every step leaves a wet print.
  let kind = surface(ground)
  if (kind === 'tile' && t < state.dripUntil) kind = 'wet'
  if (p.steps < state.steps) state.steps = p.steps
  if (ground && p.steps - state.steps > 0.5 + 0.2 * speed) {
    state.steps = p.steps
    footstep(p, kind, min(1, 0.45 + speed / 5))
  }

  // Standing still for a while: the small sounds of a body shifting its weight.
  if (!ground || speed > 0.1) state.fidgetAt = t + 6 + random() * 8
  else if (t > state.fidgetAt) {
    state.fidgetAt = t + 5 + random() * 10
    play(pick(bank.cloth), { gain: dB(-30) * vary(0.3), rate: 0.9 * vary(0.08), wet: 0.1, bus: body })
  }

  // Jumps and landings.
  if (!ground && p.vy < 0) state.fall = max(state.fall, -p.vy)
  if (state.grounded && !ground && p.vy > 0) {
    footstep(p, surface(state.grounded), 0.8)
    play(pick(bank.cloth), { gain: dB(-20) * vary(0.2), rate: vary(0.06), wet: 0.05, bus: body })
    if (random() < 0.4) play(pick(bank.effort), { gain: dB(-32) * vary(0.2), wet: 0.05, bus: body })
  }
  if (!state.grounded && ground) {
    const impact = min(1, state.fall / 8)
    if (impact > 0.15) {
      const at = [p.x, p.y, p.s]
      if (kind === 'tile' || kind === 'wet' || kind === 'towel')
        play(pick(bank.land.tile), { at, gain: dB(kind === 'towel' ? -16 : -10) * (0.4 + 0.6 * impact), rate: vary(0.04), wet: 0.4, bus: body, ref: 1.6, filter: kind === 'towel' ? { freq: 1200 } : undefined })
      // Floating toys take a landing by pushing water away.
      if (ground.floating) play(pick(bank.steps.splash), { at: [p.x, 0, p.s], gain: dB(-12) * impact, rate: vary(0.1), wet: 0.4, bus: body, ref: 1.6 })
      play(pick(bank.cloth), { gain: dB(-20) * impact, rate: vary(0.06), wet: 0.05, bus: body, delay: 0.03 })
      if (kind !== 'tile' && kind !== 'wet') footstep(p, kind, impact)
      if (kind === 'wet') play(pick(bank.steps.splash), { at, gain: dB(-14) * impact, wet: 0.4, bus: body, ref: 1.6 })
    }
    state.steps = p.steps
    state.fall = 0
  }
  state.grounded = ground

  // Drips somewhere in the hall, always a few metres away.
  if (spec.dripEvery && t > state.dripAt) {
    state.dripAt = t + spec.dripEvery * (0.3 + random() * 1.4)
    const a = random() * Math.PI * 2,
      d = 4 + random() * 16
    play(pick(bank.drip), {
      at: [max(-6.5, min(7.8, p.x + cos(a) * d)), random() < 0.6 ? 0 : 0.5, p.s + sin(a) * d],
      gain: dB(-16) * vary(0.5),
      rate: vary(0.15),
      wet: 1.2,
    })
  }

  // A tube's ballast ticking now and then, once or in a short run.
  if (state.tubes?.length && t > state.tickAt) {
    state.tickAt = t + 4 + random() * 14
    const at = pick(state.tubes),
      dull = spec.buzzY < 0 ? { freq: 900 } : undefined
    for (let k = 0, n = random() < 0.3 ? 2 + Math.floor(random() * 3) : 1; k < n; k++)
      play(pick(bank.tick), { at, gain: dB(spec.buzz + 2) * vary(0.4), rate: vary(0.1), wet: 0.5, ref: 1, delay: k * (0.06 + random() * 0.18), filter: dull })
  }

  // Distant PA: a chime, then an announcement from a far speaker, never clear.
  if (t > state.paAt) {
    state.paAt = t + 60 + random() * 120
    const at = [random() < 0.5 ? -6 : 7.5, 4, p.s + (random() < 0.5 ? -1 : 1) * (30 + random() * 25)]
    // Mostly heard as reverb: the far speaker's direct sound barely arrives.
    // In the filter gallery the speaker is under the water: dull and close.
    const sunk = spec.paUnder
    const o = sunk ? { at: [at[0], -2.5, p.s + (at[2] - p.s) * 0.3], ref: 2, wet: 0.5 } : { at, ref: 3, wet: 1.2 }
    const band = (f) => (sunk ? { freq: f * 0.6 } : { type: 'bandpass', freq: f, q: 0.5 })
    const chime = pick(bank.chime),
      pa = pick(bank.pa)
    if (sunk) {
      // A speaker under the water: dull through the surface, and the water
      // over the cone makes its pitch waver. With your own head under, the
      // same speaker is suddenly near and clear.
      for (const [name, gain, delay, freq] of [[chime, -19, 0, 600], [pa, -16, 2.4, 390]]) {
        const v = play(name, { ...o, gain: dB(gain), delay, filter: { freq } })
        if (v) warble(v, delay)
        const w = play(name, { ...o, gain: dB(gain - 9), delay: delay + 0.045, rate: 0.994, wet: 1.4, filter: { freq: freq * 0.7 } })
        if (w) warble(w, delay)
        if (state.sub > 0.5) play(name, { bus: under, gain: dB(gain + 4), delay, wet: 0, filter: { freq: 2600 } })
      }
    } else {
      play(chime, { ...o, gain: dB(-26), filter: band(1000) })
      play(pa, { ...o, gain: dB(-31), delay: 2.4, filter: band(650) })
    }
  }

  // Something very large, far below, moving.
  if (t > state.groanAt) {
    state.groanAt = t + 45 + random() * 60
    // A blue whale's call, slowed back to its true pitch: felt more than heard.
    play(pick(bank.moan), { bus: below, gain: dB(spec.deep + 10), rate: 0.25 + random() * 0.08, wet: 0, filter: { freq: 220 } })
  }

  // Floating toys: each on its own clock, an occasional soft bump on still
  // water, rapid knocking once the thing below rocks the surface.
  const rock = min(1, max(0, (p.stare - 5.1) / 0.9))
  for (const b of room.blocks) {
    if (!b.floating || b === ground) continue
    const due = toyClock.get(b)
    if (due === undefined || (rock && due - t > 1.5)) toyClock.set(b, t + (rock ? 0.3 : 3) + random() * (rock ? 1.2 : 14))
    if (due === undefined || t < due) continue
    toyClock.delete(b)
    if (hypot(b.x - p.x, b.s - p.s) > 16) continue
    const set = b.type === 'rope' ? bank.creak : b.type === 'noodle' ? bank.knock : bank.squeak
    const o = { at: [b.x, b.y, b.s], wet: 0.5, ref: 1.5 }
    play(pick(set), { ...o, gain: dB(-26 + 12 * rock) * vary(0.3), rate: vary(0.15) })
    if (b.type !== 'rope') play(pick(bank.steps.splash), { ...o, gain: dB(-28 + 8 * rock) * vary(0.3), rate: vary(0.1) })
  }

  // A peeker withdrawing, at the edge of hearing: a small wet sound when one
  // slips back under the waterline, one soft bare step when a figure in a
  // doorway or behind a screen pulls away.
  const peeker = room.encounters?.active || null
  if (state.peeker && !peeker) {
    const { x, y, z } = state.peeker.point
    if (!state.peeker.pose || state.peeker.pose === 'Water')
      play(pick(bank.steps.splash), { at: [x, -0.1, -z], gain: dB(-26), rate: 0.75 * vary(0.1), wet: 0.5, ref: 1, filter: { freq: 2500 } })
    else
      play(pick(bank.steps.tile), { at: [x, Math.max(0, y - 1), -z], gain: dB(-27), rate: 0.85 * vary(0.08), wet: 0.6, ref: 1, filter: { freq: 1800 } })
  }
  state.peeker = peeker

  // Plant machinery reacting to the player.
  for (const b of room.blocks) {
    if (b.type === 'grille') {
      // A drop grille lets go: a heavy clank, then it hits the water.
      const was = machine.get(b) || 0
      if (b.drop > 0 && !was) play(pick(bank.clank), { at: [b.x, b.y, b.s], gain: dB(-6), rate: vary(0.06), wet: 0.6, ref: 2 })
      if (b.drop > 0.6 && was <= 0.6) play(pick(bank.steps.splash), { at: [b.x, 0, b.s], gain: dB(-8), rate: 0.8, wet: 0.6, ref: 2 })
      machine.set(b, b.drop)
    } else if (b.type === 'bank') {
      // A locker bank tipping under your weight groans on its feet.
      const was = machine.get(b) || 0
      if (Math.abs(b.roll) > 0.18 && was <= 0.18) play(pick(bank.clank), { at: [b.x, b.y, b.s], gain: dB(-18), rate: 0.55 * vary(0.08), wet: 0.4, ref: 2, filter: { freq: 1500 } })
      machine.set(b, Math.abs(b.roll))
    }
  }
  if (state.pumps?.length) {
    // The pumps slow and stall while the shape passes under the current.
    const speed = (pumpClock(t + 0.05) - pumpClock(t)) / 0.05
    for (const v of state.pumps) {
      v.src.playbackRate.setTargetAtTime(0.75 + 0.25 * speed, now, 0.5)
      v.level.gain.setTargetAtTime(dB(spec.pump) * (0.35 + 0.65 * speed), now, 0.5)
    }
  }

  // Wave pool: the swell rolls toward the entrance every eight seconds. A
  // rush of water rides along the crest, and it breaks over your feet.
  if (state.swell) {
    const front = 64 * Math.ceil((8 * t + 3) / 64) - 8 * t
    const size = crest(t, front) / 0.78
    state.swell.pan?.positionZ.setValueAtTime(-front, now)
    state.swell.level.gain.setTargetAtTime(dB(-5) * size, now, 0.15)
    const here = crest(t, p.s)
    if (here > 0.3 && !state.washed && ground && p.y < 1.5) {
      state.washed = true
      play(pick(bank.splash), { at: [p.x, p.y, p.s + 0.5], gain: dB(-14), rate: 1.2 * vary(0.08), wet: 0.4, bus: body, ref: 1.6 })
    }
    if (here < 0.1) state.washed = false
  }

  // Diving boards flex on their own rhythm: a dry creak at each end of the swing.
  for (const b of room.blocks) {
    if (b.type !== 'board') continue
    const m = machine.get(b) || { last: b.roll, prev: b.roll }
    const turning = Math.sign(b.roll - m.last) !== Math.sign(m.last - m.prev)
    if (turning && hypot(b.x - p.x, b.s - p.s) < 12 && random() < 0.6)
      play(pick(bank.creak), { at: [b.x, b.y, b.s], gain: dB(b === ground ? -16 : -24) * vary(0.3), rate: 0.7 * vary(0.1), wet: 0.6, ref: 1.5 })
    machine.set(b, { last: b.roll, prev: m.last })
  }

  // The Dry Room door: it swings open onto the ocean. Wind and slow waves come
  // in, and after a while one long, low call, the only music in the game.
  if (spec.dry && p.door > 0) {
    if (!state.opened) {
      state.opened = true
      play(pick(bank.clank), { at: [0.6, 1, 8], gain: dB(-16), rate: 0.5, wet: 0.5, ref: 1.5, filter: { freq: 1200 } })
      play(pick(bank.creak), { at: [0.6, 1.8, 8], gain: dB(-14), rate: 0.55, wet: 0.5, ref: 1.5 })
      state.wind = loop('wind', { at: [0, 1.5, 12], gain: dB(-10), wet: 0.3, ref: 2 })
      state.waves = loop('waves', { at: [0, 0, 16], gain: dB(-12), wet: 0.2, ref: 3 })
    }
    if (p.door > 8 && !state.surfaced) {
      // Far out, something very large breaks the surface: a slow, heavy wash.
      state.surfaced = true
      play(pick(bank.splash), { at: [0, 0, 140], gain: dB(-4), rate: 0.38, wet: 0.1, ref: 30, filter: { freq: 700 } })
    }
    if (p.door > 9.5 && !state.called) {
      // As it turns toward you: one long, low call.
      state.called = true
      play(pick(bank.moan), { bus: below, at: [0, 0, 120], gain: dB(-8), rate: 0.22, wet: 0, ref: 40, filter: { freq: 260 } })
    }
    if (p.fade) master.gain.setTargetAtTime(0, now, 1.2)
  }

  // The slide: water rushing in the tube, louder as you pick up speed. Once
  // the tube drops below the surface the hall fades behind the glass and the
  // ocean, and what lives in it, close in.
  if (p.ride) {
    if (!state.ride) state.ride = loop('slide', { bus: body, gain: 0, wet: 0.15 })
    const submerged = min(1, max(0, -p.y / 12))
    state.ride?.level.gain.setTargetAtTime(dB(-14 + 6 * min(1, p.ride / 2.5)), now, 0.3)
    ride(world, dB(-30 * submerged), now, 0.5)
    if (state.deep) state.deep.level.gain.setTargetAtTime(dB(spec.deep) * (1 + 6 * submerged), now, 1)
    if (submerged > 0.5 && !state.passed) {
      state.passed = true
      play(pick(bank.moan), { bus: below, gain: dB(-8), rate: 0.28, wet: 0, filter: { freq: 220 } })
    }
  }
}
