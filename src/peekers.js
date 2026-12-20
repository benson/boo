import { Vector3, MathUtils } from 'three'
import { Bather } from './bather.js'
import { corners, siteFor } from './corners.js'
import { levels } from './levels.js'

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
    waterEligible: random() < 0.12,
    last: 0,
    active: null,
    direction: new Vector3(),
    sites: corners[n].map((spec, index) => ({
      ...siteFor(spec, index),
      hand: spec.pose !== 'Water' && random() < 0.16,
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
  const turning =
    state.direction.lengthSq() > 0 && state.direction.distanceToSquared(forward) > 1e-10
  // A started withdrawal must finish in the water, even if the player
  // turns away, starts swimming or begins accumulating stare.
  if (state.active?.body && state.active.pose === 'Water') {
    const site = state.active
    ray.subVectors(site.point, camera.position)
    const angle = forward.angleTo(ray)
    if (
      blocked ||
      angle < MathUtils.degToRad(35) ||
      (turning && state.direction.angleTo(ray) > angle + 0.000001)
    )
      site.body.withdraw()
    site.amount = MathUtils.smoothstep(site.body.age, 0, site.body.rise)
    if (site.body.done) state.active = null
  } else if (blocked) {
    state.active = null
    for (const site of state.sites) site.age = 0
  } else if (state.active || history.remaining === 0) {
    for (const site of state.sites) {
      if (state.active ? site !== state.active : site.index === history.previous) continue
      if (!state.active && site.pose === 'Water' && (history.water || !state.waterEligible))
        continue
      const target = site.hand ? site.handPoint : site.point
      projected.copy(target).project(camera)
      ray.subVectors(target, camera.position)
      const distance = ray.length()
      const angle = MathUtils.radToDeg(forward.angleTo(ray))
      // Compare both headings against the current ray to exclude translation.
      const closing = MathUtils.radToDeg(state.direction.angleTo(ray)) - angle
      const x = Math.abs(projected.x)
      // Limit the sightline to the exposed corner. Across the back or
      // too far around the return the torso would clear the cover.
      const dz = camera.position.z - site.base.z,
        dx = camera.position.x - site.base.x
      const ahead = dz * Math.cos(site.yaw) + dx * Math.sin(site.yaw)
      const lateral = site.mirror * (dx * Math.cos(site.yaw) - dz * Math.sin(site.yaw))
      const front =
        site.pose === 'Water' ||
        (ahead > 1.5 &&
          lateral / ahead > -0.08 &&
          lateral / ahead < 0.49 &&
          camera.position.y - site.base.y < 2.43 &&
          camera.position.y > site.base.y - 0.4)
      const visible =
        front &&
        distance >= 2.5 &&
        distance <= 12 &&
        x > 0.4 &&
        x < 0.96 &&
        Math.abs(projected.y) < 0.9 &&
        angle <= 70
      if (!state.active) {
        site.age = visible && angle >= 35 && !turning ? site.age + Math.min(dt, 0.1) : 0
        if (site.age < site.delay) continue
        const visibleDepth = clear(site)
        if (visibleDepth === null) continue // GPU depth test still in flight
        if (!visibleDepth) {
          site.age = 0
          continue
        }
        const water = site.pose === 'Water'
        const rise = water ? 0.62 + 0.25 * random() : 0
        const duration = water ? rise + 0.24 + 0.4 : 0.3 + random() * 0.6
        site.slow = duration > 0.54 && random() < 0.47
        site.start = time
        site.end = time + duration
        for (const candidate of state.sites) candidate.age = 0
        state.active = site
        history.previous = site.index
        if (water) {
          history.water = true
          site.body = new Bather(
            site.x,
            site.s,
            Math.atan2(-ray.x, -ray.z),
            site.point.y - 0.17,
            rise,
          )
        }
        history.remaining = duration + (debug ? 10 : 45 + random() * 75)
        if (debug) report(state.n, site.index, time, angle, duration)
      }
      if (turning && closing > 1e-4) site.end = Math.min(site.end, time + 0.073)
      if (!visible || angle < 35 || time >= site.end) {
        site.hand = site.pose !== 'Water' && random() < 0.16
        state.active = null
      } else {
        const exit = site.end - time
        site.amount = Math.min(
          MathUtils.smoothstep(time - site.start, 0, 0.143),
          MathUtils.smoothstep(exit, 0, site.slow ? 0.21 : 0.085),
        )
        site.grip = Math.min(
          MathUtils.smoothstep(time - site.start, 0, 0.098),
          MathUtils.smoothstep(exit, 0, 0.075),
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
  if (!site) return
  const { amount, yaw, base, mirror, lift } = site
  if (site.pose === 'Water') {
    const model = room.figures.Bather
    model.visible = true
    const body = site.body
    if (p.sea) p.sea.bather = body
    model.position.set(body.x, body.y, -body.s)
    model.scale.setScalar(1.32)
    model.rotation.y = body.yaw
    const bytes = model.userData.sheet.image.data
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.min(255, (body.film[i] * 255) / 0.006)
    model.userData.sheet.needsUpdate = true
    model.updateMatrixWorld()
    return
  }
  for (const model of [room.figures.Gaunt, room.figures.Crook]) {
    model.visible = true
    model.position.copy(base)
    model.scale.x = mirror
    model.rotation.y = yaw
    model.userData.motion.value.set(
      site.hand ? 0 : amount,
      site.grip,
      lift,
      site.pose === 'Bent' ? 1 : 0,
    )
    model.updateMatrixWorld()
  }
}
