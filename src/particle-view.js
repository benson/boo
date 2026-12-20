import { retireDepth } from './tiles.js'
import * as T from 'three'

// Reconstruct only the free boundary. The final pass shares the very
// same water fragment shader and fixture, ocean and reflection buffers.
const target = (depthBuffer = false) =>
  new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer })
const front = target(true),
  thickness = new T.WebGLRenderTarget(1, 1, {
    format: T.RedFormat,
    type: T.HalfFloatType,
    depthBuffer: false,
  }),
  fluid = target(),
  backdrop = target()
const origins = { value: Array.from({ length: 4 }, () => new T.Vector3()) }
const params = { value: new T.Vector3() }
function splat(add) {
  return new T.ShaderMaterial({
    depthTest: !add,
    depthWrite: !add,
    transparent: add,
    blending: add ? T.AdditiveBlending : T.NoBlending,
    uniforms: { origins, params },
    vertexShader: `
   attribute vec4 parcel;
   uniform vec3 params,origins[4];
   varying vec4 ball;
   void main(){
     if(parcel.w==0.){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
     vec3 p=(origins[gl_VertexID/int(params.x)]+parcel.xyz)*vec3(1.,1.,-1.);
     vec4 center=viewMatrix*vec4(p,1.);
     gl_Position=projectionMatrix*center;
     // An isolated drop occupies its actual spherical volume.
     // Expand the support only where neighbours form a sheet.
     float bits=1024.*(parcel.w-1.);
     float scale=mix(.62035,1.12,mod(bits,16.)/15.);
     float radius=params.y*scale;
     gl_PointSize=clamp(radius*projectionMatrix[1][1]*params.z/max(.035,-center.z),1.,180.);
     ball=vec4(-center.z,radius,floor(bits/16.)/63.,.477465/(scale*scale*scale));
   }`,
    fragmentShader: `
   varying vec4 ball;
   void main(){
     vec2 q=gl_PointCoord*2.-1.;
     float r=1.-dot(q,q);
     if(r<=0.)discard;
     float dz=ball.y*sqrt(r);
     ${
       add
         ? `// Normalize the integral of each reconstruction kernel to
     // the rest volume of one parcel, independent of support.
     gl_FragColor=vec4(ball.w*dz,0.,0.,1.);`
         : `
     float z=max(.035,ball.x-dz);
     gl_FragDepth=(1.-.035/z)/.9999;
     gl_FragColor=vec4(z,ball.z,0.,1.);`
     }
   }`,
  })
}
const depth = splat(false),
  sum = splat(true)
const points = new T.Points(new T.BufferGeometry(), depth)
points.frustumCulled = false
const vertexShader = 'void main(){gl_Position=vec4(position.xy,0.,1.);}'
const plane = new T.PlaneGeometry(2, 2)
const blur = new T.Mesh(
  plane,
  new T.ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    uniforms: { params, depthMap: { value: front.texture }, path: { value: thickness.texture } },
    fragmentShader: `
 uniform vec3 params;
 uniform sampler2D depthMap,path;
 void main(){
   vec2 stepSize=1./vec2(textureSize(depthMap,0));
   vec2 uv=gl_FragCoord.xy*stepSize;
   vec4 a=texture2D(depthMap,uv);
   if(a.a<.5){gl_FragColor=vec4(0.);return;}
   vec3 value=vec3(0.);
   float w=0.;
   for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){
     // Physical filter radius follows the projection of the MLS kernel.
     float radius=clamp(params.y*params.z*.29/a.r,1.,6.);
     vec2 t=uv+vec2(i,j)*stepSize*radius;
     vec4 q=texture2D(depthMap,t);
     float dz=(q.r-a.r)/(.0001+params.y*2.4);
     float k=q.a*exp(-.29*float(i*i+j*j)-dz*dz);
     value+=k*vec3(q.rg,texture2D(path,t).r);
     w+=k;
   }
   gl_FragColor=vec4(value/w,1.);
 }`,
  }),
)
blur.frustumCulled = false
let material, previous, version
const planes = new T.Frustum(),
  projection = new T.Matrix4(),
  bounds = new T.Box3()
const color = new T.Color()
export function fluidMaterial(camera, water) {
  if (!material) {
    material = new T.ShaderMaterial({
      defines: { PARTICLE_PHASE: 1 },
      vertexShader,
      fragmentShader: water.fragmentShader,
      uniforms: {
        ...water.uniforms,
        fluid: { value: fluid.texture },
        backdrop: { value: backdrop.texture },
        inverseLens: { value: camera.projectionMatrixInverse },
      },
      transparent: true,
      blending: T.CustomBlending,
      blendSrc: T.SrcAlphaFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      blendSrcAlpha: T.ZeroFactor,
      blendDstAlpha: T.OneFactor,
    })
  }
  return material
}
function bindParticles(m) {
  if (previous !== m) {
    previous = m
    version = -1
    points.geometry.dispose()
    points.geometry = new T.BufferGeometry()
    points.geometry.setAttribute(
      'parcel',
      new T.Float16BufferAttribute(m.points, 4).setUsage(T.DynamicDrawUsage),
    )
  }
}
export function prepareFluid(renderer, sea, size) {
  const w = Math.ceil(size.x * 0.6),
    h = Math.ceil(size.y * 0.6)
  backdrop.setSize(size.x, size.y)
  renderer.initRenderTarget(backdrop)
  for (const rt of [front, thickness, fluid]) {
    rt.setSize(w, h)
    renderer.initRenderTarget(rt)
  }
  if (!sea?.zones) return
  bindParticles(sea.zones)
  points.geometry.setDrawRange(0, 1)
  params.value.set(1, 0.04, h)
  points.material = depth
  renderer.setRenderTarget(front)
  renderer.render(points, new T.Camera())
  points.material = sum
  renderer.setRenderTarget(thickness)
  renderer.render(points, new T.Camera())
  renderer.setRenderTarget(null)
  version = -1
}
export function drawFluid(renderer, camera, hdr, sea, water) {
  const m = sea.zones
  if (!m?.visible) return
  const { dx } = m.config
  // The ledger still runs for hidden parcels. Only the image can be culled.
  planes.setFromProjectionMatrix(
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  const extent = dx * 48
  if (
    !m.origins.some((o) => {
      bounds.min.set(o.x - dx, o.y - dx, -o.s - extent)
      bounds.max.set(o.x + extent, o.y + extent, -o.s + dx)
      return planes.intersectsBox(bounds)
    })
  )
    return
  fluidMaterial(camera, water)
  material.uniforms.inverseLens.value = camera.projectionMatrixInverse
  bindParticles(m)
  if (version !== m.version) {
    const attr = points.geometry.attributes.parcel
    attr.array.set(m.points.subarray(0, m.drawCount * 4))
    attr.addUpdateRange(0, m.drawCount * 4)
    attr.needsUpdate = true
    points.geometry.setDrawRange(0, m.drawCount)
    version = m.version
  }
  m.origins.forEach((o, i) => origins.value[i].set(o.x, o.y, o.s))
  const w = Math.ceil(hdr.width * 0.6),
    h = Math.ceil(hdr.height * 0.6)
  params.value.set(m.drawCount / m.renderZones, 0.5 * dx, h)
  const alpha = renderer.getClearAlpha(),
    clear = renderer.autoClear
  renderer.getClearColor(color)
  renderer.setRenderTarget(null)
  backdrop.setSize(hdr.width, hdr.height)
  renderer.initRenderTarget(backdrop)
  renderer.copyTextureToTexture(hdr.texture, backdrop.texture)
  renderer.setClearColor(0, 0)
  for (const rt of [front, thickness, fluid]) rt.setSize(w, h)
  points.material = depth
  renderer.setRenderTarget(front)
  renderer.render(points, camera)
  retireDepth(renderer)
  points.material = sum
  renderer.setRenderTarget(thickness)
  renderer.render(points, camera)
  renderer.setRenderTarget(fluid)
  const filter = blur.material
  renderer.render(blur, camera)
  renderer.setClearColor(color, alpha)
  renderer.autoClear = false
  renderer.setRenderTarget(hdr)
  blur.material = material
  renderer.render(blur, camera)
  blur.material = filter
  renderer.autoClear = clear
}

export function particlePasses(camera, water) {
  const g = new T.BufferGeometry()
  g.setAttribute('parcel', new T.Float16BufferAttribute(new Uint16Array(4), 4))
  return {
    depth: new T.Points(g, depth),
    sum: new T.Points(g, sum),
    blur,
    composite: new T.Mesh(plane, fluidMaterial(camera, water)),
  }
}
