import { suspended } from './buoyancy.js'
import * as T from 'three'

// A recessed tread with a luminous ceramic inset and rubber grip ribs.
// One batch per hall, including strips on rocking or travelling supports.
const section = new T.BoxGeometry()
const glaze = new T.MeshStandardMaterial({ roughness: 0.31, metalness: 0.24 })
const jade = 0x104350,
  steel = 0x56777a,
  chalk = 0xbcefe7,
  signal = 0xff976b
const accent = new T.Color()
const origin = new T.Object3D(),
  part = new T.Object3D()

export function fitLandings(hall, n, blocks) {
  const strips = []
  const put = (b, x, y, z, w, h, l, color, yaw = 0) => {
    part.position.set(x, y, z)
    part.scale.set(w, h, l)
    part.rotation.set(0, yaw, 0)
    part.updateMatrix()
    strips.push({ b, local: part.matrix.clone(), color })
  }
  for (const b of blocks) {
    const { w, l, type, lip } = b
    const front = l / 2
    if (n === 13 || type === 'barrier' || type === 'towel' || type === 'threshold' || b.floating)
      continue
    if (lip) {
      for (const d of type === 'bank' ? [1, -1] : [1]) {
        put(b, 0, -0.055, d * (front - lip / 2), w, 0.11, lip + 0.01, steel)
        for (let i = 1; i <= Math.floor(lip / 0.072); i++)
          put(b, 0, 0.004, d * (front - i * 0.068), w - 0.08, 0.009, 0.026, jade)
      }
    }
    if (type === 'ledge') {
      // The local X axis runs down the spiral. Keep the inside corners visible.
      for (const d of [-1, 1]) {
        put(b, d * (w / 2 - 0.07), 0.009, 0, 0.115, 0.02, 2.5, jade)
        put(b, d * (w / 2 - 0.07), 0.021, 0, 0.048, 0.01, 2.43, chalk)
      }
      for (const d of [-1, 1]) put(b, 0, 0.015, d * 0.12, 0.35, 0.017, 0.065, signal, d * 0.71)
      continue
    }
    if (type === 'beam' || type === 'board') {
      for (const d of [-1, 1]) put(b, d * (w / 2 - 0.033), 0.011, 0, 0.032, 0.022, l - 0.07, chalk)
      // Orange marks the launch point. Paired mint lines lead into the ladder.
      if (blocks.some((o) => o.type === 'down' && Math.abs(o.s - b.s - front) < 0.25)) {
        for (const d of [-1, 1]) put(b, d * 0.19, 0.024, -front + 0.28, 0.058, 0.013, 0.42, chalk)
      } else {
        for (let i = -1; i <= 1; i++)
          put(b, i * w * 0.28, 0.024, -front + 0.23, w * 0.21, 0.013, 0.088, signal)
      }
      continue
    }
    if (type === 'tile' && l > 5 && !lip) continue
    if (
      ![
        'tile',
        'wet',
        'grille',
        'bench',
        'partition',
        'bank',
        'stage',
        'pad',
        'shadow',
        'refuge',
        'wash',
        'marker',
        'seat',
        'ladder',
      ].includes(type)
    )
      continue
    const warning = ['grille', 'bank', 'wet', 'wash'].includes(type)
    const ink = warning ? signal : chalk
    put(b, 0, -0.021, front, w, 0.076, 0.044, jade)
    put(b, 0, -0.016, front + 0.023, w - 0.08, 0.035, 0.009, ink)
    put(b, 0, 0.012, front - 0.042, w, 0.022, 0.09, jade)
    put(b, 0, 0.025, front - 0.042, w - 0.09, 0.006, 0.032, ink)
    for (const d of [-1, 1]) {
      const leg = Math.min(0.32, l * 0.46)
      put(b, d * (w / 2 - 0.047), 0.021, front - leg * 0.5, 0.042, 0.014, leg, ink)
      for (let i = 0; i < 3; i++)
        put(b, d * (w / 2 - 0.106 - i * 0.057), 0.012, front - 0.149, 0.025, 0.016, 0.079, steel)
    }
    if (type === 'shadow' || type === 'marker' || type === 'wash' || type === 'refuge') {
      put(b, 0, 0.012, -front + 0.045, w - 0.06, 0.023, 0.042, ink)
      for (const d of [-1, 1]) put(b, d * (w / 2 - 0.047), 0.01, 0, 0.028, 0.018, l - 0.08, chalk)
    }
  }
  if (!strips.length) return () => {}
  let batch = hall.userData.treads
  if (!batch) {
    batch = hall.userData.treads = new T.InstancedMesh(section, glaze, strips.length)
    batch.frustumCulled = false
    strips.forEach(({ color }, i) => {
      accent.setHex(color)
      if (color === chalk || color === signal) accent.multiplyScalar(n >= 9 ? 2.4 : 1.38)
      batch.setColorAt(i, accent)
    })
    hall.add(batch)
  }
  const moving = []
  function update({ b, local }, i) {
    origin.position.set(b.x, b.y, -b.s)
    origin.rotation.set(-b.tilt, b.angle || 0, b.roll)
    origin.updateMatrix()
    batch.setMatrixAt(i, origin.matrix.multiply(local))
  }
  strips.forEach((strip, i) => {
    update(strip, i)
    if (strip.b.dock || strip.b.model || suspended(strip.b, n)) moving.push(i)
  })
  batch.instanceMatrix.needsUpdate = true
  return () => {
    if (!moving.length) return
    for (const i of moving) update(strips[i], i)
    batch.instanceMatrix.needsUpdate = true
  }
}
