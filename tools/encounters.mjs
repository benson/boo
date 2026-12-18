// A fixed approach to the authored sites using the normal visibility and
// turn-rate checks. Only the random delays are pinned for repeatable frames.
export function inspect({ n }) {
  const { p, room, render, renderer } = window.check
  const shots = {}
  const take = (name) => {
    render()
    shots[name] = renderer.domElement.toDataURL('image/webp', 0.95)
  }
  Object.assign(p, { pitch: -0.71, yaw: 0, s: n === 1 ? 1 : n === 13 ? 2.4 : 0.75 })
  if (n === 13) p.yaw = 0.57
  if (n === 8) p.yaw = -0.58
  if (n === 11) {
    p.x = -0.6
    p.s = 50.16
  }
  take('deck')
  const state = room.encounters
  if (n === 13 || (state.sites.at(-1).pose === 'Water' && n !== 2)) return { shots }
  const target = n === 2 ? state.sites[0] : state.sites.at(-1)
  const { x, y, z } = target.point
  p.s = n === 2 ? 6 : -z - (n === 7 ? 2.3 : 2.48)
  const yaw = -Math.atan2(x, -z - p.s)
  p.yaw = yaw + Math.sign(x) * 0.76
  p.pitch = -Math.atan2(p.y + 1.65 - y, Math.hypot(x, z + p.s))
  for (const s of state.sites) s.delay = 0.44
  target.delay = 0.15
  state.random = () => 0.8
  take('empty')
  for (let i = 1; i <= 20; i++) {
    p.time = i / 60
    render()
  }
  if (state.active !== target || state.active.amount < 0.99) throw Error('Missed ' + target.pose)
  take('peek')
  // Begin tracking at 55 degrees per second. The figure should be lowering
  // after three frames and fully hidden by the sixth.
  for (let i = 1; i <= 6; i++) {
    p.time += 1 / 60
    p.yaw -= (Math.sign(x) * 55 * Math.PI) / 10800
    render()
    if (i === 3) {
      if (!state.active || state.active.amount >= 1) throw Error('Did not retreat')
      take('retreat')
    }
  }
  if (state.active || Object.values(room.figures).some((o) => o.visible))
    throw Error('Visible after turn')
  p.yaw = yaw
  p.time += 1 / 60
  take('gone')
  return { shots, pose: target.pose }
}
