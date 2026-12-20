import * as T from 'three'
import { Film, interval, pitch, climate } from './condensation.js'
import { reflectedCamera } from './panels.js'
import { lighting } from './lighting.js'

const beads = { value: null },
  drains = { value: null },
  seconds = { value: 0 },
  humidity = { value: 0 }
export const moisture = { beads, drains, filmSeconds: seconds, excess: humidity }
const silver = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType })
const corner = new T.Vector3()
const screen = new T.Box2()
const inverse = new T.Matrix4()
const projection = new T.Matrix4()
const facing = new T.Vector3()
let active, model, elapsed

function texture(a) {
  const tex = new T.DataTexture(a, model.w, model.h, T.RGBAFormat)
  tex.needsUpdate = true
  return tex
}
export function mountGlass(hall, n) {
  const marker = hall.getObjectByName('wired')
  if (!marker) return
  const { span, rise, side } = marker.userData
  if (!hall.userData.window) {
    const glass = new T.Mesh(new T.PlaneGeometry(span, rise), wired(span, rise))
    glass.position.copy(marker.position)
    glass.rotation.y = (-side * Math.PI) / 2
    glass.layers.set(2)
    hall.userData.window = glass
    hall.add(glass)
  }
  return hall.userData.window
}

export function humidify(hall, camera, p, n) {
  const pane = hall?.glass
  if (!pane && n !== 8 && n !== 4) return
  if (active !== hall || elapsed > p.time + p.death + 0.2) {
    active = hall
    beads.value?.dispose()
    drains.value?.dispose()
    const geometry = pane?.geometry.parameters
    const excess = climate(27, 0.82, n === 8 ? 17 : n === 4 ? 18 : 20)
    model = new Film(
      geometry?.width ?? (n === 4 ? 16 : 15),
      geometry?.height ?? (n === 4 ? 7.4 : 6.3),
      1637 * n,
      excess,
      n === 4,
    )
    humidity.value = excess
    beads.value = texture(model.state)
    drains.value = texture(model.trace)
    elapsed = p.time + p.death
  }
  const now = p.time + p.death
  const { x, y, z } = camera.position
  let breath
  camera.getWorldDirection(facing)
  if (pane) {
    const d = Math.sign(pane.position.x)
    const near = d * (pane.position.x - x)
    if (near < 0.85 && near > 0 && d * facing.x > 0.25)
      breath = {
        x: pane.geometry.parameters.width / 2 + d * (z - pane.position.z),
        y: pane.geometry.parameters.height / 2 + y - pane.position.y - 0.09,
        strength: (1 - near / 0.85) * d * facing.x,
      }
  } else if (n === 8) {
    const distance = Math.hypot(x, z + 16)
    const a = Math.atan2(x, -z - 16)
    const toward = (facing.x * x + facing.z * (z + 16)) / distance
    if (distance > 14 && Math.abs(a) < 0.49 && toward > 0.3)
      breath = { x: 7.5 + a * 15, y: y - 3.79, strength: Math.min(1, distance - 14) * toward }
  }
  if (now < elapsed) elapsed = now
  if (now - elapsed >= interval) {
    while (now - elapsed >= interval) {
      elapsed += interval
      model.step(breath)
    }
    seconds.value = model.clock
    beads.value.needsUpdate = drains.value.needsUpdate = true
  }
}

// Dispersion and clearing evaluated in metres on the pane. Only the
// projection of refracted rays into the rendered scene depends on the eye.
export const dew = `
uniform sampler2D beads,drains;
uniform float filmSeconds,excess;
uniform vec4 eyeshine[8];
uniform vec3 lampX[8],lampY[8];
uniform mat4 projectionMatrix;
float mist(vec2 xy,vec3 T,vec3 B,inout vec3 N){
  vec2 p=xy/${pitch};
  vec2 width=fwidth(p);
  float footprint=max(width.x,width.y);
  float visible=1.-smoothstep(.22,1.2,footprint);
  float haze=.15*excess;
  if(visible<=0.)return haze;
  ivec2 cell=ivec2(floor(p));
  vec2 slope=vec2(0.);
  float clear=0.,breath=0.;
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
    ivec2 c=cell+ivec2(i,j);
    if(any(lessThan(c,ivec2(0)))||any(greaterThanEqual(c,textureSize(beads,0))))continue;
    vec2 d=p-vec2(c);
    vec4 b=texelFetch(beads,c,0);
    if(b.z>0.){
      vec2 offset=(d-b.xy)*vec2(1.,1.-b.a*.57);
      float radius=b.z*255./(48.*18.);
      float edge=length(offset)-radius;
      float aa=max(.002,.48*footprint);
      float cover=1.-smoothstep(-aa,aa,edge);
      slope+=cover*offset/(radius+aa);
      clear=max(clear,cover);
    }
    vec4 tr=texelFetch(drains,c,0);
    vec2 weight=max(vec2(0.),1.-abs(d-.5));
    breath+=tr.a*weight.x*weight.y;
    float tick=dot(round(tr.rg*255.),vec2(1.,256.));
    if(tick>0.){
      float age=mod(mod(round(filmSeconds*24.),65535.)+1.-tick,65535.)/24.;
      vec2 delta=vec2(d.x-tr.b,max(0.,abs(d.y-.5)-.49));
      clear=max(clear,exp(-age*.105-dot(delta,delta)*67.));
      slope.x+=delta.x*6.*exp(-age*1.9-dot(delta,delta)*110.);
    }
  }
  N=normalize(N+visible*1.16*(slope.x*T+slope.y*B));
  return (haze+.21*breath)*(1.-.8*clear*visible);
}
vec3 glints(vec3 pane,vec3 back){
  vec3 light=vec3(0.);
  for(int i=0;i<8;i++){
    if(eyeshine[i].w<=0.)continue;
    vec3 x=lampX[i],y=lampY[i],n=normalize(cross(x,y));
    float den=dot(n,back);
    if(den<=.001)continue;
    vec3 delta=eyeshine[i].xyz-pane;
    float t=dot(n,delta)/den;
    if(t<=0.)continue;
    vec3 miss=t*back-delta;
    vec2 d=max(vec2(0.),abs(vec2(dot(miss,normalize(x)),dot(miss,normalize(y))))-vec2(length(x),length(y)));
    float width=.031*t+.026;
    light+=vec3(.72,.88,.92)*min(6.,eyeshine[i].w)*exp(-dot(d,d)/(width*width));
  }
  return light;
}
vec2 projectRay(vec3 point){
  vec4 q=projectionMatrix*viewMatrix*vec4(point,1.);
  return q.xy/q.w*.5+.5;
}
// Air -> water -> glass -> air. The film has a curved front and flat rear.
vec2 bent(vec3 P,vec3 I,vec3 N,vec3 flatN,float depth){
  vec3 W=refract(I,N,1./1.333);
  vec3 G=refract(W,flatN,1.333/1.52);
  vec3 O=refract(G,flatN,1.52);
  vec2 q=projectRay(P);
  vec2 next=projectRay(P+G*(.009/max(.1,-dot(G,flatN)))+O*depth);
  return q+clamp(next-q,vec2(-.045),vec2(.045));
}
`

function wired(w, h) {
  return new T.ShaderMaterial({
    uniforms: {
      ...moisture,
      ...lighting,
      hallView: { value: null },
      silver: { value: silver.texture },
    },
    vertexShader: `
    varying vec2 xy;
    varying vec3 pane,axis;
    void main(){
      pane=(modelMatrix*vec4(position,1.)).xyz;
      axis=mat3(modelMatrix)*vec3(1.,0.,0.);
      xy=uv*vec2(${w.toFixed(4)},${h.toFixed(4)});
      gl_Position=projectionMatrix*viewMatrix*vec4(pane,1.);
    }`,
    fragmentShader:
      dew +
      `
    varying vec2 xy;
    varying vec3 pane,axis;
    uniform sampler2D hallView,silver;
    void main(){
      vec3 B=vec3(0,1,0),N=cross(axis,B),I=normalize(pane-cameraPosition);
      vec3 base=N;
      float fog=mist(xy,axis,B,N);
      vec2 uv=bent(pane,I,N,base,1.85);
      vec3 through=texture2D(hallView,uv).rgb*vec3(.89,.97,.93);
      vec2 grid=vec2(xy.x+xy.y,xy.x-xy.y)*31.;
      vec2 aa=max(fwidth(grid),vec2(.0001));
      vec2 wire=(1.-smoothstep(.011-aa*.5,.011+aa*.5,abs(fract(grid)-.5))) * min(vec2(1.),.12/aa);
      through*=1.-.76*max(wire.x,wire.y);
      vec2 q=projectRay(pane);
      vec3 mirror=texture2D(silver,vec2(1.-q.x,q.y)).rgb;
      float F=.043+.957*pow(1.-clamp(-dot(I,N),0.,1.),5.);
      gl_FragColor=vec4(mix(mix(through,vec3(.22,.265,.255),fog),mirror+glints(pane,reflect(I,N)),2.*F/(1.+F)),1.);
    }`,
  })
}

export function reflection(pane, camera, size, render, view) {
  if (!pane) return
  pane.visible = false
  // A sphere around an 18 m window intersects even when looking away.
  // Bound the actual pane in the reversed reflection viewport. A near
  // plane crossing needs the full viewport (projection passes infinity).
  projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
  projection.multiply(pane.matrixWorld)
  if (corner.copy(camera.position).applyMatrix4(inverse.copy(pane.matrixWorld).invert()).z <= 0)
    return
  const { width, height } = pane.geometry.parameters
  let behind = 0
  screen.makeEmpty()
  for (const x of [-width / 2, width / 2])
    for (const y of [-height / 2, height / 2]) {
      const e = projection.elements
      if (e[3] * x + e[7] * y + e[15] <= 0) {
        behind++
        continue
      }
      corner.set(x, y, 0).applyMatrix4(projection)
      screen.expandByPoint(corner)
    }
  if (behind === 4) return
  const w = Math.ceil(size.x / 2),
    h = Math.ceil(size.y / 2)
  const x0 = behind ? 0 : Math.max(0, Math.floor(((1 - screen.max.x) * w) / 2) - 2)
  const y0 = behind ? 0 : Math.max(0, Math.floor(((1 + screen.min.y) * h) / 2) - 2)
  const x1 = behind ? w : Math.min(w, Math.ceil(((1 - screen.min.x) * w) / 2) + 2)
  const y1 = behind ? h : Math.min(h, Math.ceil(((1 + screen.max.y) * h) / 2) + 2)
  if (x1 <= x0 || y1 <= y0) return
  pane.visible = true
  silver.setSize(w, h)
  silver.scissorTest = true
  silver.scissor.set(x0, y0, x1 - x0, y1 - y0)
  pane.material.uniforms.hallView.value = view
  render(reflectedCamera(camera, pane), silver)
}
