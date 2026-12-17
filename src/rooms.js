import * as T from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { prepareBath } from './turnstiles.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { camera, scene, tile } from './view.js'
import { platform, clamp } from './game.js'

const cache = new Map(),
  loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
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
        .then((g) => (name === 'room1' ? prepareBath(g) : g.scene)),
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

const ray = new T.Raycaster(),
  sample = new T.Vector2()
export function exposure(room) {
  let count = 0
  for (const x of [-0.6, 0, 0.6])
    for (const y of [-0.6, 0, 0.6]) {
      ray.setFromCamera(sample.set(x, y), camera)
      const dir = ray.ray.direction
      if (dir.y >= 0) continue
      ray.far = -camera.position.y / dir.y
      const s = -camera.position.z - dir.z * ray.far
      if (s < 0 || s > room.length || Math.abs(camera.position.x + dir.x * ray.far) > 9) continue
      if (!ray.intersectObject(room.hall).length) count++
    }
  return count / 9
}

function makeRopes(source, hall, count) {
  const meshes = []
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
  const [hall, props] = await Promise.all([load('room' + n), load('props')])
  if (n < 4) load('room' + (n + 1))
  if (current) scene.remove(current.hall, current.long, current.pale)
  if (!hall.userData.ready) {
    hall.userData.ready = true
    const blocks = []
    hall.traverse((o) => {
      if (o.name.includes('_col')) {
        o.visible = false
        o.layers.disableAll()
        blocks.push(platform(o.userData, o.position.x, -o.position.z))
      }
      if (['Tile', 'Wet'].includes(o.material?.name)) tile(o.material)
    })
    if (n === 1) {
      const box = new T.BoxGeometry()
      const hidden = new T.MeshBasicMaterial({ visible: false })
      for (const b of blocks) {
        const proxy = new T.Mesh(box, hidden)
        proxy.position.set(b.x, b.top - 0.3, -b.s)
        proxy.scale.set(b.w, 0.6, b.l)
        hall.add(proxy)
      }
    }
    hall.userData.blocks = blocks
    hall.userData.ropes = makeRopes(
      props.getObjectByName('Rope'),
      hall,
      blocks.filter((b) => b.type === 'rope').length,
    )
    for (const b of blocks)
      if (b.floating && b.type !== 'rope') {
        b.model = props.getObjectByName(b.type[0].toUpperCase() + b.type.slice(1)).clone()
        hall.add(b.model)
      }
  }
  if (n === 1) {
    tally.position.copy(hall.getObjectByName('chalk').position)
    hall.add(tally)
    marks(deaths)
  }
  const long = props.getObjectByName('Leviathan').clone(),
    pale = props.getObjectByName('Pale').clone()
  long.traverse((o) => {
    if (!o.material) return
    o.material.fog = false
    o.material.onBeforeCompile = (shader) => {
      shader.uniforms.drift = { value: 0 }
      o.material.userData.shader = shader
      shader.vertexShader =
        'uniform float drift;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\n transformed.x+=sin(position.z*.092+drift)*2.6;',
        )
    }
  })
  pale.traverse((o) => {
    if (o.material) o.material.emissive.setHex(0xc4e3c7)
  })
  scene.add(hall, long, pale)
  current = {
    n,
    hall,
    long,
    pale,
    length: hall.getObjectByName('room').userData.length,
    blocks: hall.userData.blocks.map((b) => ({ ...b })),
  }
  return current
}

const transform = new T.Object3D()
export function pose(room, p) {
  const { hall, long, pale, n } = room
  let index = 0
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
    } else if (b.model) {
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
  const t = p.time
  long.traverse((o) => {
    const shader = o.material?.userData.shader
    if (shader) shader.uniforms.drift.value = t
  })
  long.visible = n !== 1 || !!p.death
  long.position.set(8 * Math.sin(t * 0.26), -10, 177 - t * 16)
  long.rotation.y = 0.05 * Math.sin(t * 0.3)
  if (n === 4 && p.ride) long.position.set(16, -14, -38)
  const rise = clamp((p.stare - 5.1) / 0.9, 0, 1)
  pale.visible = rise > 0 || !!p.death
  pale.position.set(p.x, -9 + rise * 6.5, -p.s)
  pale.scale.setScalar(0.12 + rise * 0.83)
  if (p.death) {
    long.position.set(p.x + 12 - p.death * 26, -2.8, -p.s - 2)
    long.scale.set(0.8, 0.43, 1)
  } else long.scale.setScalar(1)
  camera.position.set(
    p.x,
    T.MathUtils.lerp(p.y + 1.65, -1.35, clamp((p.death - 0.16) * 2.3, 0, 1)),
    -p.s,
  )
  camera.rotation.set(p.pitch, p.yaw, (-p.sway * Math.PI) / 15, 'YXZ')
  camera.updateMatrixWorld()
  hall.updateMatrixWorld()
}
