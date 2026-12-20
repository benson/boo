import { startup, progress, nextFrame, drained } from './startup.js'
import { experiment } from './ablate.js'
import { pollCopies } from './readback.js'
import { begin, enabled, simulationTime, copyTime } from './perf.js'
import { soles, walk } from './soles.js'
import { installServices } from './services.js'
import { basinFor, solve } from './buoyancy.js'
import { FrameBudget, Cadence, tiers } from './quality.js'
import { crest, spawn, tick, stare, atExit, retryPoint } from './game.js'
import { renderer, resize, draw, prepareView } from './view.js'
import { pose, enter, stream } from './rooms.js'
import { levelSelect, levels, menuKeys, roomShortcut, startRoom } from './levels.js'
import { bank } from './sounds.js'
import { startAudio, pauseAudio, resetAudio, setVolume, sound } from './audio.js'

const $ = (s) => document.querySelector(s)
const canvas = renderer.domElement,
  keys = new Set()
const saves = ['boo.lido', 'boo.plant', 'boo.deep']
const zone = (n) => Math.min(2, Math.floor((n - 1) / 4))
const tallyKey = (n) => saves[zone(n)]
const lastSave = () => saves.findLastIndex((k) => localStorage.getItem(k) !== null)
const resume = () => 1 + 4 * Math.max(0, lastSave())
const saved = () => lastSave() >= 0
const wash = $('#wash')
const title = { ...spawn(1), title: true }
let epilogue, pending
let p,
  room,
  loading = false,
  finished = false
let active = false,
  started = false,
  focusRooms = false,
  last = 0,
  acc = 0

const budget = new FrameBudget()
const cadence = new Cadence()
const previous = { x: 0, y: 0, s: 0 }
let interpolate = false
const quality = $('#quality')
// High uses MSAA and has no opaque blit to compare.
const requested = experiment?.feature
  ? 'balanced'
  : (new URLSearchParams(location.search).get('quality') ?? (experiment ? 'balanced' : null))
const preference = Object.hasOwn(tiers, requested) ? requested : localStorage.getItem('boo.quality')
if (Object.hasOwn(tiers, preference)) quality.value = preference
function size() {
  const tier = tiers[quality.value] ?? tiers[budget.tier]
  startup.trace?.events.push('resize ' + tier.scale)
  quality.options[0].textContent = 'Auto · ' + budget.tier
  $('#mirror').disabled = !tier.reflection
  resize($('#half').checked, $('#mirror').checked, tier)
  if (room && !active && !loading) started ? render(finished ? epilogue : p) : opening()
}
size()
window.addEventListener('resize', size)
quality.onchange = () => {
  localStorage.setItem('boo.quality', quality.value)
  budget.reset()
  size()
}
$('#half').onchange = $('#mirror').onchange = size
$('#volume').oninput = (e) => setVolume(Number(e.target.value))
function render(state = p, from = null, fraction = 1) {
  pollFeedback()
  begin(renderer, room.n, tiers[quality.value] ?? tiers[budget.tier], state.sea)
  pose(room, state, from, fraction)
  feedbackDue = true
  return draw(state, room.n, room)
}

function opening() {
  if (room.n !== 1) return render()
  const t = title.time
  const water = basinFor(title, 1, room.length, [])
  water.access = room.access
  installServices(water, room.services)
  water.stream = true
  while (t >= water.time + 1 / 60) solve(title, [], 1, room.length, () => 0)
  title.x = -2.1 + 0.58 * Math.sin(0.091 * t)
  title.y = 1.7 + 0.13 * Math.sin(0.14 * t)
  title.s = 5.6 + 1.2 * Math.sin(0.087 * t)
  title.pitch = -0.49 - 0.04 * Math.sin(0.11 * t)
  title.yaw = -0.53 + 0.11 * Math.sin(0.07 * t)
  render(title)
}
if (levelSelect) {
  $('#rooms').hidden = false
  levels.forEach(({ id, name }, i) => {
    const button = document.createElement('button')
    button.innerHTML = `<kbd>${menuKeys[i]}</kbd> ${id} · ${name}`
    button.onclick = () => play(false, i + 1)
    $('#rooms').append(button)
  })
}
function menu() {
  $('main').hidden = active || !!experiment
  $('main').classList.toggle('paused', started && !finished)
  $('main').classList.toggle('ending', finished)
  const level = levels[room.n - 1]
  $('#credits').hidden = !finished
  $('header span').textContent = finished ? 'The End' : level.name
  $('header span:last-child').textContent = [room.n, levels.length]
    .map((n) => String(n).padStart(2, '0'))
    .join(' / ')
  if (levelSelect) {
    $('#room-id').hidden = !active
    $('#room-id').textContent = level.id
    $('#rooms [aria-current]')?.removeAttribute('aria-current')
    const current = $('#rooms').querySelectorAll('button')[room.n - 1]
    current.setAttribute('aria-current', 'true')
    if (focusRooms && !active) {
      current.focus()
      focusRooms = false
    }
  }
  $('#play').textContent = finished
    ? 'Play again'
    : started
      ? 'Resume'
      : saved()
        ? 'Click to continue'
        : 'Click to start'
  $('#new').hidden = !started && !saved()
  $('#play').disabled = loading
}
let retry
async function fade(from, to, ms) {
  wash.style.opacity = to
  await wash.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-in-out' })
    .finished
}

function fail(err) {
  wash.style.opacity = 0
  wash.classList.remove('wait')
  if (active) document.exitPointerLock()
  $('#play').disabled = true
  $('#play').textContent = 'Load failed · Reload to retry'
  console.error(err)
}

async function change(n, restart = false, transition = false) {
  if (!restart) retry = undefined
  loading = true
  startup.begin(n)
  interpolate = false
  cadence.reset()
  progress(0, 'Loading room')
  $('#play').disabled = true
  $('#rooms').inert = true
  acc = 0
  if (transition) {
    // Finish the plunge in the same colour the camera faded into.
    if (restart) wash.style.opacity = 1
    else await fade(0, 1, room.n === 4 && p.ride ? 460 : n === room.n ? 200 : 310)
    $('main').hidden = active
  } else wash.style.opacity = 1
  wash.classList.add('wait')
  await nextFrame()
  const carry = !restart && transition && room?.n + 1 === n && !p?.death ? p?.feet : null
  room = await enter(n, Number(localStorage.getItem(tallyKey(n))), (fraction) =>
    progress(0.18 * fraction, 'Loading room'),
  )
  p = Object.assign(spawn(n), retry)
  p.feet = soles()
  if (carry) Object.assign(p.feet, { left: carry.left, right: carry.right })
  const basin = basinFor(p, n, room.length, room.blocks)
  basin.stream = true
  basin.access = room.access
  installServices(basin, room.services)
  if (n === 13) room.audio = { ...room, blocks: [] }
  progress(0.18, 'Preparing room')
  pose(room, p)
  await prepareView(room, basin)
  resetAudio(n)
  listener?.listen(p)
  if (started) render()
  else opening()
  startup.firstFrame ??= performance.now()
  await drained(renderer.getContext())
  progress(1, 'Ready')
  startup.reveal(performance.now())
  budget.reset()
  wash.classList.remove('wait')
  if (!transition) wash.style.opacity = 0
  document.body.classList.add('ready')
  stream(n)
  if (transition) {
    menu()
    await fade(1, 0, restart ? 320 : 460)
  }
  last = performance.now()
  loading = false
  $('#rooms').inert = false
  menu()
}
function travel(n, restart = false) {
  return change(n, restart, true).catch(fail)
}

// The mixer accepts a context. Route its output through an ear filter
// while swimming. The sample bank, mixer and death sequence stay intact.
class ListenerContext extends AudioContext {
  get destination() {
    return this.ears ?? super.destination
  }
  constructor() {
    super({ latencyHint: 'interactive' })
    this.ears = this.createBiquadFilter()
    this.ears.frequency.value = 20000
    this.ears.Q.value = 0.5
    this.ears.connect(super.destination)
    this.personal = this.createGain()
    this.personal.connect(this.ears)
    this.pulse = this.createBiquadFilter()
    this.pulse.frequency.value = 120
    this.pulse.connect(this.personal)
    this.buffers = {}
    for (const name of ['underwater', bank.splash[0], bank.knock[0]]) {
      fetch(import.meta.env.BASE_URL + 'audio/' + name + '.m4a')
        .then((r) => r.arrayBuffer())
        .then((bytes) => this.decodeAudioData(bytes))
        .then((buffer) => {
          this.buffers[name] = buffer
          if (name === 'underwater') this.wash = this.cue(name, 0, 1, 0, true)
        })
        .catch(() => {}) // Continue with the dry mix if decoding is unavailable.
    }
  }
  cue(name, gain, rate, delay = 0, loop = false) {
    if (!this.buffers[name]) return
    const voice = this.createBufferSource(),
      level = this.createGain()
    voice.buffer = this.buffers[name]
    voice.loop = loop
    voice.playbackRate.value = rate
    level.gain.value = gain
    voice.connect(level).connect(name === bank.knock[0] ? this.pulse : this.personal)
    voice.start(this.currentTime + delay)
    return level.gain
  }
  listen(p) {
    const now = this.currentTime
    this.personal.gain.value = Number($('#volume').value)
    if (this.owner !== p) {
      this.owner = p
      this.entry = undefined
      this.next = 0
    }
    if (p.swimming && p.entryTime !== this.entry) {
      this.entry = p.entryTime
      this.cue(bank.splash[0], Math.min(0.8, p.entrySpeed * 0.11), 0.91)
    }
    const depth = p.swimming || p.escape ? p.sea.sample(p.x, p.s) - p.y - 1.65 : -1
    const wet = Math.min(1, Math.max(0, (depth + 0.04) / 0.09))
    this.ears.frequency.setTargetAtTime(20000 * Math.pow(0.029, wet), now, 0.043)
    this.wash?.setTargetAtTime(wet * 0.36, now, 0.08)
    if (wet > 0.6 && now >= this.next && !p.death) {
      const panic = Math.max(1 - p.air, p.stare / 6)
      const level = 0.23 + 0.58 * panic
      this.cue(bank.knock[0], level, 0.51)
      this.cue(bank.knock[0], 0.6 * level, 0.42, 0.15)
      this.next = now + 0.91 - 0.5 * panic
    }
  }
}
let listener
function play(reset, target) {
  if (loading || pending || experiment) return
  pending = { reset, target }
  listener ??= new ListenerContext()
  startAudio(listener)
  // A denied request leaves the title and saves intact.
  canvas.requestPointerLock()?.catch(lockDenied)
}
$('#play').onclick = () => play(false)
canvas.onclick = () => {
  if (!started) play(false)
}
$('#new').onclick = () => play(true)

function capture(locked) {
  active = locked
  cadence.reset()
  const request = pending
  let transition
  pending = undefined
  if (!active) {
    keys.clear()
    pauseAudio()
  } else if (request) {
    const fresh = !started || finished
    const { reset, target } = request
    if (reset) for (const key of saves) localStorage.removeItem(key)
    const next = target || (reset || finished ? 1 : room.n)
    finished = false
    started = true
    if (fresh || reset || target) transition = travel(next)
  }
  last = performance.now()
  if (!transition) menu()
  return transition
}
document.addEventListener('pointerlockchange', () =>
  capture(document.pointerLockElement === canvas),
)
function lockDenied() {
  if (!pending) return
  pending = undefined
  pauseAudio()
  $('#play').textContent = 'Click to retry mouse capture'
}
document.addEventListener('pointerlockerror', lockDenied)
window.addEventListener('blur', () => {
  if (active) document.exitPointerLock()
})
document.addEventListener('keydown', (e) => {
  if (loading || pending) return
  if (levelSelect && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
    const target = roomShortcut(e.code, active, room.n)
    if (target === 'list') {
      focusRooms = true
      return document.exitPointerLock()
    }
    if (target) return active ? travel(target) : play(false, target)
  }
  if (!active) return
  if (
    e.code === 'Space' ||
    (p.swimming && e.ctrlKey && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code))
  )
    e.preventDefault()
  keys.add(e.code)
  if (e.code === 'Space' && !e.repeat) p.buffer = 0.1
  if (e.code === 'Escape') document.exitPointerLock()
})
document.addEventListener('keyup', (e) => keys.delete(e.code))
document.addEventListener('mousemove', (e) => {
  if (!active || loading || p.death || p.ride) return
  const sensitivity = 0.002 * Number($('#look').value)
  p.yaw -= e.movementX * sensitivity
  p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, p.pitch - e.movementY * sensitivity))
})
const step = 1 / 120
let previousFrame
let nextIdleFrame = 0
// Browsers can suspend rAF immediately on hiding the tab.
if (experiment?.feature)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) experiment.tick(performance.now(), true)
  })
function frame(now) {
  requestAnimationFrame(frame)
  if (!document.hidden) startup.tick(now)
  else startup.previous = undefined
  const frameTime = now - previousFrame
  previousFrame = now
  if (loading || (finished && active)) return
  if (experiment && !started && room.n === 1) {
    if (!startup.eligible(now)) return opening()
    if (experiment.tick(now, document.hidden, renderer) === false) return
    if (document.hidden || experiment.done) return
    // Equal workload in every block, including the original 3.5 substeps.
    // Use the entrance without pointer lock, audio, or a stare attack.
    pollFeedback()
    p.pitch = -0.38
    p.time += 7 / 240
    while (p.time >= p.sea.time + 1 / 60) solve(p, room.blocks, 1, room.length, () => 0)
    render()
    return
  }
  if (
    !document.hidden &&
    (!started || active) &&
    quality.value === 'auto' &&
    startup.eligible(now) &&
    frameTime > 0 &&
    budget.sample(frameTime)
  )
    size()
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  if (finished || !started) {
    // Preserve fractional refresh intervals on 120/144 Hz displays.
    // Skip missed deadlines after a stall without speeding up animation.
    if (now + 0.25 >= nextIdleFrame) {
      nextIdleFrame = (now - nextIdleFrame >= 1000 / 60 ? now : nextIdleFrame) + 1000 / 60
      last = now
      if (finished) {
        epilogue.time += dt
        epilogue.door += dt
        while (epilogue.sea.time + 1 / 60 <= epilogue.time + 1e-6)
          solve(epilogue, room.blocks, 13, room.length, () => 0)
        render(epilogue)
      } else {
        title.time += dt
        opening()
      }
    }
    return
  }
  if (!active) return
  const lastPresented = last
  last = now
  return advance(cadence.consume((now - lastPresented) / 1000))
}
let feedbackDue = false
function pollFeedback() {
  if (!feedbackDue) return
  feedbackDue = false
  const t = enabled ? performance.now() : 0
  pollCopies()
  if (enabled) copyTime(t)
}
function simulate(input) {
  pollFeedback()
  const after = enabled ? performance.now() : 0
  tick(p, room.blocks, room.n, room.length, input, step)
  walk(p.feet, p, room.deck.add, step)
  if (enabled) simulationTime(after)
  retry ??= retryPoint(room.n, p.grounded)
  const key = tallyKey(room.n)
  if (p.grounded?.type === 'towel' && localStorage.getItem(key) === null)
    localStorage.setItem(key, '0')
}
function advance(dt) {
  if (p.death) {
    p.death += dt
    while (p.time + p.death >= p.sea.time + 1 / 60)
      solve(p, room.blocks, room.n, room.length, room.n === 10 ? crest : () => 0)
    if (p.death >= (p.grab?.end ?? 10)) {
      const key = tallyKey(room.n)
      localStorage.setItem(key, String(Number(localStorage.getItem(key)) + 1))
      // Towels are persistent saves. A fall retries this room in the same session.
      return travel(room.n, true)
    }
  } else {
    acc += dt
    while (acc + 1e-10 >= step && !p.death) {
      previous.x = p.x
      previous.y = p.y
      previous.s = p.s
      interpolate = true
      simulate(keys)
      acc = Math.max(0, acc - step)
    }
    if (atExit(p, room.n, room.length)) {
      if (room.n < levels.length) return travel(room.n + 1)
      render()
      epilogue = {
        ...p,
        fade: 0,
        door: Math.max(12, p.door),
        x: 0,
        s: 8.1,
        y: 0.5,
        yaw: 0.32,
        pitch: -0.1,
      }
      finished = true
      if (document.pointerLockElement) document.exitPointerLock()
      else capture(false)
      return
    }
  }
  // Blend only the camera translation. Inputs, collision and the
  // player's position in the water stay on exact simulation ticks.
  const rate = render(p, interpolate && !p.death && !p.ride ? previous : null, acc / step)
  if (!p.ride && !p.death) stare(p, rate, dt, room.n)
  listener?.listen(p)
  sound(p, room.audio ?? room)
}

change(
  experiment
    ? 1
    : levelSelect && new URLSearchParams(location.search).has('room')
      ? startRoom(location.search)
      : resume(),
)
  .then(() => requestAnimationFrame(frame))
  .catch(fail)
