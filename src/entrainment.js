import * as T from 'three'

// A dilute gas phase. Air trapped by the body separates from the descending
// wake and rises. Once a bead wets the lens it moves in lens coordinates.
const capacity = 1024
const atlas = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
const data = new T.BufferAttribute(new Float32Array(capacity * 4), 4)
const mesh = new T.BufferGeometry()
mesh.setAttribute('bead', data)
const bubbles = new T.Points(
  mesh,
  new T.ShaderMaterial({
    vertexShader: `
    attribute vec4 bead;
    uniform float height;
    varying float lens;
    void main(){
      lens=step(bead.w,0.);
      gl_Position=lens>.5?vec4(bead.xy,0.,1.):projectionMatrix*modelViewMatrix*vec4(bead.xyz,1.);
      gl_PointSize=clamp(height*abs(bead.w)/max(.1,gl_Position.w),1.,height*.095);
    }`,
    fragmentShader: `
    varying float lens;
    void main(){
      vec2 xy=(gl_PointCoord-.5)*vec2(2.,-2.);
      xy.y*=mix(1.12,.75,lens);
      if(lens>.5) xy.x*=1.+max(0.,xy.y)*1.9;
      float r=dot(xy,xy);
      if(r>1.)discard;
      float thick=sqrt(1.-r);
      vec3 N=vec3(xy,thick);
      float rim=pow(1.-thick,1.8);
      float glint=pow(max(0.,dot(N,normalize(vec3(-.35,.77,.53)))),28.);
      gl_FragColor=vec4(xy*thick*mix(.027,.054,lens),
          (.28*rim+.87*glint)*mix(1.,.31,lens), (.06+.74*rim)*smoothstep(0.,.21,thick));
    }`,
    depthTest: false,
    depthWrite: false,
    uniforms: { height: { value: 0 } },
  }),
)
bubbles.frustumCulled = false
export const beads = { value: atlas.texture },
  wetLens = { value: false }
let owner,
  last,
  seed,
  prior,
  gas = [],
  drops = [],
  next = 0
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
export function entrain(renderer, camera, p, immersion, size) {
  wetLens.value = false
  if (owner !== p) {
    owner = p
    last = p.time + p.death
    seed = 121
    prior = 2
    gas = []
    drops = []
    next = 0
  }
  const dt = Math.min(0.08, Math.max(0, p.time + p.death - last))
  last = p.time + p.death
  if (!p.sea || (!p.swimming && !p.escape && !gas.length && !drops.length)) return
  const sea = p.sea
  if (p.swimming && dt) {
    const head = p.y + 1.65
    // Air pulled down during entry. Sample the wake at several heights
    // over the submerged part of the torso, weighted by swept volume.
    const speed = Math.max(0, -p.vy)
    const count = p.entering ? Math.floor(dt * speed * 188 + random()) : 0
    for (let i = 0; i < count; i++) {
      const a = random() * 2 * Math.PI,
        r = 0.16 + random() * 0.26
      const y = Math.min(head, head - immersion) - random() * Math.min(1.6, 1.65 - immersion)
      gas.push({
        x: p.x + r * Math.cos(a),
        s: p.s + r * Math.sin(a),
        y,
        vy: -random() * speed * 0.72,
        r: 0.00065 + random() ** 4 * 0.01,
      })
    }
    if (immersion < -0.15 && p.time + p.death >= next) {
      const panic = p.death ? 1 : 1 - p.air
      next = p.time + p.death + 1.9 - 1.52 * panic
      for (let i = 0; i < 12 + panic * 25; i++) {
        const d = 0.12 + 0.22 * random()
        gas.push({
          x: p.x - d * Math.sin(p.yaw) + 0.13 * (random() - 0.5),
          s: p.s + d * Math.cos(p.yaw) + 0.13 * (random() - 0.5),
          y: head - 0.09 + 0.11 * random(),
          vy: 0.1 + random() * 0.6,
          r: 0.001 + random() ** 2 * 0.005,
        })
      }
    }
  }
  if (prior < 0 && immersion >= 0) {
    // Pin small droplets by surface tension. Larger ones collect and run.
    for (let i = 0; i < 36; i++)
      drops.push({
        x: 2 * random() - 1,
        y: 2 * random() - 1,
        r: 0.005 + random() ** 3 * 0.031,
        v: 0,
      })
  }
  prior = immersion
  if (immersion < -0.08) drops.length = 0
  let k = 0
  gas = gas.filter((q) => {
    q.vy += (Math.sqrt(9.81 * q.r * 1.6) - q.vy) * (1 - Math.exp(-dt * 6))
    q.y += dt * q.vy
    q.x += dt * sea.sample(q.x, q.s, sea.u)
    q.s += dt * sea.sample(q.x, q.s, sea.w)
    if (q.y >= sea.sample(q.x, q.s) || k >= capacity || Math.hypot(q.x - p.x, q.s - p.s) > 3.5)
      return false
    if (immersion < 0.08)
      data.setXYZW(k++, q.x, q.y, -q.s, q.r * camera.projectionMatrix.elements[5])
    return true
  })
  drops = drops.filter((q) => {
    q.v += dt * (Math.max(0, q.r - 0.008) * 135 * Math.cos(p.pitch) - q.v * 2)
    q.y -= dt * q.v
    q.r -= dt * 0.012
    if (q.r < 0.001 || q.y < -1.05 || k >= capacity) return false
    data.setXYZW(k++, q.x, q.y, 0, -q.r)
    return true
  })
  if (!k) return
  wetLens.value = true
  mesh.setDrawRange(0, k)
  data.needsUpdate = true
  atlas.setSize(Math.floor(size.x * 0.66), Math.floor(size.y * 0.66))
  bubbles.material.uniforms.height.value = atlas.height
  const color = renderer.getClearColor(new T.Color()),
    alpha = renderer.getClearAlpha()
  renderer.setClearColor(0, 0)
  renderer.setRenderTarget(atlas)
  renderer.render(bubbles, camera)
  renderer.setClearColor(color, alpha)
}

export { bubbles }
