import { lighting, incident } from './lighting.js'
import * as T from 'three'
import { hideTexture } from './ocean.js'
import { uniforms } from './turnstiles.js'

// The same ring indices stay on the same tissue throughout the curl.
// Parallel transport avoids the Frenet flip at an inflection.
const rings = 64,
  sides = 64
const geo = new T.BufferGeometry()
function attribute(name, n) {
  const a = new T.BufferAttribute(new Float32Array(n * rings * sides), n)
  geo.setAttribute(name, a)
  return a
}
const vertices = attribute('position', 3),
  uv = attribute('uv', 2),
  damp = attribute('film', 1)
const triangles = []
for (let i = 0; i < rings; i++)
  for (let j = 0; j < sides; j++) {
    const a = i * sides + j,
      b = i * sides + ((j + 1) % sides)
    uv.setXY(a, j / sides, i / (rings - 1))
    if (i > 0) triangles.push(a - sides, b - sides, a, a, b - sides, b)
  }
geo.setIndex(triangles)
const material = new T.MeshPhysicalMaterial({
  side: T.DoubleSide,
  clearcoat: 0.82,
  clearcoatRoughness: 0.13,
})
material.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, lighting)
  shader.uniforms.dermis = hideTexture
  shader.vertexShader =
    'attribute float film;varying vec3 tissue;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
    tissue=vec3(uv,film);`,
    )
  shader.fragmentShader =
    incident +
    'uniform sampler2D dermis; varying vec3 tissue;\n' +
    shader.fragmentShader
      .replace(
        '#include <opaque_fragment>',
        `
    vec3 point=cameraPosition-(vViewPosition*mat3(viewMatrix));
    float flux=incidentAt(point).r;
    float bounce=flux/(flux+.28);
    outgoingLight+=diffuseColor.rgb*.73*bounce;
    #include <opaque_fragment>
    gl_FragColor.a=0.;`,
      )
      .replace(
        '#include <color_fragment>',
        `
      vec2 st=tissue.xy*vec2(1.,3.);
      float fault=texture2D(dermis,st+vec2(.2,.17)).a;
      vec4 plate=texture2D(dermis,st*vec2(3.,2.7)+.13*fault);
      float crust=texture2D(dermis,st*12.+plate.a*.15).a;
      float split=abs(fault+.065*plate.a-.48);
      float scar=1.-smoothstep(.002,.016,split);
      float salt=smoothstep(.495,.70,.45*plate.a+.29*fault+.26*crust);
      vec3 hide=mix(vec3(.026,.042,.041),vec3(.174,.163,.123),clamp(plate.a*.87+fault*.5-.29,0.,1.));
      hide=mix(hide,vec3(.42,.406,.29)*(.48+crust),salt);
      hide+=vec3(.069,.056,.044)*exp(-94.*abs(split-.026));
      diffuseColor.rgb=hide*(1.-.84*scar);
    `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor=mix(.57,.19,tissue.z)+.22*salt;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `
      vec3 du=dFdx(-vViewPosition),dv=dFdy(-vViewPosition);
      vec2 k=dFdx(st),l=dFdy(st);
      mat3 basis=mat3(normalize(du*l.y-dv*k.y),normalize(dv*k.x-du*l.x),normal);
      normal=normalize(normal+.48*basis*vec3(plate.rg-.5,0.)*(.65+crust));
    `,
      )
}
const limb = new T.Mesh(geo, material)
limb.frustumCulled = false
// Use the room's captured radiance on the thin water-air interface.
// Successive parcels from one groove form a sheet while still touching.
const running = new T.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: T.DoubleSide,
  uniforms: { hall: { value: null } },
  vertexShader: `
    varying vec3 point,N;
    void main(){
      point=(instanceMatrix*vec4(position,1.)).xyz;
      N=normalize(normal*inverse(mat3(instanceMatrix)));
      gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
    }`,
  fragmentShader: `
    varying vec3 point,N;
    uniform samplerCube hall;
    void main(){
      vec3 v=normalize(cameraPosition-point), n=normalize(N);
      if(dot(v,n)<0.)discard;
      float F=.0204+.9796*pow(1.-clamp(dot(v,n),0.,1.),5.);
      vec3 reflected=textureCube(hall,reflect(-v,n)).rgb;
      vec3 through=textureCube(hall,refract(-v,n,.75)).rgb;
      gl_FragColor=vec4(mix(through,reflected,F),.23+.72*F);
    }`,
})
const cascade = new T.InstancedMesh(new T.SphereGeometry(1, 8, 5), running, 700)
cascade.frustumCulled = false
const tail = []
const v = new T.Vector3(),
  tangent = new T.Vector3(),
  a = new T.Vector3(),
  b = new T.Vector3()
const transform = new T.Object3D(),
  up = new T.Vector3(0, 1, 0)
export function showArm(scene, g) {
  uniforms.grasping.value = limb.visible = cascade.visible = !!g?.joints.length
  if (!limb.visible) return
  if (!limb.parent) scene.add(limb, cascade)
  a.set(g.ds, 0, g.dx)
  for (let i = 0; i < rings; i++) {
    const q = g.joints[i],
      lo = g.joints[Math.max(0, i - 1)],
      hi = g.joints[Math.min(rings - 1, i + 1)]
    tangent.set(hi.x - lo.x, hi.y - lo.y, lo.s - hi.s).normalize()
    a.addScaledVector(tangent, -a.dot(tangent)).normalize()
    b.crossVectors(tangent, a)
    if (i % 4 === 2) uniforms.claw.value[i >> 2].set(q.x, q.y, -q.s, q.r)
    for (let j = 0; j < sides; j++) {
      const f = (j * 2 * Math.PI) / sides
      const seam = Math.sin(3 * f - 0.24 * i + 0.29 * Math.sin(7 * f + 0.08 * i))
      const ridge = 0.084 * Math.cos(5 * f + 0.13 * i) + 0.04 * Math.sin(11 * f - 0.17 * i)
      const cut = 0.105 * Math.exp(-62 * seam * seam)
      const r = q.r * (1 + ridge - cut + 0.016 * Math.cos(0.93 * i + 4 * seam))
      v.set(q.x, q.y, -q.s)
        .addScaledVector(a, r * Math.cos(f))
        .addScaledVector(b, r * Math.sin(f))
      vertices.setXYZ(i * sides + j, v.x, v.y, v.z)
      damp.setX(i * sides + j, q.film)
    }
  }
  vertices.needsUpdate = damp.needsUpdate = true
  geo.computeVertexNormals()
  running.uniforms.hall.value = scene.environment
  tail.length = 0
  cascade.count = g.rain.length
  for (let i = 0; i < g.rain.length; i++) {
    const q = g.rain[i]
    const prev = tail[q.source]
    tail[q.source] = q
    transform.position.set(q.x, q.y, -q.s)
    v.set(q.vx, q.vy, -q.vs)
    let length = q.r + v.length() * 0.006
    let width = q.r
    if (prev && q.age < 0.32 && prev.age - q.age < 0.021) {
      v.set(prev.x - q.x, prev.y - q.y, q.s - prev.s)
      length = q.r + v.length() * 0.68
      width *= 1 + 5 * (1 - q.age / 0.32)
      transform.position.addScaledVector(v, 0.5)
    }
    transform.quaternion.setFromUnitVectors(up, v.normalize())
    transform.scale.set(width, length, q.r)
    transform.updateMatrix()
    cascade.setMatrixAt(i, transform.matrix)
  }
  cascade.instanceMatrix.needsUpdate = true
}

export const limbPasses = [limb, cascade]
