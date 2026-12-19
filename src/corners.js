import * as T from 'three'
import { filmSize } from './bather.js'
import { platform } from './game.js'

// Coordinates of the exposed arris, measured from the landing. The last
// triple is a real route observation point used by the image regression.
// Side bays face across the route and have a bracketed maintenance ledge.
const bay = (cover, x, s, y, pose, view) => ({ cover, x, s, y, pose, view, side: true })
const deck = (cover, x, s, y, pose, view) => ({ cover, x, s, y, pose, view })
const water = (x, s, view) => ({ x, s, y: 0.17, pose: 'Water', view })
export const corners = [
  [],
  [
    deck('Locker', -1.08, 2.43, 0.5, 'Bent', [0, -2]),
    bay('Pier', 8, 12.6, 1.14, 'Tall', [1.4, 10.35]),
    deck('Jamb', 1.12, 34, 0.5, 'Crouch', [0, 29]),
  ],
  [
    deck('Pier', 1.07, 2.78, 0.5, 'Tall', [0, -2]),
    bay('Locker', -8.04, 25, 1.05, 'Bent', [-4, 23.65]),
    water(-3.25, 49, [0, 45]),
    deck('Jamb', -1.1, 108, 0.5, 'Crouch', [0, 103]),
  ],
  [
    deck('Cutout', -1.1, 3.06, 0.5, 'Crouch', [0, -1]),
    bay('Pier', 8, 15, 2.55, 'Bent', [0, 13, 2.36]),
    deck('Locker', 1.12, 52, 0.5, 'Tall', [0, 48]),
  ],
  [
    deck('Cutout', 1.08, 2.34, 0.5, 'Bent', [0, -2]),
    bay('Pier', 8.04, 10.45, 6.5, 'Crouch', [0.65, 8.6, 6.5]),
  ],
  [
    deck('Cutout', -1.07, 2.37, 0.5, 'Tall', [0, -2]),
    deck('Jamb', 1.12, 40.25, 0.5, 'Crouch', [0, 36]),
  ],
  [
    deck('Pier', 1.11, 2.74, 0.5, 'Crouch', [0, -2]),
    bay('Cutout', -7.86, 25.4, 1.24, 'Tall', [0, 24]),
    water(-3.12, 23, [0, 20]),
    deck('Cutout', -1.12, 39.3, 0.5, 'Bent', [0, 35]),
  ],
  [
    deck('Locker', 1.05, 2.67, 0.5, 'Bent', [0, -2]),
    deck('Locker', -1.09, 41, 0.5, 'Crouch', [0, 37]),
  ],
  [
    deck('Cutout', -1.19, 2.88, 12.1, 'Tall', [0, -1, 12.1]),
    deck('Pier', 1.22, 2.72, 0.5, 'Bent', [0, -1, 0.5]),
  ],
  [
    deck('Locker', -1.06, 2.84, 0.5, 'Crouch', [0, -2]),
    deck('Jamb', 1.14, 45.32, 0.5, 'Tall', [0, 41]),
  ],
  [
    deck('Cutout', -1.1, 2.44, 0.5, 'Bent', [0, -2]),
    water(2.45, 26.4, [-1.4, 23, 0.9]),
    deck('Pier', 1.08, 47.44, 0.5, 'Tall', [0, 43]),
  ],
  [
    deck('Pier', 1.13, 1.44, 0.5, 'Tall', [0, -2]),
    bay('Cutout', -3.49, 15, 1.46, 'Bent', [-0.5, 14.2, 0.55]),
    deck('Jamb', 1.09, 55.56, 0.5, 'Crouch', [0, 51]),
  ],
  [
    deck('Cutout', 1.11, 2.78, 11.35, 'Bent', [0, -2, 11.35]),
    deck('Locker', -1.02, 46.9, 0.5, 'Crouch', [0, 44.1]),
  ],
  [deck('Locker', -1.92, 2, 0.5, 'Tall', [0, -3]), deck('Pier', 1.76, 5.85, 0.5, 'Bent', [0, 1])],
]

export function siteFor(spec, index) {
  const { x, s, y, side, pose } = spec
  const sign = Math.sign(x)
  const yaw = side ? (-sign * Math.PI) / 2 : 0
  const mirror = side ? sign : -sign
  const base = new T.Vector3(x, y, -s)
  const local = (a, b, c) => new T.Vector3(mirror * a, b, c).applyAxisAngle(up, yaw).add(base)
  const lift = pose === 'Crouch' ? -0.42 : pose === 'Bent' ? -0.18 : 0
  const handPoint = local(0.032, 1.31 + lift, -0.03)
  return {
    ...spec,
    index,
    yaw,
    mirror,
    base,
    lift,
    local,
    hand: false,
    handPoint,
    point: pose === 'Water' ? base : local(0.066, 1.766 + lift, -0.31),
  }
}
const up = new T.Vector3(0, 1, 0)

export function buildCorners(room, kit) {
  const { hall, encounters } = room
  for (const site of encounters.sites) {
    if (!site.cover) continue
    const at = site.local(-0.39, 0, -0.08)
    room.blocks.push(
      platform(
        { type: 'barrier', w: 0.78, l: 0.18, top: site.y + 2.03, angle: site.yaw },
        at.x,
        -at.z,
        room.n,
      ),
    )
    if (hall.userData.corners) continue
    const cover = kit.getObjectByName(site.cover).clone()
    cover.position.copy(site.base)
    cover.rotation.y = site.yaw
    cover.scale.x = site.mirror
    hall.add(cover)
    if (site.side) {
      const shelf = kit.getObjectByName('Corbel').clone()
      shelf.position.copy(site.local(-0.34, 0, 0))
      shelf.rotation.y = site.yaw
      hall.add(shelf)
    }
  }
  hall.userData.corners = true
}

// Sample the simulated film in body coordinates. Evaluate the azimuth
// after interpolation so the wrap seam cannot cross the entire hood.
function dressSheet(skin, sheet) {
  skin.onBeforeCompile = (shader) => {
    shader.uniforms.draining = { value: sheet }
    const coordinates = `
      uniform sampler2D draining;
      varying vec3 cloth;
      vec2 meridian(vec3 p){return vec2(atan(p.x,p.z+.008)/6.2831853,(p.y*1.32+.05)/.48);}
    `
    shader.vertexShader =
      coordinates +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      cloth=position;
      transformed+=normal*(.006/1.32)*texture2D(draining,meridian(cloth)).r;
    `,
      )
    shader.fragmentShader =
      coordinates +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        float coat=texture2D(draining,meridian(cloth)).r;
        float wetness=smoothstep(.0,.38,coat);
        roughnessFactor=mix(max(.36,roughnessFactor),.12,wetness);
        diffuseColor.rgb*=1.-.24*wetness;
      `,
        )
        .replace(
          '#include <lights_physical_fragment>',
          `
        #include <lights_physical_fragment>
        material.clearcoat=mix(.19,1.,wetness);
        material.clearcoatRoughness=mix(.28,.075,wetness);
      `,
        )
        .replace(
          '#include <clearcoat_normal_fragment_maps>',
          `
        #include <clearcoat_normal_fragment_maps>
        vec3 a=dFdx(vViewPosition),b=dFdy(vViewPosition);
        vec3 grad=dFdx(coat)*cross(b,normal)+dFdy(coat)*cross(normal,a);
        float det=dot(a,cross(b,normal));
        if(abs(det)>1.e-10) clearcoatNormal=normalize(normal+.006*grad/det);
      `,
        )
  }
}

export function figures(kit, detail) {
  const parts = {}
  for (const name of ['Gaunt', 'Crook', 'Bather']) {
    const model = (name === 'Bather' ? detail : kit).getObjectByName(name).clone()
    model.visible = false
    const motion = { value: new T.Vector4() }
    model.userData.motion = motion
    if (name === 'Bather') {
      const sheet = new T.DataTexture(
        new Uint8Array(filmSize[0] * filmSize[1]),
        ...filmSize,
        T.RedFormat,
      )
      sheet.wrapS = T.RepeatWrapping
      sheet.minFilter = sheet.magFilter = T.LinearFilter
      model.userData.sheet = sheet
    }
    model.traverse((o) => {
      if (!o.isMesh) return
      const mat = o.material,
        dark = ['recess', 'hollow'].includes(mat.name)
      const skin = (o.material = new T.MeshPhysicalMaterial({
        color: mat.color,
        roughness: dark ? 0.79 : mat.roughness,
        clearcoat: name === 'Bather' ? 1 : dark ? 0 : 0.85,
        clearcoatRoughness: 0.17,
        envMapIntensity: dark && name !== 'Bather' ? 0.22 : 1.25,
      }))
      if (name === 'Bather') dressSheet(skin, model.userData.sheet)
      else
        // Bend the spine above fixed soles. The palm follows the grip
        // around the outer corner before the shoulder retracts.
        skin.onBeforeCompile = (shader) => {
          shader.uniforms.reach = motion
          shader.vertexShader =
            'uniform vec4 reach;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              `
        #include <begin_vertex>
        float head=reach.x,grip=reach.y;
        float shoulder=smoothstep(.93,1.60,position.y);
        float legs=smoothstep(.06,1.,position.y);
        transformed.y+=reach.z*legs;
        transformed.z-=.20*reach.z*sin(legs*3.14159);
        float arm=${name === 'Crook' ? '1.' : mat.name === 'palm' ? 'smoothstep(-.41,-.236,position.z)' : '0.'};
        float retract=1.-grip;
        float behind=smoothstep(.61,.99,retract);
        float unhook=smoothstep(.0,.2,retract);
        float back=smoothstep(.21,.60,retract);
        transformed.x+=arm*(unhook*max(0.,.029-position.x)*smoothstep(-.12,.006,position.z)-.38*behind);
        transformed.z-=arm*(.245*back-.035*behind);
        float lean=smoothstep(1.13,1.41,position.y)*(1.-smoothstep(1.41,1.55,position.y));
        transformed.x+=(1.-arm)*(.143*head*lean-.245*(1.-head)*shoulder);
        transformed.y-=head*(.065+.14*reach.w-.18*reach.z)*(position.x+.12)*smoothstep(1.46,1.65,position.y);
        transformed.z+=reach.w*.047*smoothstep(1.4,1.69,position.y);
        `,
            )
        }
      skin.customProgramCacheKey = () =>
        name + (mat.name === 'palm' && name === 'Gaunt' ? 'arm' : '')
      o.layers.set(1)
      o.raycast = () => {}
      o.frustumCulled = false
    })
    parts[name] = model
  }
  return parts
}
