import * as T from 'three'
import { loadCreature } from './ocean.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { prepareBath, activateBath, uniforms } from './turnstiles.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { camera, scene } from './view.js'
import { encounters, showPeeker } from './peekers.js'
import { platform, clamp, pumpClock, machinery } from './game.js'
import { mountPanels } from './panels.js'
import { levels } from './levels.js'

const cache = new Map(),
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const animal = loadCreature(loader, uniforms.focus, uniforms.clock)
const swimmer = loader
  .loadAsync(import.meta.env.BASE_URL + 'kit/55-late-swimmer.glb')
  .then(({ scene: head }) => {
    head.traverse((o) => {
      if (!o.isMesh) return
      o.material.emissive.copy(o.material.color).multiplyScalar(0.43)
      o.material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying float height;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nheight=(modelMatrix*vec4(position,1.)).y;',
          )
        shader.fragmentShader =
          'varying float height;\n' +
          shader.fragmentShader.replace('void main() {', 'void main() { if(height<0.) discard;')
      }
    })
    return head
  })
function load(name) {
  if (!cache.has(name))
    cache.set(
      name,
      loader
        .loadAsync(
          import.meta.env.BASE_URL +
            'assets/' +
            name +
            '.glb?v=' +
            __ASSET_VERSIONS__[name + '.glb'],
        )
        .then(prepareBath),
    )
  return cache.get(name)
}
const chalk = document.createElement('canvas')
chalk.width = 768
chalk.height = 420
const tally = new T.Mesh(
  new T.PlaneGeometry(1.88, 1.13),
  new T.MeshBasicMaterial({
    map: new T.CanvasTexture(chalk),
    transparent: true,
  }),
)
tally.rotation.y = Math.PI / 2
function marks(deaths) {
  const c = chalk.getContext('2d')
  c.clearRect(0, 0, 768, 420)
  c.strokeStyle = '#fffbe2'
  c.lineWidth = 4
  for (let i = 0; i < deaths; i++) {
    const x = 30 + (i % 40) * 17,
      y = 25 + Math.floor(i / 40) * 55
    c.beginPath()
    if (i % 5 === 4) {
      c.moveTo(x - 75, y + 35)
      c.lineTo(x - 8, y + 3)
    } else {
      c.moveTo(x, y)
      c.lineTo(x + 3, y + 36)
    }
    c.stroke()
  }
  tally.material.map.needsUpdate = true
}

function makeRopes(source, hall, count) {
  const meshes = []
  if (!count) return meshes
  source.traverse((o) => {
    if (!o.isMesh) return
    const m = new T.InstancedMesh(o.geometry, o.material, count * 8)
    m.frustumCulled = false
    hall.add(m)
    meshes.push(m)
  })
  return meshes
}

let current
export async function enter(n, deaths) {
  const [hall, head] = await Promise.all([load('room' + n), swimmer, animal])
  const { templates } = activateBath(hall, n)
  if (n < levels.length) load('room' + (n + 1))
  if (current) scene.remove(current.hall)
  if (!hall.userData.ready) {
    hall.userData.ready = true
    const blocks = []
    hall.traverse((o) => {
      if (o.name.includes('_col')) {
        o.visible = false
        o.layers.disableAll()
        blocks.push(platform(o.userData, o.position.x, -o.position.z))
      }
    })
    hall.userData.blocks = blocks
    hall.userData.ropes = makeRopes(
      templates.rope,
      hall,
      blocks.filter((b) => b.type === 'rope').length,
    )
    for (const b of blocks)
      if (templates[b.type] && b.type !== 'rope') {
        b.model = templates[b.type].clone()
        hall.add(b.model)
      }
  }
  head.visible = false
  hall.add(head)
  if (n === 1 || n === 5) {
    tally.position.copy(hall.getObjectByName('chalk').position)
    hall.add(tally)
    marks(deaths)
  }
  mountPanels(hall)
  scene.add(hall)
  current = {
    n,
    head,
    encounters: encounters(n),
    hall,
    length: hall.getObjectByName('room').userData.length,
    blocks: hall.userData.blocks.map((b) => ({ ...b })),
  }
  for (const b of current.blocks) if (b.type === 'pad') machinery(b, { time: 0, stare: 0 }, 0)
  return current
}

const transform = new T.Object3D()
export function pose(room, p) {
  const { hall } = room
  let index = 0
  uniforms.toyCount.value = 0
  for (const b of room.blocks) {
    if (b.type === 'rope') {
      for (let i = 0; i < 8; i++) {
        const s = b.s - 3.5 + i
        const sag = b.drop * clamp(1 - Math.abs(s - p.s) / 3, 0, 1)
        transform.position.set(b.x, b.top - 0.15 - sag, -s)
        transform.rotation.x = (clamp(s - p.s, -1, 1) * b.drop) / 3
        transform.updateMatrix()
        for (const m of hall.userData.ropes) m.setMatrixAt(index, transform.matrix)
        index++
      }
    } else if (b.model && !b.floating) {
      b.model.position.set(b.x, b.y, -b.s)
      b.model.rotation.z = b.roll
    } else if (b.model) {
      uniforms.toys.value[uniforms.toyCount.value++].set(
        b.x,
        -b.s,
        b.type === 'ring' ? -1 : b.w * 0.48,
        b.l * 0.48,
      )
      const h = { ring: 0.62, raft: 0.36, noodle: 0.12 }[b.type]
      b.model.scale.y = 1 - b.drop * 0.65
      b.model.position.set(b.x, b.y - h * b.model.scale.y, -b.s)
      b.model.rotation.set(b.tilt, 0, b.roll)
    }
  }
  for (const m of hall.userData.ropes) {
    m.instanceMatrix.needsUpdate = true
    m.computeBoundingSphere()
  }
  camera.position.set(
    p.x,
    T.MathUtils.lerp(p.y + 1.65, -1.35, clamp((p.death - 0.16) * 2.3, 0, 1)),
    -p.s,
  )
  camera.rotation.set(p.pitch, p.yaw, (-p.sway * Math.PI) / 15, 'YXZ')
  camera.updateMatrixWorld()
  showPeeker(room, camera, p)
  for (const wheel of hall.userData.wheels) wheel.rotation.z = pumpClock(p.time) * 0.72
  hall.updateMatrixWorld()
}
