import { Vector3, MathUtils } from 'three'
import { crest } from './game.js'
import { levels } from './levels.js'

// Waterline gaps beside piers, a divider, shower arches and the low shaft ledges.
// Each pair is [x, route distance]. One shared cap alternates between spots.
const spots = [
  [],
  [
    [-3.2, 6.2],
    [3.1, 21],
  ],
  [
    [3.15, 9],
    [-3.25, 49],
  ],
  [
    [-3.3, 15.2],
    [3, 36.8],
  ],
  [
    [4.25, 5.75],
    [-3.6, 10.5],
  ],
  [
    [-3.15, 6.4],
    [2.96, 23],
  ],
  [
    [3.32, 13.2],
    [-3.12, 23],
  ],
  [
    [-3.1, 11],
    [3.15, 20.6],
  ],
  [
    [-8.3, 16],
    [-6.8, 5.4],
  ],
  [
    [3.35, 9.1],
    [-3.6, 24.2],
  ],
  [
    [-3.6, 10.6],
    [3.45, 29.9],
  ],
  [
    [2.77, 10.8],
    [-2.92, 34.5],
  ],
  [
    [-4.8, 35.7],
    [3.7, 42.6],
  ],
  [],
]

const debug = new URLSearchParams(globalThis.location?.search).get('peekers') === 'debug'
let log
function report(n, index, time, angle, duration) {
  const message = `[peekers] ${levels[n - 1].id} · spot ${index + 1} · ${time.toFixed(1)}s · ${angle.toFixed(0)}° · ${duration.toFixed(2)}s max`
  console.info(message)
  if (!log) {
    log = document.createElement('pre')
    log.id = 'peeker-log'
    log.style.cssText =
      'position:fixed;bottom:12px;left:12px;margin:0;padding:6px;background:#082f37bb;color:white;font:12px/1.5 monospace;pointer-events:none'
    document.body.append(log)
  }
  const line = document.createElement('div')
  line.textContent = message
  log.prepend(line)
  if (log.childElementCount > 5) log.lastChild.remove()
}

// History belongs to the hall, so a retry can't bypass its shared cooldown.
export function encounters(n, random = Math.random, history = { remaining: 0, previous: -1 }) {
  return {
    n,
    random,
    history,
    last: 0,
    active: null,
    direction: new Vector3(),
    sites: spots[n].map(([x, s], index) => ({
      index,
      point: new Vector3(x, 0.08, -s),
      delay: 0.09 + random() * 0.36,
      age: 0,
    })),
  }
}

const projected = new Vector3(),
  ray = new Vector3(),
  forward = new Vector3()
export function peek(state, camera, time, blocked = false) {
  const dt = Math.max(0, time - state.last)
  state.last = time
  const { history, random } = state
  history.remaining = Math.max(0, history.remaining - dt)
  camera.getWorldDirection(forward)
  if (blocked) {
    state.active = null
    for (const site of state.sites) site.age = 0
  } else if (state.active || history.remaining === 0) {
    for (const site of state.sites) {
      if (state.active ? site !== state.active : site.index === history.previous) continue
      projected.copy(site.point).project(camera)
      ray.subVectors(site.point, camera.position)
      const distance = ray.length()
      const angle = MathUtils.radToDeg(forward.angleTo(ray))
      // Compare both headings against the current ray to exclude translation.
      const closing = MathUtils.radToDeg(state.direction.angleTo(ray)) - angle
      const turning = dt > 0 && state.direction.lengthSq() > 0 && closing > 40 * dt + 1e-6
      const x = Math.abs(projected.x)
      const visible =
        distance > 2.5 &&
        distance < 9 &&
        x > 0.4 &&
        x < 0.96 &&
        Math.abs(projected.y) < 0.9 &&
        angle <= 70
      if (!state.active) {
        site.age = visible && angle >= 35 && !turning ? site.age + Math.min(dt, 0.1) : 0
        if (site.age < site.delay) continue
        const duration = 0.3 + random() * 0.5
        site.start = time
        site.end = time + duration
        site.age = 0
        state.active = site
        history.previous = site.index
        history.remaining = duration + (debug ? 10 : 45 + random() * 75)
        if (debug) report(state.n, site.index, time, angle, duration)
      }
      // Include both fades in the exposure budget. A snap turn cuts it
      // immediately, even if it crosses the whole margin in one frame.
      if (turning) site.end = Math.min(site.end, time + 0.075)
      if (!visible || angle <= 30 || time >= site.end) {
        state.active = null
      } else {
        site.amount = Math.min(
          MathUtils.smoothstep(time - site.start, 0, 0.11),
          MathUtils.smoothstep(site.end - time, 0, 0.09),
          MathUtils.smoothstep(angle, 30, 35),
        )
      }
      break
    }
  }
  if (dt > 0 || !state.direction.lengthSq()) state.direction.copy(forward)
  return state.active
}

export function showPeeker(room, camera, p) {
  const head = room.head
  if (room.n === 10) {
    for (const site of room.encounters.sites) site.point.y = 0.08 + crest(p.time, -site.point.z)
  }
  const site = peek(room.encounters, camera, p.time, p.stare > 0 || p.death || p.ride)
  head.visible = !!site && site.amount > 0
  if (!head.visible) return
  head.position.copy(site.point)
  head.position.y -= 0.35
  head.material.opacity = 0.24 * site.amount
}
