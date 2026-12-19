import * as T from 'three'

// Local x, route distance, deck elevation, yaw. Keep all the clutter outside
// the takeoff line. Tall screens have matching barriers on the apron.
const dressing = [
  [],
  [
    ['Sandals', 1.32, 2.7, 0.5, -0.54],
    ['trail', 0.46, 3.79],
  ],
  [
    ['Crate', -1.46, 2.5, 0.5, 0.28],
    ['Goggles', -1.18, 3.06, 0.5, -0.31],
  ],
  [
    ['Screen', 1.46, 2.82, 0.5, -0.26],
    ['Ball', 1.29, 2.38, 0.5, -0.4],
    ['Sandals', -1.32, 2.05, 0.5, -0.56],
  ],
  [
    ['Whistle', -1.18, 2.55, 0.5, 0.68],
    ['Goggles', 0.86, 4.1, 3.5, -0.62],
  ],
  [
    ['Crate', 1.45, 2.46, 0.5, -0.39],
    ['Whistle', 1.37, 3.19, 0.5, -0.23],
  ],
  [
    ['Sandals', -1.2, 2.6, 0.5, 0.21],
    ['Goggles', 0.62, 14, 0.5, 0.62],
  ],
  [
    ['Stall', -1.46, 2.89, 0.5, 0.2],
    ['Goggles', -1.18, 7, 0.512, 0.28],
  ],
  [
    ['Whistle', 1.42, 3.56, 12.1, -0.24],
    ['Goggles', 1.05, 3.51, 12.1, 0.3],
  ],
  [
    ['Stall', 1.46, 2.95, 0.5, -0.15],
    ['Whistle', 1.49, 2.47, 0.5, -0.21],
  ],
  [
    ['trail', -0.68, 3.81],
    ['Ball', 1.46, 3.39, 0.5, 0.66],
  ],
  [
    ['Crate', -1.46, 52.28, 0.5, 0.48],
    ['Goggles', -0.96, 7, 0.55, -0.24],
  ],
  [
    ['Sandals', 1.31, 2.38, 11.35, -0.33],
    ['Whistle', 1.06, 2.6, 11.35, 0.54],
  ],
  [
    ['Sandals', -1.87, 4.28, 0.5, -0.92],
    ['Goggles', -1.82, 4.66, 0.5, 0.3],
  ],
]

export function screens(n) {
  return dressing[n]
    .filter(([name]) => name === 'Screen' || name === 'Stall')
    .map(([, x, s, h, yaw]) => ({
      type: 'barrier',
      x,
      s,
      w: 0.84,
      l: 0.08,
      top: h + 1.85,
      angle: yaw,
    }))
}
const sizes = {
  Ball: [0.44, 0.44],
  Sandals: [0.46, 0.49],
  Crate: [0.89, 0.66],
  Whistle: [0.49, 0.21],
  Goggles: [0.29, 0.28],
  Screen: [1.08, 0.44],
  Stall: [1.08, 0.44],
}
const contact = new T.Mesh(
  new T.PlaneGeometry(),
  new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 st; void main(){
    st=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`,
    fragmentShader: `varying vec2 st; void main(){
    gl_FragColor=vec4(.006,.024,.023,.61*pow(max(0.,1.-dot(st,st)),2.));
  }`,
  }),
)

export function dress(hall, n, kit) {
  if (hall.getObjectByName('Remnants')) return
  const group = new T.Group()
  group.name = 'Remnants'
  hall.add(group)
  for (const [type, x, s, h = 0.5, yaw = 0] of dressing[n]) {
    if (type === 'trail') {
      for (let i = 0; i < 6; i++) {
        const foot = kit.getObjectByName('Print').clone()
        const d = i % 2 ? 1 : -1
        foot.position.set(x + d * 0.093 + 0.12 * Math.sin(i * 0.7), h + 0.002, -s + i * 0.38)
        foot.rotation.y = -d * 0.13 + 0.18 * Math.cos(i * 0.7)
        foot.scale.x = d
        foot.material = new T.MeshBasicMaterial({
          color: 0x164754,
          transparent: true,
          opacity: 0.6 - 0.07 * i,
          depthWrite: false,
        })
        group.add(foot)
      }
      continue
    }
    const prop = kit.getObjectByName(type).clone()
    prop.position.set(x, h + 0.002, -s)
    prop.rotation.y = yaw
    prop.traverse((o) => {
      if (!o.isMesh) return
      o.raycast = () => {}
      if (o.material.name === 'frost') {
        o.material = new T.MeshPhysicalMaterial({
          color: 0x91b7ba,
          roughness: 0.63,
          transparent: true,
          opacity: 0.66,
          depthWrite: false,
        })
        // Reeded bands grow denser towards the sill. The bather fades
        // behind the diffusion instead of ending at an exposed cut edge.
        o.material.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec3 pane;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\npane=position;',
            )
          shader.fragmentShader =
            'varying vec3 pane;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
          float reed=sin(pane.x*480.);
          float grain=fract(sin(dot(floor(pane.xy*660.),vec2(12.93,45.19)))*3881.);
          diffuseColor.a=mix(1.,.62+.1*grain,smoothstep(.84,1.12,pane.y));
          outgoingLight*=.93+.085*reed+.07*grain;
          #include <opaque_fragment>`,
            )
        }
        o.renderOrder = 3
      }
    })
    const shade = contact.clone()
    shade.scale.set(...sizes[type], 1)
    shade.rotation.x = -Math.PI / 2
    shade.position.y = 0.001
    prop.add(shade)
    group.add(prop)
  }
}

// The screen hides the first figure, the kick gap frames only the ankles
// of the second. The third leans around the jamb, never beyond the shoulder.
export const specials = {
  1: ['Grip', -1.32, 1.1, 1.6],
  3: ['Screen', 1.49, 3.02, 1.42, -0.26],
  7: ['Shins', -1.51, 3.16, 0.502, 0.2],
  8: ['Grip', 2.13, 4, 12.1],
  9: ['Jamb', 1.09, 3.12, 1.45, -0.15],
  12: ['Grip', -1.23, 4, 11.35],
}

// Write the front surface once before fading. Otherwise overlapping toes,
// knuckles and the inside of the hood show through the silhouette.
const silhouette = new T.MeshBasicMaterial({ colorWrite: false, transparent: true })

// A recessed brow under the bathing cap. Leave the socket in shadow,
// with just the wet supraorbital ridge and bridge catching the lamps.
function brow() {
  const g = new T.SphereGeometry(1, 48, 36)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const ridge = Math.exp(-((y - 0.06 + 0.17 * x * x) ** 2) / 0.032)
    const bridge = Math.exp(-((x / 0.185) ** 2) - (y + 0.39) ** 2 / 0.27)
    const temple = Math.exp(-((Math.abs(x) - 0.4) ** 2) / 0.1 - (y + 0.24) ** 2 / 0.06)
    p.setXYZ(
      i,
      0.084 * x,
      0.18 + 0.113 * y,
      0.024 + z * (0.078 + 0.013 * ridge + 0.026 * bridge - 0.017 * temple),
    )
  }
  g.computeVertexNormals()
  const skin = new T.Mesh(g, new T.MeshStandardMaterial())
  skin.material.name = 'brow'
  return skin
}
export function figures(kit) {
  const parts = {}
  for (const name of ['Grip', 'Bather', 'Shins']) {
    const model = kit.getObjectByName(name).clone()
    if (name === 'Bather') model.add(brow())
    model.visible = false
    if (name === 'Grip') model.scale.setScalar(1.4)
    const surfaces = []
    model.traverse((o) => {
      if (!o.isMesh) return
      const dark = o.material.name === 'hollow'
      const color = dark
        ? 0x142a30
        : o.material.name === 'brow'
          ? 0xa6b0a3
          : o.material.name === 'seam'
            ? 0x799795
            : 0xdeebe3
      o.material = new T.MeshPhysicalMaterial({
        color,
        roughness: dark ? 0.7 : 0.32,
        clearcoat: dark ? 0 : 0.74,
        clearcoatRoughness: 0.19,
        envMapIntensity: dark ? 0.22 : 1.18,
        transparent: true,
        depthWrite: false,
      })
      o.renderOrder = dark ? 1 : 2
      o.layers.set(1)
      o.raycast = () => {}
      surfaces.push(o)
    })
    for (const surface of surfaces) {
      const depth = new T.Mesh(surface.geometry, silhouette)
      depth.layers.set(1)
      depth.raycast = () => {}
      surface.add(depth)
    }
    parts[name] = model
  }
  return parts
}
