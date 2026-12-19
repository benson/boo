import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Object3D, Vector3 } from 'three'
import { reflectedCamera } from '../src/panels.js'

test('a tilted wall mirror preserves pixel positions and clips behind the silver', () => {
  const panel = new Object3D()
  panel.position.set(5.18, 2.98, -5)
  panel.rotation.set(0.22, -Math.PI / 2, 0, 'YXZ')
  panel.updateMatrixWorld()
  const n = new Vector3(0, 0, 1).applyQuaternion(panel.quaternion)
  for (const z of [-3, -7]) {
    const c = new PerspectiveCamera(74, 16 / 9, 0.035, 350)
    c.position.set(0.35, 2.05, z)
    c.lookAt(panel.position)
    c.updateMatrixWorld()
    const eye = reflectedCamera(c, panel)
    for (const x of [-1.5, 0, 1.5])
      for (const y of [-0.9, 0.9]) {
        const p = panel.localToWorld(new Vector3(x, y, 0))
        const a = p.clone().project(c),
          b = p.clone().project(eye)
        assert.ok(Math.abs(a.x + b.x) * 960 < 0.01 && Math.abs(a.y - b.y) * 540 < 0.01)
        assert.ok(Math.abs(b.z + 1) < 1e-5)
        assert.ok(p.clone().addScaledVector(n, -0.01).project(eye).z < -1)
        assert.ok(p.clone().addScaledVector(n, 0.01).project(eye).z > -1)
      }
  }
})
