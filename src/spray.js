import { transport } from './optics.js'
import { incident, lighting } from './lighting.js'
import * as T from 'three'
import { field, sampleField } from './surface.js'

// Each impact launches one expanding, perforated curtain and a fan of
// ballistic droplets. The GPU evaluates their trajectories at display time.
const capacity = 64,
  groupSize = 12,
  drops = groupSize * 9
const events = new Float32Array(capacity * 8)
// Reconstruct the curtain between the very same ballistic trajectories
// used for re-entry, without a separate animated sheet profile.
const jets = new T.DataTexture(
  new Float32Array(capacity * 9 * 4),
  9,
  capacity,
  T.RGBAFormat,
  T.FloatType,
)
const clock = { value: 0 }
const resolution = { value: new T.Vector2() }
const backdrop = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
const fans = new T.BufferAttribute(new Float32Array(capacity * drops * 4), 4).setUsage(
  T.DynamicDrawUsage,
)
const common = `
 uniform float seconds;
 attribute vec4 launch;
 attribute vec4 impulse;
 varying vec3 point;
 varying float alpha;
 varying vec2 v;
 float rand(float n){return fract(sin(n*31.9+impulse.w)*43758.545);}
 void main(){
  float t=seconds-launch.w;
  if(t<0.||t>1.25||impulse.z<.4){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  vec2 axis=impulse.xy;
  bool radial=length(axis)<.1;
  float power=min(1.,impulse.z*.38);
  vec3 p=launch.xyz;
`
const flight = `
  float height=t*(speed-4.905*t);
  p.xz+=dir*(.064+t*spread);
  p.y+=height;
  #ifdef SHEET
    float level=elevation(basinUV(p));
    if(p.y<level)alpha=0.;
    p.y=mix(level-.008,p.y,f);
  #else
    if(p.y<elevation(basinUV(p)))alpha=0.;
  #endif
  point=p;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  gl_Position=projectionMatrix*mv;
`

function plume(sheet) {
  const geometry = sheet
    ? new T.InstancedBufferGeometry().copy(new T.PlaneGeometry(1, 1, 112, 10))
    : new T.BufferGeometry()
  const count = sheet ? capacity : capacity * drops
  if (sheet) geometry.instanceCount = capacity
  else {
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) positions[3 * i] = (i % drops) + 1
    geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  }
  if (!sheet) geometry.setAttribute('fan', fans)
  const data = sheet ? events : new Float32Array(count * 8)
  const array = sheet ? new T.InstancedInterleavedBuffer(data, 8) : new T.InterleavedBuffer(data, 8)
  array.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('launch', new T.InterleavedBufferAttribute(array, 4, 0))
  geometry.setAttribute('impulse', new T.InterleavedBufferAttribute(array, 4, 4))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    // Preserve the creature coverage channel for the gaze probe.
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
    uniforms: {
      ...field,
      ...lighting,
      jets: { value: jets },
      seconds: clock,
      resolution,
      behind: { value: backdrop.texture },
    },
    vertexShader:
      (sheet ? '#define SHEET\nuniform sampler2D jets;\n' : '') +
      sampleField +
      'uniform vec2 resolution; attribute vec4 fan;\n' +
      common +
      (sheet
        ? `
   v=uv;
   float u=uv.x;
   float f=uv.y;
   float k=u*(radial?9.:8.);
   int i=int(k);
   vec4 left=texelFetch(jets,ivec2(i%9,gl_InstanceID),0);
   vec4 right=texelFetch(jets,ivec2((i+1)%9,gl_InstanceID),0);
   vec4 before=texelFetch(jets,ivec2(radial?(i+8)%9:max(0,i-1),gl_InstanceID),0);
   vec4 after=texelFetch(jets,ivec2(radial?(i+2)%9:min(8,i+2),gl_InstanceID),0);
   // The coherent film is slower than the detached tips. A cubic
   // B-spline across the fan avoids straight facets between droplets.
   float b=fract(k),a=1.-b;
   vec4 jet=(before*a*a*a+left*(4.-6.*b*b+3.*b*b*b)+right*(4.-6.*a*a+3.*a*a*a)+after*b*b*b)/6.;
   float speed=jet.z*.74;
   float spread=jet.w*(.55+.45*f*f);
   vec2 dir=normalize(jet.xy);
   alpha=power*smoothstep(0.,.052,t*speed)*(1.-smoothstep(.33,.88,t*4.905/speed));
  ` +
          flight +
          `}`
        : `
   float seed=position.x;
   float jitter=mod(seed-1.,${groupSize}.)==0.?0.:1.;
   float angle=(rand(seed)-.5)*(radial?.72:.18)*jitter;
   vec2 dir=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*fan.xy;
   float speed=fan.z*(1.+(rand(seed+62.)-.5)*.21*jitter);
   float spread=fan.w*(1.+(rand(seed+122.)-.5)*.49*jitter);
   alpha=.88*smoothstep(0.,.065,t)*(1.-smoothstep(1.04,1.25,t));
   v=vec2(rand(seed+132.),0.);
  ` +
          flight +
          `
   gl_PointSize=clamp(resolution.y*(.002+.009*v.x)/max(.15,-mv.z),1.,11.);
  }`),
    fragmentShader:
      incident +
      transport +
      `varying float alpha; varying vec2 v;
    varying vec3 point;
    uniform sampler2D behind;
    uniform vec2 resolution;
  void main(){
    vec4 light=incidentAt(vec3(point.x,0.,point.z));
    float energy=light.r/(.24+light.r);
    vec3 toward=normalize(vec3(-light.g,max(.001,light.r),light.b));
    vec3 view=normalize(cameraPosition-point);
    vec3 halfAngle=normalize(view+toward);` +
      (sheet
        ? `
   // A stretching film thins and perforates toward its free edge.
   vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
   // Infer sheet area per unit of emitted material from the two
   // Jacobians. A stretched film transmits more light and ruptures.
   vec2 a=dFdx(v),b=dFdy(v);
   float area=length(cross(dFdx(point),dFdy(point)))/max(.00000001,abs(a.x*b.y-b.x*a.y));
   float rim=smoothstep(.92,1.,v.y);
   float film=min(.012,.0012/max(.05,area));
   float cover=smoothstep(.00015,.0008,film);
   vec2 bend=(mat3(viewMatrix)*normal).xy*film;
   vec3 through=texture2D(behind,gl_FragCoord.xy/resolution+bend).rgb;
   float grazing=pow(1.-abs(dot(view,normal)),3.);
   float thickness=film/max(.2,abs(dot(view,normal)));
   vec3 glass=throughWater(through,thickness)+vec3(.35,.54,.56)*energy*(.06+grazing+pow(abs(dot(normal,halfAngle)),42.));
   gl_FragColor=vec4(glass+vec3(.28,.4,.43)*rim*energy,alpha*cover*(.48+.38*rim));
  `
        : `
   vec2 uv=gl_PointCoord-.5;
   float d=length(uv);
   float rim=smoothstep(.12,.44,d);
   float glint=1.-smoothstep(.025,.23,length(uv-.49*(mat3(viewMatrix)*halfAngle).xy*vec2(1.,-1.)));
   gl_FragColor=vec4(energy*(vec3(.36,.66,.7)+rim*.47+glint*2.),alpha*(1.-smoothstep(.31,.5,d)));
  `) +
      `
  }`,
  })
  const object = sheet ? new T.Mesh(geometry, material) : new T.Points(geometry, material)
  object.layers.set(1)
  object.frustumCulled = false
  object.renderOrder = 4
  return { object, array }
}

export function installSpray(passes) {
  const scene = new T.Scene()
  const sheets = plume(true),
    mist = plume(false)
  scene.add(sheets.object, mist.object)
  passes?.push(sheets.object, mist.object)
  let previous,
    slot = 0,
    end = 0
  return (renderer, camera, hdr, sea) => {
    if (previous !== sea) {
      events.fill(0)
      mist.array.array.fill(0)
      previous = sea
      slot = end = 0
    }
    const time = sea.time
    if (sea.bursts.length) {
      for (const e of sea.bursts) {
        if (e.resolved) continue
        const k = slot++ % capacity
        events.set([e.x, e.h, -e.s, e.time, e.nx, -e.ns, e.strength, slot], k * 8)
        const row = events.subarray(k * 8, k * 8 + 8)
        e.fan.forEach((jet, j) =>
          jets.image.data.set([jet.dx, -jet.ds, jet.speed, jet.spread], (9 * k + j) * 4),
        )
        for (let i = 0; i < drops; i++) {
          const index = k * drops + i
          const jet = e.fan[Math.floor(i / groupSize)]
          fans.setXYZW(index, jet.dx, -jet.ds, jet.speed, jet.spread)
          mist.array.array.set(row, index * 8)
        }
        end = e.time + 1.25
      }
      jets.needsUpdate = true
      fans.needsUpdate = true
      mist.array.needsUpdate = true
      sheets.array.needsUpdate = true
      sea.bursts.length = 0
    }
    clock.value = time
    if (time >= end) return
    // Resolve the lit room and the displaced ocean once per active splash
    // frame. Draw over the original depth buffer, including crest occlusion.
    resolution.value.set(hdr.width, hdr.height)
    backdrop.setSize(hdr.width, hdr.height)
    renderer.setRenderTarget(null)
    renderer.initRenderTarget(backdrop)
    renderer.copyTextureToTexture(hdr.texture, backdrop.texture)
    renderer.setRenderTarget(hdr)
    const clear = renderer.autoClear
    renderer.autoClear = false
    renderer.render(scene, camera)
    renderer.autoClear = clear
  }
}
