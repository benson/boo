import { spawn, tick, stare, atExit, retryPoint } from './game.js'
import { renderer, resize, draw } from './view.js'
import { pose, enter } from './rooms.js'
import { levelSelect, levels, menuKeys, roomShortcut, startRoom } from './levels.js'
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
let p,
  room,
  loading = false,
  finished = false
let active = false,
  started = false,
  focusRooms = false,
  last = 0,
  acc = 0

function size() {
  resize($('#half').checked, $('#mirror').checked)
  if (room && !active) render()
}
size()
window.addEventListener('resize', size)
$('#half').onchange = $('#mirror').onchange = size
$('#volume').oninput = (e) => setVolume(Number(e.target.value))
function render() {
  pose(room, p)
  return draw(p, room.n)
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
  $('main').hidden = active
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
        ? 'Continue'
        : 'Enter Lido'
  $('#new').hidden = !started && !saved()
  $('#play').disabled = loading
}
let retry
async function change(n, restart = false) {
  if (!restart) retry = undefined
  loading = true
  $('#play').disabled = true
  $('#rooms').inert = true
  acc = 0
  room = await enter(n, Number(localStorage.getItem(tallyKey(n))))
  p = Object.assign(spawn(n), retry)
  if (n === 13) room.audio = { ...room, blocks: [] }
  resetAudio(n)
  render()
  last = performance.now()
  loading = false
  $('#rooms').inert = false
  menu()
}
function play(reset, target) {
  if (loading) return
  startAudio()
  if (reset) {
    for (const key of saves) localStorage.removeItem(key)
  }
  if (target) change(target)
  else if (reset || finished) change(1)
  else if (!started) resetAudio(room.n)
  finished = false
  started = true
  canvas.requestPointerLock()
}
$('#play').onclick = () => play(false)
$('#new').onclick = () => play(true)
document.addEventListener('pointerlockchange', () => {
  active = document.pointerLockElement === canvas
  if (!active) {
    keys.clear()
    pauseAudio()
  }
  last = performance.now()
  menu()
})
window.addEventListener('blur', () => {
  if (active) document.exitPointerLock()
})
document.addEventListener('keydown', (e) => {
  if (loading) return
  if (levelSelect && !e.repeat && !e.altKey && !e.ctrlKey && !e.metaKey) {
    if (active && e.code === 'KeyL') {
      focusRooms = true
      return document.exitPointerLock()
    }
    const target = roomShortcut(e.code, active, room.n)
    if (target) return active ? change(target) : play(false, target)
  }
  if (!active) return
  keys.add(e.code)
  if (e.code === 'Space' && !e.repeat) p.buffer = 0.1
  if (e.code === 'Escape') document.exitPointerLock()
})
document.addEventListener('keyup', (e) => keys.delete(e.code))
document.addEventListener('mousemove', (e) => {
  if (!active || p.death || p.ride) return
  const sensitivity = 0.002 * Number($('#look').value)
  p.yaw -= e.movementX * sensitivity
  p.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, p.pitch - e.movementY * sensitivity))
})
const step = 1 / 120
function frame(now) {
  requestAnimationFrame(frame)
  if (!active || loading || finished) return
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000))
  last = now
  if (p.death) {
    p.death += dt
    if (p.death >= 1.9) {
      const key = tallyKey(room.n)
      localStorage.setItem(key, String(Number(localStorage.getItem(key)) + 1))
      // Towels are persistent saves. A fall retries this room in the same session.
      return change(room.n, true)
    }
  } else {
    acc += dt
    while (acc >= step && !p.death) {
      tick(p, room.blocks, room.n, room.length, keys, step)
      retry ??= retryPoint(room.n, p.grounded)
      acc -= step
    }
    const key = tallyKey(room.n)
    if (p.grounded?.type === 'towel' && localStorage.getItem(key) === null)
      localStorage.setItem(key, '0')
    if (atExit(p, room.n, room.length)) {
      if (room.n < levels.length) return change(room.n + 1)
      render()
      finished = true
      document.exitPointerLock()
      return
    }
  }
  const rate = render()
  if (!p.ride && !p.death) stare(p, rate, dt, room.n)
  sound(p, room.audio ?? room)
}

change(
  levelSelect && new URLSearchParams(location.search).has('room')
    ? startRoom(location.search)
    : resume(),
)
  .then(() => requestAnimationFrame(frame))
  .catch((err) => {
    $('#play').textContent = 'Load failed · Reload to retry'
    console.error(err)
  })
