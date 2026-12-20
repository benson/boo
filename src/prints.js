import * as T from 'three'
import { abandoned, remaining } from './soles.js'

// Sub-grid layer of the deck film. A toe is narrower than one wave cell.
// Bin contacts in 50 cm squares, evaluate the pressure footprint at shading
// resolution. Two rows of four contacts per bin, plus a compact record table.
const width = 128,
  bins = 256,
  first = width * bins * 2
const data = new Float32Array((first + 1024) * 4)
const map = new T.DataTexture(data, width, data.length / (4 * width), T.RGBAFormat, T.FloatType)
export const tracks = {
  soleData: { value: map },
  soleTime: { value: 0 },
  hasTracks: { value: false },
}
let current

export function wetDeck(n, hall) {
  const marks = abandoned(n)
  const pane = hall.getObjectByName('wired')
  if (pane?.userData.floor) {
    const { span, floor, side } = pane.userData
    for (let i = 0; i < 16; i++) {
      const foot = i % 2 ? 1 : -1
      marks.push({
        x: pane.position.x + side * 0.65 + foot * 0.1,
        s: -pane.position.z + span / 2 - 3.32 - (15 - i) * 0.54,
        y: floor,
        yaw: -0.1 * foot,
        side: foot,
        time: -13 - (15 - i) * 0.44,
        water: 0.91,
        lifetime: 88,
      })
    }
  }
  const deck = {
    marks,
    dirty: true,
    add(mark) {
      deck.marks.push(mark)
      deck.dirty = true
    },
  }
  return deck
}
export function resolveDeck(deck, time) {
  tracks.soleTime.value = time
  tracks.hasTracks.value = deck.marks.length > 0
  if (current === deck && !deck.dirty) return
  current = deck
  deck.dirty = false
  data.fill(0)
  deck.marks = deck.marks.filter((m) => remaining(m, time) > 0).slice(-512)
  deck.marks.forEach((m, i) => {
    const index = first + 2 * i
    data.set(
      [m.x, m.s, m.y, m.side * m.water, Math.cos(m.yaw), Math.sin(m.yaw), m.time, 1 / m.lifetime],
      index * 4,
    )
    for (let z = Math.floor(2 * (m.s - 0.17)); z <= Math.floor(2 * (m.s + 0.17)); z++)
      for (let x = Math.floor(2 * (m.x - 0.17)); x <= Math.floor(2 * (m.x + 0.17)); x++) {
        if (x < -64 || x >= 64 || z < -16 || z >= 240) continue
        const j = ((z + 16) * width + x + 64) * 8
        data.copyWithin(j + 1, j, j + 7)
        data[j] = index
      }
  })
  map.needsUpdate = true
}

// This small set of moving templates shares geometry but not the world
// transform. Address the same film in the collider's rest pose, so prints
// move with a tipping board, locker roof or drifting raft.
export function mobileDeck(block) {
  const lift = { raft: 0.36, ring: 0.62, noodle: 0.12 }[block.type] ?? 0
  const origin = new T.Vector3(block.x0, block.top - lift, -block.s0)
  block.model.traverse((o) => {
    if (!o.isMesh) return
    const template = o.material
    const m = (o.material = template.clone())
    m.customProgramCacheKey = () => template.customProgramCacheKey() + '-contact'
    m.onBeforeCompile = (shader) => {
      template.onBeforeCompile(shader)
      Object.assign(shader.uniforms, tracks, { restBase: { value: origin } })
      shader.vertexShader =
        'varying vec3 restPoint; uniform vec3 restBase;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nrestPoint=position+restBase;',
        )
      shader.fragmentShader =
        footprintShader +
        'varying vec3 restPoint;\n' +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          `
        #include <roughnessmap_fragment>
        float aa=max(.0013,length(fwidth(restPoint.xz))*.52);
        if(hasTracks && aa<.024 && normalize(cross(dFdx(restPoint),dFdy(restPoint))).y>.84){
          float wetSole=transfer(restPoint,aa)*(1.-smoothstep(.009,.024,aa));
          roughnessFactor=mix(roughnessFactor,.042,wetSole);
          diffuseColor.rgb*=1.-(.52+.18*wetSole)*wetSole;
        }`,
        )
    }
  })
}

export const footprintShader = `
uniform highp sampler2D soleData;
uniform float soleTime;
uniform bool hasTracks;
vec4 recordAt(int j){return texelFetch(soleData,ivec2(j%128,j/128),0);}
float pressurePatch(vec2 p,vec2 centre,vec2 size,float aa){
  return 1.-smoothstep(1.-aa/size.y,1.+aa/size.y,length((p-centre)/size));
}
float transfer(vec3 point,float aa){
  vec2 p=vec2(point.x,-point.z);
  ivec2 cell=ivec2(floor(p*2.))+ivec2(64,16);
  if(any(lessThan(cell,ivec2(0)))||any(greaterThanEqual(cell,ivec2(128,256))))return 0.;
  int start=(cell.y*128+cell.x)*2;
  float film=0.;
  for(int k=0;k<2;k++){
    vec4 ids=recordAt(start+k);
    for(int j=0;j<4;j++){
      int id=int(ids[j]);
      if(id==0)return film;
      vec4 a=recordAt(id);
      if(abs(point.y-a.z)>.014 || distance(p,a.xy)>.164)continue;
      vec4 b=recordAt(id+1);
      float volume=abs(a.w)*max(0.,1.-(soleTime-b.z)*b.w);
      if(volume<=0.)continue;
      vec2 d=p-a.xy;
      vec2 q=vec2(dot(d,b.xy)*sign(a.w),dot(d,vec2(-b.y,b.x)));
      // +X goes to the outside of each foot. Pressure is highest at
      // heel and metatarsals, with a narrow wet bridge outside the arch.
      float heel=pressurePatch(q,vec2(.004,-.087),vec2(.032,.044),aa);
      float arch=pressurePatch(q,vec2(.029,-.024),vec2(.013,.069),aa);
      float ball=pressurePatch(q,vec2(.0,.043-.18*q.x),vec2(.051,.034),aa);
      float toes=pressurePatch(q,vec2(-.035,.109),vec2(.015,.02),aa);
      for(int t=0;t<4;t++){
        float f=float(t);
        toes=max(toes,pressurePatch(q,vec2(-.007+.019*f-.001*f*f,.112-.006*f-.002*f*f),
                                  vec2(.010,.015)-f*vec2(.001,.0019),aa));
      }
      float contact=max(max(heel,ball),max(.72*arch,.93*toes));
      film=min(1.,film+contact*volume);
    }
  }
  return film;
}
`
