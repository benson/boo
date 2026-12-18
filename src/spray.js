import { incident, lighting } from './lighting.js'
import * as T from 'three'
import { field, sampleField, breaker } from './surface.js'

// Each impact launches one expanding, perforated curtain and a fan of
// ballistic droplets. The GPU evaluates their trajectories at display time.
const capacity = 64,
  groupSize = 12,
  drops = groupSize * 9
const events = new Float32Array(capacity * 8)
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
    float level=texture2D(heights,basinUV(p)).x;
    if(waveRoom)level+=wavePool(seconds,-p.z);
    p.y=mix(level-.025,p.y,f);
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
      waveRoom: { value: false },
      seconds: clock,
      resolution,
      behind: { value: backdrop.texture },
    },
    vertexShader:
      (sheet ? '#define SHEET\n uniform bool waveRoom;\n' + sampleField + breaker : '') +
      'uniform vec2 resolution; attribute vec4 fan;\n' +
      common +
      (sheet
        ? `
   v=uv;
   float u=uv.x;
   float f=uv.y;
   float speed=(.85+3.12*power)*(.69+.09*sin(u*37.7+impulse.w)+.08*sin(u*69.115)+.14*rand(mod(round(u*112.),112.)));
   u+=.012*sin(u*43.982+f*1.8);
   v.x+=.034*impulse.w;
   float spread=(.47+.95*power)*(.46+.39*f*f+.09*sin(u*31.416));
   float a=radial?u*6.283:atan(axis.y,axis.x)+u*1.28-.64;
   vec2 dir=vec2(cos(a),sin(a));
   alpha=power*smoothstep(0.,.052,t*speed)*(1.-smoothstep(.55,1.,t*4.905/speed));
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
      `varying float alpha; varying vec2 v;
    varying vec3 point;
    uniform sampler2D behind;
    uniform vec2 resolution;
  void main(){
    vec4 light=incidentAt(vec3(point.x,0.,point.z));
    float energy=.33+.77*light.r/(.22+light.r);
    vec3 toward=normalize(vec3(-light.g,max(.001,light.r),light.b));
    vec3 view=normalize(cameraPosition-point);
    vec3 halfAngle=normalize(view+toward);` +
      (sheet
        ? `
   // A stretching film thins and perforates toward its free edge.
   vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
   float q=v.x+.008*sin(v.y*8.+v.x*24.);
   float lace=sin(q*227.+v.y*2.)*sin(v.y*14.+84.*q)+.4*sin(q*770.-v.y*5.);
   float rim=smoothstep(.92,1.,v.y);
   float cover=smoothstep(-1.04,-.49,lace-.75*v.y+.3*rim);
   vec2 bend=(mat3(viewMatrix)*normal).xy*(.002+.012*(1.-v.y)+.004*lace);
   vec3 through=texture2D(behind,gl_FragCoord.xy/resolution+bend).rgb;
   float grazing=pow(1.-abs(dot(view,normal)),3.);
   vec3 glass=through*vec3(.87,.97,1.)+vec3(.35,.54,.56)*energy*(.1+grazing+pow(abs(dot(normal,halfAngle)),42.));
   gl_FragColor=vec4(glass+vec3(.93,1.11,1.13)*rim*energy,alpha*cover*(.48+.38*rim));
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

export function installSpray() {
  const scene = new T.Scene()
  const sheets = plume(true),
    mist = plume(false)
  scene.add(sheets.object, mist.object)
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
    sheets.object.material.uniforms.waveRoom.value = sea.n === 10
    const time = sea.time
    if (sea.bursts.length) {
      for (const e of sea.bursts) {
        const k = slot++ % capacity
        events.set([e.x, e.h, -e.s, e.time, e.nx, -e.ns, e.strength, slot], k * 8)
        const row = events.subarray(k * 8, k * 8 + 8)
        for (let i = 0; i < drops; i++) {
          const index = k * drops + i
          const jet = e.fan[Math.floor(i / groupSize)]
          fans.setXYZW(index, jet.dx, -jet.ds, jet.speed, jet.spread)
          mist.array.array.set(row, index * 8)
        }
        end = e.time + 1.25
      }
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
