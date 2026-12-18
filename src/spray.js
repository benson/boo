import * as T from 'three'

// Each impact launches one expanding, perforated curtain and a fan of
// ballistic droplets. The GPU evaluates their trajectories at display time.
const capacity = 64,
  drops = 108
const events = new Float32Array(capacity * 8)
const clock = { value: 0 }
const last = { value: 0 }
const common = `
 uniform float seconds;
 attribute vec4 launch;
 attribute vec4 impulse;
 varying float alpha;
 varying vec2 v;
 float rand(float n){return fract(sin(n*31.9+impulse.w)*43758.545);}
 void main(){
  float t=seconds-launch.w;
  if(t<0.||t>1.1||impulse.z<.4){
    gl_Position=vec4(2.,2.,2.,1.);return;
  }
  vec2 axis=impulse.xy;
  bool radial=length(axis)<.1;
  float power=min(1.,impulse.z*.38);
  vec3 p=launch.xyz;
`
const flight = `
  float a=radial?u*6.283:atan(axis.y,axis.x)+u*1.28-.64;
  vec2 dir=vec2(cos(a),sin(a));
  float height=t*(speed-4.905*t);
  p.xz+=dir*(.064+t*spread);
  p.y+=height*f;
  alpha*=smoothstep(0.,.073,height)*(1.-smoothstep(.35,1.05,t));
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
  const data = sheet ? events : new Float32Array(count * 8)
  const array = sheet ? new T.InstancedInterleavedBuffer(data, 8) : new T.InterleavedBuffer(data, 8)
  array.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('launch', new T.InterleavedBufferAttribute(array, 4, 0))
  geometry.setAttribute('impulse', new T.InterleavedBufferAttribute(array, 4, 4))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { seconds: clock, pixels: last },
    vertexShader:
      'uniform float pixels;\n' +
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
   alpha=.65*power;
  ` +
          flight +
          `}`
        : `
   float seed=position.x;
   float u=rand(seed);
   float f=1.;
   float speed=(1.28+3.85*power)*(.39+.61*rand(seed+62.));
   float spread=(.58+1.89*power)*(.25+.75*rand(seed+122.));
   alpha=.82;
   v=vec2(rand(seed+132.),0.);
  ` +
          flight +
          `
   gl_PointSize=clamp(pixels*(.002+.009*v.x)/max(.15,-mv.z),1.,11.);
  }`),
    fragmentShader:
      `varying float alpha; varying vec2 v;
  void main(){` +
      (sheet
        ? `
   float q=v.x+.008*sin(v.y*8.+v.x*24.);
   float lace=sin(q*227.+v.y*2.)*sin(v.y*14.+84.*q)+.4*sin(q*770.-v.y*5.);
   float rim=smoothstep(.89,1.,v.y)+.22*smoothstep(.76,1.1,lace);
   float cover=(.31+.65*rim)*smoothstep(-.62,.14,lace+.33*rim);
  `
        : `
   float d=length(gl_PointCoord-.5);
   float rim=1.-smoothstep(.05,.5,d);
   float cover=1.-smoothstep(.25,.5,d);
  `) +
      `
   gl_FragColor=vec4(mix(vec3(.37,.66,.68),vec3(1.84,2.31,2.4),rim),cover*alpha);
  }`,
  })
  const object = sheet ? new T.Mesh(geometry, material) : new T.Points(geometry, material)
  object.layers.set(1)
  object.frustumCulled = false
  object.renderOrder = 4
  return { object, array }
}

export function installSpray(scene) {
  const sheets = plume(true),
    mist = plume(false)
  scene.add(sheets.object, mist.object)
  let previous,
    slot = 0,
    end = 0
  return (sea, height) => {
    if (previous !== sea) {
      events.fill(0)
      mist.array.array.fill(0)
      previous = sea
      slot = end = 0
    }
    const time = sea?.time ?? 0
    if (sea?.bursts.length) {
      for (const e of sea.bursts) {
        const k = slot++ % capacity
        events.set([e.x, e.h, -e.s, e.time, e.nx, -e.ns, e.strength, slot], k * 8)
        const row = events.subarray(k * 8, k * 8 + 8)
        for (let i = 0; i < drops; i++) mist.array.array.set(row, (k * drops + i) * 8)
        end = e.time + 1.1
      }
      mist.array.needsUpdate = true
      sheets.array.needsUpdate = true
      sea.bursts.length = 0
    }
    clock.value = time
    last.value = height
    sheets.object.visible = mist.object.visible = time < end
  }
}
