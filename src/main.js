import { spawn, tick, stare, atExit } from './game.js'
import { renderer, resize, draw } from './view.js'
import { pose, enter } from './rooms.js'
import { levelSelect, levels, roomShortcut, startRoom } from './levels.js'
import { startAudio, pauseAudio, resetAudio, setVolume, sound } from './audio.js'

const $ = (s) => document.querySelector(s)
const canvas = renderer.domElement,
  keys = new Set()
const saveKey = 'boo.lido'
const plantKey = 'boo.plant'
const checkpoint = (n) => (n >= 5 ? 5 : 1)
const tallyKey = (n) => (n >= 5 ? plantKey : saveKey)
const resume = () => (localStorage.getItem(plantKey) !== null ? 5 : 1)
const saved = () => resume() === 5 || localStorage.getItem(saveKey) !== null
// Match Plant volumes to the existing four impulse lengths.
const acoustics = (n) => [0, 1, 2, 3, 4, 1, 2, 3, 4][n]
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
    button.innerHTML = `<kbd>${i + 1}</kbd> ${id} · ${name}`
    button.onclick = () => play(false, i + 1)
    $('#rooms').append(button)
  })
}
function menu() {
  $('main').hidden = active
  const level = levels[room.n - 1]
  $('header span').textContent = finished ? 'Deep End entrance' : level.name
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
async function change(n) {
  loading = true
  $('#play').disabled = true
  $('#rooms').inert = true
  acc = 0
  room = await enter(n, Number(localStorage.getItem(tallyKey(n))))
  p = spawn(n)
  resetAudio(acoustics(n))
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
    localStorage.removeItem(saveKey)
    localStorage.removeItem(plantKey)
  }
  if (target) change(target)
  else if (reset || finished) change(1)
  else if (!started) resetAudio(acoustics(room.n))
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
    if (p.death >= 2.55) {
      const key = tallyKey(room.n)
      localStorage.setItem(key, String(Number(localStorage.getItem(key)) + 1))
      return change(checkpoint(room.n))
    }
  } else {
    acc += dt
    while (acc >= step && !p.death) {
      tick(p, room.blocks, room.n, room.length, keys, step)
      acc -= step
    }
    const key = tallyKey(room.n)
    if (p.grounded?.type === 'towel' && localStorage.getItem(key) === null)
      localStorage.setItem(key, '0')
    if (atExit(p, room.n, room.length)) {
      if (room.n < levels.length) return change(room.n + 1)
      finished = true
      document.exitPointerLock()
      return
    }
  }
  const rate = render()
  if (!p.ride && !p.death) stare(p, rate, dt, room.n)
  sound(p, room)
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
