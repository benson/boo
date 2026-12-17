import { player, tick, stare } from './game.js'
import { renderer, resize, draw } from './view.js'
import { pose, enter, exposure } from './rooms.js'
import { startAudio, pauseAudio, resetAudio, setVolume, sound } from './audio.js'

const $ = (s) => document.querySelector(s)
const canvas = renderer.domElement,
  keys = new Set()
const saveKey = 'boo.lido'
let deaths = Number(localStorage.getItem(saveKey)),
  p,
  room,
  loading = false,
  finished = false
let active = false,
  started = false,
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
  draw(p, room.n)
}
function menu() {
  $('main').hidden = active
  $('header span').textContent = finished
    ? 'Lido complete'
    : ['Turnstiles', 'Lap Pool', 'Kiddie Fountains', 'Slide Tower'][room.n - 1]
  $('header span:last-child').textContent = '0' + room.n + ' / 04'
  $('#play').textContent = finished
    ? 'Play again'
    : started
      ? 'Resume'
      : localStorage.getItem(saveKey) !== null
        ? 'Continue'
        : 'Enter Lido'
  $('#new').hidden = !started && localStorage.getItem(saveKey) === null
  $('#play').disabled = false
}
async function change(n) {
  loading = true
  acc = 0
  room = await enter(n, deaths)
  p = player(n === 1 ? -4 : -2)
  resetAudio(n)
  render()
  last = performance.now()
  loading = false
  menu()
}
function play(reset) {
  if (loading) return
  startAudio()
  if (reset) {
    localStorage.removeItem(saveKey)
    deaths = 0
  }
  if (reset || finished) change(1)
  else if (!started) resetAudio(1)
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
  if (!active || loading) return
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
      localStorage.setItem(saveKey, String(++deaths))
      return change(1)
    }
  } else {
    acc += dt
    while (acc >= step && !p.death) {
      tick(p, room.blocks, room.n, room.length, keys, step)
      acc -= step
    }
    if (p.grounded?.type === 'towel' && localStorage.getItem(saveKey) === null)
      localStorage.setItem(saveKey, String(deaths))
    if (p.ride && p.s >= room.length) {
      finished = true
      document.exitPointerLock()
      return
    }
    if (p.s >= room.length + 2) return change(room.n + 1)
    pose(room, p)
    if (!p.ride && !p.death) stare(p, exposure(room), dt)
  }
  sound(p, room)
  render()
}

change(1)
  .then(() => requestAnimationFrame(frame))
  .catch((err) => {
    $('#play').textContent = 'Load failed · Reload to retry'
    console.error(err)
  })
