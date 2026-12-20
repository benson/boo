import { binLight } from './clusters.js'
import { experiment } from './ablate.js'
import * as T from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { grip } from './swimming.js'
import { field, sampleField, surfaceRevision } from './surface.js'

RectAreaLightUniformsLib.init()
const cluster = []
const stride = 12 // one source, axis and panel per light
const axis = new T.Vector3()
const basis = new T.Matrix4()
const rectTarget = () =>
  new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
const direct = rectTarget(),
  flux = rectTarget(),
  cover = new T.WebGLRenderTarget(1, 1, {
    format: T.RedFormat,
    type: T.HalfFloatType,
    depthBuffer: false,
  })
const clearColor = new T.Color()
let lastSurface = -1,
  lastCount = -1,
  rebuild = true
function bankActive(t) {
  const phase = ((t % 18) + 18) % 18
  return phase > 11.89 && phase < 16.31
}
const eye = new T.Camera()
let lamps, blocks, mounts
const seconds = { value: 0 },
  movingBank = { value: false }
export const lighting = {
  indirectOnly: { value: false },
  cells: { value: new Uint32Array(128) },
  portFlux: { value: 0 },
  eyeshine: { value: Array.from({ length: 8 }, () => new T.Vector4()) },
  lampX: { value: Array.from({ length: 8 }, () => new T.Vector3()) },
  lampY: { value: Array.from({ length: 8 }, () => new T.Vector3()) },
  airStep: { value: 1 },
  volume: { value: flux.texture },
  bounds: { value: new T.Vector3() },
  oceanOrigin: { value: new T.Vector3() },
}
// The marker comes from the same rectangles that Cycles saw. Store
// emission per square metre so that changing width conserves power.
export function decode(data) {
  const result = []
  for (let i = 0; i < data.length; i += 13) {
    const vec = (k) => new T.Vector3().fromArray(data, i + k)
    const position = vec(0),
      x = vec(3),
      y = vec(6),
      width = 2 * x.length(),
      height = 2 * y.length()
    const z = axis.crossVectors(x, y).normalize()
    result.push({
      position,
      width,
      height,
      normal: z.clone().negate(),
      power: data[i + 12],
      color: new T.Color().fromArray(data, i + 9),
      quaternion: new T.Quaternion().setFromRotationMatrix(
        basis.makeBasis(x.normalize(), y.normalize(), z),
      ),
    })
  }
  return result
}
export function fixtures(hall, n, list, trays, ladders) {
  const marker = hall.getObjectByName('room')
  blocks = list.filter((b) => b.type !== 'towel' && b.type !== 'barrier')
  // Office and gallery tubes illuminate their own rooms in Cycles. Their
  // floors intercept the downlight. Keep them out of the pool light atlas
  // and the unshadowed specular cluster used for the submerged eye.
  const glass = hall.getObjectByName('wired')
  lamps = decode(marker.userData.emitters).filter(
    ({ position: p }) =>
      !glass ||
      (p.x - glass.position.x) * glass.userData.side <= 0 ||
      Math.abs(p.z - glass.position.z) >= glass.userData.span / 2 ||
      p.y > glass.position.y + glass.userData.rise / 2,
  )
  if (n === 8) {
    // Two recessed wash lights in each mullion bay. They point out of
    // the room. Keep them out of the downwelling surface-light atlas.
    for (const a of [-Math.PI / 10, 0, Math.PI / 10])
      for (const y of [3.85, 9.84]) {
        const quaternion = new T.Quaternion().setFromAxisAngle(axis.set(0, 1, 0), a)
        const position = new T.Vector3(0, 0, -14.8).applyQuaternion(quaternion)
        position.y = y
        position.z -= 16
        lamps.push({
          position,
          quaternion,
          width: 3.72,
          height: 0.092,
          power: 132,
          normal: new T.Vector3(0, 0, -1).applyQuaternion(quaternion),
          color: new T.Color(0.58, 0.87, 1),
          port: true,
        })
      }
  }
  movingBank.value = n === 11
  // Sum the exported lamp powers flanking each aperture once. Walking
  // past another lamp must not change the flux through the window.
  lighting.portFlux.value = lamps.reduce((sum, l) => {
    const station = -l.position.z
    const near = n === 8 ? station > 25 : n === 4 && station > 43 && station < 71
    return sum + (near ? l.power : 0)
  }, 0)
  lighting.airStep.value = Math.max(...lamps.map((l) => l.position.y)) / 7
  const half = [0, 9.8, 8.8, 8.8, 8.8, 8.65, 8.65, 8.65, 15, 9, 10, 4.25, 10, 3.1][n]
  lighting.bounds.value.set(n === 1 ? -10.8 : -half, 2 * half, marker.userData.length)
  const out = []
  lastCount = -1
  rebuild = true
  mounts = []
  for (const l of lamps) {
    if (l.port) continue
    const { position: p, normal: d, width, height, power, color } = l
    // Bind recessed LEDs to the same tray transform as the visible strip.
    const deck = trays.find(
      (b) =>
        Math.abs(p.x - b.x0) < b.w / 2 + 0.1 &&
        Math.abs(-p.z - b.s0) < b.l / 2 + 0.1 &&
        Math.abs(p.y - b.top) < 0.45,
    )
    const energy = power * (color.g * 0.7 + color.b * 0.3)
    const right = new T.Vector3(1, 0, 0).applyQuaternion(l.quaternion)
    const along =
      right.lengthSq() - right.y * right.y < 0.001
        ? new T.Vector2(1, 0)
        : new T.Vector2(right.x, -right.z).normalize()
    // The slide is enclosed. Its internal strips light the tunnel but
    // cannot shine down through the fibreglass into the main tank.
    if (n === 4 && Math.abs(p.x) < 1.55 && p.y < 16 && -p.z > 19) continue
    if (deck) mounts.push({ deck, position: p, rest: p.clone(), start: out.length })
    out.push(p.x, p.y, -p.z, energy, d.x, d.y, -d.z, 0, width, height, along.x, along.y)
  }
  // The low rescue lamps shine out along the ladder normal. Couple
  // their submerged beams to the same occlusion, spill and scattering
  // as the other waterline fittings. Moving trays carry the lamps.
  for (const ladder of ladders) {
    const { dx, ds, b } = ladder
    if (ladder.builtIn || b.top > 1.5) continue
    const g = grip(ladder)
    const p = new T.Vector3(g.x + dx * 0.06, g.y - 0.155, -g.s - ds * 0.06)
    if (trays.includes(b)) mounts.push({ deck: b, position: p, rest: p.clone(), start: out.length })
    out.push(p.x, p.y, -p.z, 19, dx, -0.32, ds, 0, 0.42, 0.024, -ds, dx)
  }
  // The direct cache has a permanent row and a moving row. A swaying
  // tray cannot invalidate the bank of tubes behind it. Only room 11
  // actually modulates its entire lamp bank.
  const records = new Float32Array(out)
  if (movingBank.value) for (let i = 7; i < records.length; i += stride) records[i] = 1
  for (const m of mounts) records[m.start + 7] = 1
  for (const [mesh, repeats] of [
    [shafts, 11],
    [fixed, 9],
  ]) {
    const buffer = new T.InstancedInterleavedBuffer(records, stride, repeats)
    const geom = mesh.geometry
    geom.dispose()
    geom.setAttribute('source', new T.InterleavedBufferAttribute(buffer, 4, 0))
    geom.setAttribute('axisSlice', new T.InterleavedBufferAttribute(buffer, 4, 4))
    geom.setAttribute('panel', new T.InterleavedBufferAttribute(buffer, 4, 8))
    geom.instanceCount = (repeats * out.length) / stride
  }
}

const bankShader = `
float strength(float s,float t){
  float cycle=mod(t+s/4.5,18.);
  return 1.-.87*smoothstep(11.9,12.5,cycle)*(1.-smoothstep(15.,16.3,cycle));
}`
function batch(options) {
  const geo = new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1))
  const m = new T.Mesh(
    geo,
    new T.ShaderMaterial({ depthTest: false, depthWrite: false, ...options }),
  )
  m.frustumCulled = false
  return m
}
// Orthographic shadow mask of the moving hulls, including annuli and
// oriented ledges. It is shared by every beam, independent of the eye.
const mask = batch({
  uniforms: lighting,
  vertexShader: `
 attribute vec4 footprint,pose;
 uniform vec3 bounds;
 varying vec3 local;
 void main(){
   vec2 p=position.xy*footprint.zw;
   local=vec3(p,pose.z);
   vec2 q=footprint.xy+mat2(pose.x,pose.y,-pose.y,pose.x)*p;
   gl_Position=vec4(2.*(q-vec2(bounds.x,0.))/bounds.yz-1.,0.,1.);
 }`,
  fragmentShader: `varying vec3 local;
 void main(){
   if(local.z>0.&&(length(local.xy)<.37||length(local.xy)>.99))discard;
   gl_FragColor=vec4(1.);
 }`,
})
const hulls = new T.InstancedInterleavedBuffer(new Float32Array(128 * 8), 8)
mask.geometry.setAttribute('footprint', new T.InterleavedBufferAttribute(hulls, 4, 0))
mask.geometry.setAttribute('pose', new T.InterleavedBufferAttribute(hulls, 4, 4))

// Cache the eight air layers as two RGBA tiles and the unoccluded
// surface flux as a third. Refraction has zero reach at the interface,
// so every lamp there has exactly the same occlusion and focus factor.
// The linear derivative stencil commutes with filtering. Keep a one-cell
// halo at clamped edges. Only its output is rounded, never the solver.
const gradient = rectTarget()
export const derivatives = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: field,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:
      sampleField +
      `
  void main(){
    vec2 uv=(gl_FragCoord.xy-1.)/vec2(textureSize(heights,0));
    float lap;
    vec2 normal=longSlope(uv,lap);
    gl_FragColor=vec4(normal,lap,0.);
  }`,
  }),
)
derivatives.frustumCulled = false
// Keep the two lattices separate. Interpolating a finite difference
// commutes with differencing the interpolant only at the original pitch.
// The rim is one cell wide because the stencil has radius one.
const micro = new T.WebGLRenderTarget(1, 1, {
  format: T.RGFormat,
  type: T.HalfFloatType,
  depthBuffer: false,
})
export const microSlope = new T.Mesh(
  derivatives.geometry,
  new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: field,
    vertexShader: derivatives.material.vertexShader,
    fragmentShader:
      sampleField +
      `
  void main(){
    vec2 uv=(gl_FragCoord.xy-1.)/vec2(textureSize(ripples,0));
    gl_FragColor=vec4(shortSlope(uv),0.,1.);
  }`,
  }),
)
microSlope.frustumCulled = false
const shafts = batch({
  uniforms: {
    ...field,
    airStep: lighting.airStep,
    bounds: lighting.bounds,
    occluders: { value: cover.texture },
    gradient: { value: gradient.texture },
    wavelets: { value: micro.texture },
    movingBank,
    seconds,
  },
  transparent: true,
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneFactor,
  vertexShader: `
 attribute vec4 source,axisSlice;
 attribute vec4 panel;
 #ifdef DIRECT_ATLAS
 flat varying int slotId;
 #endif
 uniform vec3 bounds;
 uniform bool movingBank;
 uniform float seconds,airStep;
 varying vec2 tile,local,foot,beam,right;
 varying float spread,power;
 ${bankShader}
 void main(){
   #ifdef DIRECT_ATLAS
   int index=gl_InstanceID%9;
   float layer=index==8?0.:float(12+index);
   #else
   float layer=float(1+gl_InstanceID%11);
   #endif
   bool above=layer>=12.;
   float altitude=max(0.,layer-12.)*airStep;
   float depth=above?0.:2.*(exp(layer*.45)-1.);
   vec2 center=vec2(bounds.x+bounds.y*.5,bounds.z*.5);
   vec2 size=bounds.yz+depth*.83;
   vec2 direction=axisSlice.xz*mix(.39,.63,step(.5,source.y));
   float air=max(.1,source.y-altitude);
   vec2 entry=source.xz+direction*air*1.45;
   vec2 width=panel.xy;
   vec2 initial=width*.48+.36+min(1.35,air*.12);
   // Diffusers at the waterline illuminate a broad fan along the tile.
   initial+=vec2(.72,.86)*(1.-smoothstep(.3,1.3,air))*step(.65,length(axisSlice.xz));
   vec2 radius=initial+depth*.065;
   local=position.xy*(above?4.6:7.6);
   right=panel.zw;
   mat2 orientation=mat2(right,-right.y,right.x);
   vec2 q=entry+direction*depth+orientation*(local*radius);
   foot=entry+orientation*(local*initial);
   beam=direction;
   spread=above?-1.:depth;
   float dim=movingBank?strength(source.z,seconds):1.;
   power=dim*source.w/(55.+3.*air*air+12.*initial.x*initial.y);
   if(source.y<1. && length(axisSlice.xz)>.65)power*=1.62;
   power*=pow(initial.x*initial.y/(radius.x*radius.y),.42);
   if(above)power*=1.-smoothstep(source.y,source.y+.18,altitude);
   // Do not rasterize extinguished air layers, especially low ladder lamps.
   if(power==0.){gl_Position=vec4(2.,2.,2.,1.);return;}
   tile=(q-center)/size+.5;
   #ifdef DIRECT_ATLAS
   slotId=index;
   vec2 slot=vec2(float(index/4),axisSlice.w);
   gl_Position=vec4((slot+tile)*vec2(2./3.,1.)-1.,tile.x*2.-1.,1.);
   #else
   vec2 slot=vec2(mod(layer,4.),floor(layer*.25));
   // Clip horizontal spill into adjacent slices before fragment shading.
   gl_Position=vec4((slot+tile)*vec2(.5)-1.,tile.x*2.-1.,1.);
   #endif
 }`,
  fragmentShader:
    sampleField +
    `
 uniform sampler2D occluders,gradient,wavelets;

 uniform vec3 bounds;
 varying vec2 tile,local,foot,beam,right;
 varying float spread,power;
 void main(){
   if(any(lessThan(tile,vec2(0.)))||any(greaterThan(tile,vec2(1.))))discard;
   vec2 uv=(foot-vec2(bounds.x,0.))/bounds.yz;
   vec2 st=(foot-vec2(extent.x,0.))/extent.yz;
   vec2 dims=vec2(textureSize(gradient,0)),fine=vec2(textureSize(wavelets,0));
   vec3 g=texture2D(gradient,(st*(dims-2.)+1.)/dims).xyz;
   float lap=g.z;
   vec2 normal=g.xy+texture2D(wavelets,(st*(fine-2.)+1.)/fine).xy;
   normal=(normal*vec2(1.,-1.))*mat2(right,-right.y,right.x);
   vec2 bent=local-normal*min(1.4,spread*.17);
   float block=textureLod(occluders,uv,min(4.,log2(1.+spread*.29))).r;
   // A diffuser has a wide shoulder as well as its central beam. Put
   // 32% of its flux into a 2x wider lobe. Normalize by footprint area
   // so the corners receive light without increasing emitted power.
   float r2=dot(bent,bent);
   float direct=.68*exp(-1.52*r2);
   float wide=(.32/4.)*exp((-.38)*r2)*(1.-smoothstep(10.,14.44,r2));
   float energy=power*(direct+wide)*(1.-.89*block);

   float focus=clamp(1.-lap*min(11.,1.+spread)*.13/dot(stepSize,stepSize),.18,3.);
   gl_FragColor=energy*vec4(1.,beam,focus);
 }`,
})
export const fixed = batch({
  uniforms: shafts.material.uniforms,
  defines: { DIRECT_ATLAS: 1 },
  transparent: true,
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneFactor,
  vertexShader: shafts.material.vertexShader,
  fragmentShader: `
 flat varying int slotId;
 varying vec2 local,tile,beam;
 varying float power;
 void main(){
   if(any(lessThan(tile,vec2(0.)))||any(greaterThan(tile,vec2(1.))))discard;
   float r2=dot(local,local);
   float core=exp(-1.52*r2);
   if(slotId==8){
     float wide=.08*exp(-.38*r2)*(1.-smoothstep(10.,14.44,r2));
     gl_FragColor=power*(.68*core+wide)*vec4(1.,beam,1.);
   }else{
     vec4 lane=vec4(0.);
     lane[slotId%4]=power*core;
     gl_FragColor=lane;
   }
 }`,
})
export const interfaceLight = new T.InstancedMesh(
  derivatives.geometry,
  new T.ShaderMaterial({
    uniforms: { ...shafts.material.uniforms, roomAir: { value: direct.texture } },
    depthTest: false,
    depthWrite: false,
    vertexShader: `
 varying vec2 uv0;
 void main(){
    uv0=uv;
    vec2 slot=gl_InstanceID==0?vec2(0.):vec2(float(gl_InstanceID-1),3.);
    gl_Position=vec4((uv+slot)*.5-1.,0.,1.);
 }`,
    fragmentShader: `
 uniform vec3 bounds,extent;
 uniform vec2 stepSize;
 uniform sampler2D gradient,occluders,roomAir;
 varying vec2 uv0;
 void main(){
    ivec2 px=ivec2(gl_FragCoord.xy),sz=textureSize(roomAir,0);
    int h=sz.y/2;
    if(px.y>=3*h){
      gl_FragColor=texelFetch(roomAir,px-ivec2(0,3*h),0)+texelFetch(roomAir,px-ivec2(0,2*h),0);
      return;
    }
    vec2 st=(uv0*bounds.yz+vec2(bounds.x-extent.x,0.))/extent.yz;
    vec2 dims=vec2(textureSize(gradient,0));
    float lap=texture2D(gradient,(st*(dims-2.)+1.)/dims).z;
    float focus=clamp(1.-lap*.13/dot(stepSize,stepSize),.18,3.);
    px.x+=sz.x*2/3;
    vec4 l=texelFetch(roomAir,px,0)+texelFetch(roomAir,px+ivec2(0,h),0);
    gl_FragColor=l*(1.-.89*textureLod(occluders,uv0,0.).r)*vec4(1.,1.,1.,focus);
 }`,
  }),
  3,
)
interfaceLight.frustumCulled = false
cover.texture.generateMipmaps = true
cover.texture.minFilter = T.LinearMipmapLinearFilter

export const incident = `
 uniform sampler2D volume;
 uniform float airStep;
 uniform vec3 bounds;
 vec4 sliceAt(vec2 xz,float i){
   float depth=2.*(exp(i*.45)-1.);
   vec2 st=(xz-vec2(bounds.x+bounds.y*.5,bounds.z*.5))/(bounds.yz+depth*.83)+.5;
   vec2 fade=smoothstep(vec2(0.),vec2(.038),.5-abs(st-.5));
   vec2 slot=vec2(mod(i,4.),floor(i*.25));
   vec2 inset=vec2(2.)/vec2(textureSize(volume,0));
   return textureLod(volume,(slot+clamp(st,inset,1.-inset))*.25,0.)*fade.x*fade.y;
 }
 vec4 incidentAt(vec3 point){
   float layer=min(10.999,log(1.+max(0.,-point.y)*.5)/.45);
   vec2 q=vec2(point.x,-point.z);
   return mix(sliceAt(q,floor(layer)),sliceAt(q,ceil(layer)),fract(layer));
 }
`
export { mask, shafts }
// Number of depth slices actually rasterized, including the interface.
export function litSlices() {
  return Math.round((16 * flux.scissor.w) / flux.height)
}
export function setCluster(scene, tier) {
  const count = tier.shadows > 35 ? 8 : tier.shadows > 20 ? 5 : 3
  while (cluster.length < count) {
    const lamp = new T.RectAreaLight()
    lamp.layers.enable(3)
    scene.add(lamp)
    cluster.push(lamp)
  }
  while (cluster.length > count) scene.remove(cluster.pop())
  return count
}
export function illuminate(renderer, scene, camera, tier, time) {
  const count = setCluster(scene, tier)
  // The twelve underwater slices depend on real-time slope and curvature.
  // A/B changes only the mobile-row invalidation, like an unsettled tray.
  let changed = experiment?.feature === 'cache' && experiment.alternate
  const dataBuffer = shafts.geometry.attributes.source.data
  if (movingBank.value) {
    const a = dataBuffer.array
    for (let i = 0; i < a.length; i += stride) {
      const shift = a[i + 2] / 4.5
      if (bankActive(time + shift) || bankActive(seconds.value + shift)) {
        changed = true
        break
      }
    }
  }
  if (mounts.length) {
    const data = dataBuffer
    let moved = false
    for (const { deck: b, position: p, rest: r, start } of mounts) {
      p.set(
        r.x + b.x - b.x0,
        r.y + b.y - b.top + b.roll * (r.x - b.x0) + b.tilt * (r.z + b.s0),
        r.z + b.s0 - b.s,
      )
      if (
        data.array[start] === Math.fround(p.x) &&
        data.array[start + 1] === Math.fround(p.y) &&
        data.array[start + 2] === Math.fround(-p.z)
      )
        continue
      moved = true
      data.array[start] = p.x
      data.array[start + 1] = p.y
      data.array[start + 2] = -p.z
    }
    if (moved) {
      changed = true
      data.needsUpdate = true
      fixed.geometry.attributes.source.data.needsUpdate = true
    }
  }
  for (const l of lamps) l.distance = l.position.distanceTo(camera.position)
  lamps.sort((a, b) => a.distance - b.distance)
  const limit = lamps[count]?.distance ?? 100
  const words = lighting.cells.value
  words.fill(0)
  cluster.forEach((o, i) => {
    const l = lamps[i]
    if (!l) {
      o.intensity = 0
      return
    }
    o.position.copy(l.position)
    o.quaternion.copy(l.quaternion)
    o.color.copy(l.color)
    o.width = l.width
    o.height = l.height
    const phase = (time - l.position.z / 4.5) % 18
    const dim = movingBank.value
      ? 1 -
        0.87 *
          T.MathUtils.smoothstep(phase, 11.9, 12.5) *
          (1 - T.MathUtils.smoothstep(phase, 15, 16.3))
      : 1
    o.intensity =
      (0.068 * l.power * dim * T.MathUtils.smoothstep(limit - l.distance, 0, 1.6)) /
      (l.width * l.height)
    if (o.intensity > 0) {
      const d = lighting.bounds.value
      binLight(words, i, o.position, l.normal, d.y, d.z, d.x)
    }
  })
  // Keep reflected rectangles on the cornea in hall space.
  lighting.eyeshine.value.forEach((light, i) => {
    const panel = cluster[i]
    if (!panel) {
      light.w = 0
      return
    }
    const { x, y, z } = panel.position
    light.set(x, y, z, panel.intensity)
    lighting.lampX.value[i].set(panel.width * 0.5, 0, 0).applyQuaternion(panel.quaternion)
    lighting.lampY.value[i].set(0, panel.height * 0.5, 0).applyQuaternion(panel.quaternion)
  })
  const { y: w, z: l } = lighting.bounds.value
  const res = tier.grid * 0.5,
    rows = Math.min(Math.floor(renderer.capabilities.maxTextureSize / 5), Math.ceil((res * l) / w))
  let dirty = lastCount !== blocks.length || cover.width !== res * 2 || cover.height !== rows * 2
  lastCount = blocks.length
  cover.setSize(res * 2, rows * 2)
  // setSize resets the scissor even at unchanged dimensions. Preserve
  // the last illuminated extent for repeat renders of a simulation tick.
  if (flux.width !== res * 4 || flux.height !== rows * 4) {
    rebuild = true
    flux.setSize(res * 4, rows * 4)
  }
  direct.setSize(res * 3, rows * 2)
  seconds.value = time
  mask.geometry.instanceCount = blocks.length
  const data = hulls.array
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i],
      k = i * 8,
      a = b.angle || 0
    if (
      data[k] !== Math.fround(b.x) ||
      data[k + 1] !== Math.fround(b.s) ||
      data[k + 2] !== Math.fround(b.w) ||
      data[k + 3] !== Math.fround(b.l) ||
      data[k + 4] !== Math.fround(Math.cos(a)) ||
      data[k + 5] !== Math.fround(Math.sin(a)) ||
      data[k + 6] !== +(b.type === 'ring')
    ) {
      dirty = true
      data[k] = b.x
      data[k + 1] = b.s
      data[k + 2] = b.w
      data[k + 3] = b.l
      data[k + 4] = Math.cos(a)
      data[k + 5] = Math.sin(a)
      data[k + 6] = +(b.type === 'ring')
    }
  }
  const color = renderer.getClearColor(clearColor),
    alpha = renderer.getClearAlpha()
  renderer.setClearColor(0, 0)
  if (dirty) {
    hulls.needsUpdate = true
    renderer.setRenderTarget(cover)
    renderer.render(mask, eye)
  }
  // Repeated renders of one simulation tick share even the submerged
  // slices. The changing row holds the complete bank of mobile emitters.
  // Layers 0..7 cover 0..44.7 m. From above water the scattering
  // integral stops at 20 m and even the two-way return at layer 7
  // is below one output code. Restore the full stack on submersion.
  const wetRows = camera.position.y > 0 ? 2 : 3
  const relight =
    rebuild ||
    dirty ||
    lastSurface !== surfaceRevision ||
    changed ||
    flux.scissor.w !== rows * wetRows
  if (!relight) {
    renderer.setClearColor(color, alpha)
    return
  }
  if (rebuild || changed) {
    direct.scissorTest = !rebuild
    direct.scissor.set(0, rows, res * 3, rows)
    renderer.setRenderTarget(direct)
    renderer.render(fixed, eye)
  }
  if (rebuild || lastSurface !== surfaceRevision) {
    const { width, height } = field.heights.value.image
    gradient.setSize(width + 2, height + 2)
    renderer.setRenderTarget(gradient)
    renderer.render(derivatives, eye)
    const fine = field.ripples.value.image
    micro.setSize(fine.width + 2, fine.height + 2)
    renderer.setRenderTarget(micro)
    renderer.render(microSlope, eye)
  }
  lastSurface = surfaceRevision
  // Keep the air tiles alongside the submerged volume. The room
  // materials already use all sixteen WebGL2 fragment samplers.
  interfaceLight.count = rebuild || changed ? 3 : 1
  const block = experiment?.sample()
  if (block) {
    block.atlas++
    if (interfaceLight.count === 3) block.direct++
    if (!experiment.atlasInfo)
      experiment.atlasInfo = `Atlas ${res}x${rows} per slice, ${dataBuffer.array.length / stride} lights, ${mounts.length} mounted`
  }
  flux.scissorTest = true
  flux.scissor.set(0, 0, res * 4, rows * wetRows)
  renderer.setRenderTarget(flux)
  renderer.render(shafts, eye)
  renderer.setScissorTest(false)
  renderer.autoClear = false
  renderer.render(interfaceLight, eye)
  renderer.autoClear = true
  rebuild = false
  renderer.setRenderTarget(null)
  renderer.setClearColor(color, alpha)
}
