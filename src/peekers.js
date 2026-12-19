import { Vector3, MathUtils } from 'three'
import { specials } from './afterhours.js'
import { levels } from './levels.js'

// Waterline gaps beside trays, a divider, shower arches and the low shaft ledges.
// Each pair is [x, route distance]. One-off sightings share the cooldown.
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
    [4.65, 5.1],
    [-4.2, 8.5],
  ],
  [
    [-3.15, 6.4],
    [2.36, 21.6],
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
    [-6.1, 8.3],
  ],
  [
    [3.35, 9.1],
    [-3.35, 25.35],
  ],
  [
    [-2.9, 10.6],
    [2.45, 26.4],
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
  const sites = spots[n].map(([x, s]) => ['Water', x, s, 0.08, 0])
  if (specials[n]) sites.push(specials[n])
  return {
    n,
    random,
    history,
    last: 0,
    active: null,
    direction: new Vector3(),
    sites: sites.map(([pose, x, s, y, yaw = 0], index) => ({
      pose,
      yaw,
      index,
      point: new Vector3(x, y, -s),
      delay: 0.09 + random() * 0.36,
      age: 0,
    })),
  }
}

const projected = new Vector3(),
  ray = new Vector3(),
  forward = new Vector3()
export function peek(state, camera, time, blocked = false, clear = () => true) {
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
      if (!state.active && site.pose !== 'Water' && history.special) continue
      projected.copy(site.point).project(camera)
      ray.subVectors(site.point, camera.position)
      const distance = ray.length()
      const angle = MathUtils.radToDeg(forward.angleTo(ray))
      // Compare both headings against the current ray to exclude translation.
      const closing = MathUtils.radToDeg(state.direction.angleTo(ray)) - angle
      const turning = dt > 0 && state.direction.lengthSq() > 0 && closing > 40 * dt + 1e-6
      const x = Math.abs(projected.x)
      // A reverse angle would expose the back of a partial figure.
      const front =
        site.pose === 'Water' ||
        (camera.position.z - site.point.z > 1.25 &&
          Math.abs(camera.position.x - site.point.x) < 3.3)
      const visible =
        front &&
        distance > 2.5 &&
        distance < 9 &&
        x > 0.4 &&
        x < 0.96 &&
        Math.abs(projected.y) < 0.9 &&
        angle <= 70
      if (!state.active) {
        site.age = visible && angle >= 35 && !turning ? site.age + Math.min(dt, 0.1) : 0
        if (site.age < site.delay) continue
        if (!clear(site)) {
          site.age = 0
          continue
        }
        const duration = 0.3 + random() * 0.5
        site.start = time
        site.end = time + duration
        site.age = 0
        state.active = site
        history.previous = site.index
        if (site.pose !== 'Water') history.special = true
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

export function showPeeker(room, camera, p, clear) {
  for (const figure of Object.values(room.figures)) figure.visible = false
  for (const { pose, point } of room.encounters.sites)
    if (pose === 'Water') point.y = 0.17 + (p.sea?.sample(point.x, -point.z) ?? 0)
  const site = peek(
    room.encounters,
    camera,
    p.time,
    p.stare > 0 || p.death || p.ride || p.swimming,
    clear,
  )
  if (!site?.amount) return
  const { pose, point, amount, yaw } = site
  const model = room.figures[pose] ?? room.figures.Bather
  model.visible = true
  if (model === room.figures.Bather) model.scale.setScalar(pose === 'Water' ? 1.32 : 1)
  model.position.copy(point)
  model.rotation.set(0, yaw, 0)
  const out = 1 - amount
  let opacity = 0.5
  if (pose === 'Water') {
    model.position.y -= 0.298 + 0.36 * out
    model.rotation.set(
      0.18,
      Math.atan2(camera.position.x - point.x, camera.position.z - point.z) +
        0.41 * Math.sign(point.x),
      0,
      'YXZ',
    )
    model.rotation.z = Math.sign(point.x) * (0.18 + 0.11 * amount)
    opacity = 0.94
  } else if (pose === 'Grip') {
    model.position.y -= out * 0.105
    model.position.z -= out * 0.08
    opacity = 0.82
  } else if (pose === 'Shins') {
    opacity = 0.71
    model.position.z -= out * 0.15
  } else {
    // The head pivots at the collar. At the jamb only a slice can clear the edge.
    const jamb = pose === 'Jamb'
    model.position.x += out * 0.14 + (jamb ? 0.086 : 0)
    model.rotation.z = (jamb ? 0.35 : -0.23) * amount
    opacity = jamb ? 0.88 : 0.94
  }
  model.updateMatrixWorld()
  model.traverse((o) => {
    if (!o.isMesh || !o.material.colorWrite) return
    o.material.opacity = opacity * amount
  })
}
