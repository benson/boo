import * as T from 'three'
import { waterSource } from './ocean.js'
import { draftAt } from './air.js'
import { structure, drive, fixed, stepStructure } from './structure.js'

export const motion = {
  arms: { value: Array.from({ length: 12 }, () => new T.Matrix4()) },
  suspension: { value: Array.from({ length: 12 }, () => new T.Vector4()) },
}
export const hingeShader = `
#ifdef SWING
  attribute float _sway;
  uniform mat4 arms[12];
  uniform vec4 suspension[12];
#endif
`
export const swayNormals = `
#include <beginnormal_vertex>
#ifdef SWING
  int joint=int(_sway+.5);
  mat3 basis=mat3(modelMatrix);
  mat3 localBasis=transpose(basis);
  if(joint>0 && suspension[joint].w==0.)
    objectNormal=localBasis*mat3(arms[joint])*basis*objectNormal;
#endif`
export const swayPosition = `
#ifdef SWING
  if(joint>0){
    vec3 world=(modelMatrix*vec4(position,1.)).xyz;
    vec4 hanger=suspension[joint];
    vec3 delta=(arms[joint]*vec4(world,1.)).xyz-world;
    if(hanger.w>0.)delta*=clamp((hanger.y-world.y)/hanger.w,0.,1.);
    transformed+=localBasis*delta;
  }
#endif`

const axis = new T.Vector3(),
  delta = new T.Vector3(),
  spin = new T.Matrix4()
export function swing(room, p) {
  const t = p.time + p.death
  const frame = room.structure
  if (!frame.joints.length) return
  if (frame.player !== p) {
    frame.player = p
    frame.last = t
    frame.before = null
    frame.remainder = 0
    const vents = p.sea?.services?.vents ?? []
    for (const j of frame.joints) {
      const [x, s] = draftAt(room.n, vents, j.x, j.s, j.y - j.l)
      j.wind = x * j.u + s * j.v
      j.cross = x * j.v - s * j.u
    }
  }
  const dt = t - frame.last
  if (dt > 0) {
    drive(frame, p.sea, waterSource(p, room.n, {}), dt)
    frame.last = t
    frame.remainder += Math.min(0.1, dt)
    while (frame.remainder >= fixed - 1e-9) {
      stepStructure(frame)
      frame.remainder -= fixed
    }
  }
  for (let i = 0; i < frame.joints.length; i++) {
    const j = frame.joints[i],
      a = j.primary.x
    const m = motion.arms.value[i + 1]
    const pin = motion.suspension.value[i + 1]
    pin.set(j.x, j.y, -j.s, 0)
    if (j.kind === 7) {
      // Twin equal chains keep the sign and its lettering parallel.
      pin.w = j.l - 0.27
      m.makeTranslation(0, pin.w * (1 - Math.cos(a)), -pin.w * Math.sin(a))
    } else {
      m.makeRotationAxis(axis.fromArray(j.axis).normalize(), a)
      if (j.kind === 6) m.multiply(spin.makeRotationZ(j.secondary.x))
      delta.set(j.x, j.y, -j.s).applyMatrix4(m)
      m.setPosition(j.x - delta.x, j.y - delta.y, -j.s - delta.z)
    }
  }
}

export function supports(hall, length) {
  const frame = structure(length, hall.getObjectByName('room').userData.pivots)
  if (frame.joints.length >= motion.arms.value.length) throw Error('Too many suspended assemblies')
  return frame
}
