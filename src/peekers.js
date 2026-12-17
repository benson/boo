import { Vector3, MathUtils } from 'three'

// Waterline gaps beside piers, a divider, shower arches and the low shaft ledges.
// Each pair is [x, route distance]. One shared head can visit each spot once.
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
]

export function encounters(n, random = Math.random) {
  return {
    last: 0,
    next: 0,
    active: null,
    sites: spots[n].map(([x, s]) => ({
      point: new Vector3(x, 0.17, -s),
      delay: 0.09 + random() * 0.48,
      duration: 1 + random() * 1.25,
      age: 0,
      amount: 0,
    })),
  }
}

const projected = new Vector3(),
  forward = new Vector3(),
  ray = new Vector3()
export function peek(state, camera, time) {
  const dt = MathUtils.clamp(time - state.last, 0, 0.1)
  state.last = time
  if (time < state.next) return null
  camera.getWorldDirection(forward)
  for (const site of state.sites) {
    if (site.done || (state.active && site !== state.active)) continue
    projected.copy(site.point).project(camera)
    ray.subVectors(site.point, camera.position)
    const distance = ray.length()
    ray.normalize()
    const cosine = forward.dot(ray)
    const turning = state.direction && cosine > state.direction.dot(ray) + 0.00005
    const x = Math.abs(projected.x)
    const peripheral =
      distance > 2.5 &&
      distance < 9 &&
      cosine > 0 &&
      cosine < 0.9063 &&
      x > 0.4 &&
      x < 0.96 &&
      Math.abs(projected.y) < 0.9
    if (!state.active) {
      site.age = peripheral && !turning ? site.age + dt : 0
      if (site.age < site.delay) continue
      state.active = site
    } else site.age += dt
    if (turning || !peripheral || site.age > site.duration + site.delay) site.hiding = true
    site.amount = MathUtils.clamp(site.amount + dt * (site.hiding ? -10 : 3.6), 0, 1)
    // A snap turn must never catch even a single central frame.
    if (!peripheral || !site.amount) {
      site.done = true
      state.active = null
      state.next = time + 3
    }
    break
  }
  state.direction ??= new Vector3()
  state.direction.copy(forward)
  return state.active
}

export function showPeeker(room, camera, p) {
  const head = room.head
  const site = peek(room.encounters, camera, p.time)
  head.visible = !!site && !p.death && !p.ride
  if (!head.visible) return
  head.position.copy(site.point)
  head.position.y = -0.445 + 0.278 * MathUtils.smoothstep(site.amount, 0, 1)
  head.rotation.y = Math.atan2(
    camera.position.x - head.position.x,
    camera.position.z - head.position.z,
  )
}
