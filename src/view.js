import * as T from 'three'
import { passage, poolMaterial, puddles } from './turnstiles.js'
import { Reflector } from 'three/addons/objects/Reflector.js'
import { clamp } from './game.js'

export const renderer = new T.WebGLRenderer({ powerPreference: 'high-performance' })
document.body.prepend(renderer.domElement)
export const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(74, 1, 0.035, 350)
scene.background = new T.Color(0x092839)
scene.fog = new T.FogExp2(0xf4ebd0, 0.027)
const sun = new T.DirectionalLight(0xfff1d1, 1.7)
sun.position.set(4, 9, -3)
const sky = new T.HemisphereLight(0xfff9ec, 0x8adad6, 1.85)
scene.add(sun, sky)
const time = { value: 0 },
  darkness = { value: 0 },
  attack = { value: 0 }
export function tile(material) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { time, darkness })
    shader.vertexShader =
      'varying vec3 wp;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n wp=(modelMatrix*vec4(transformed,1.)).xyz;',
      )
    shader.fragmentShader =
      'varying vec3 wp; uniform float time,darkness;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec3 plane=abs(normalize(cross(dFdx(wp),dFdy(wp))));
      vec2 grid=(plane.x>.7?wp.zy:plane.y>.7?wp.xz:wp.xy)*10.;
      vec2 edge=abs(fract(grid+.5)-.5);
      vec2 aa=max(fwidth(grid),vec2(.001));
      vec2 lines=1.-smoothstep(vec2(.014)-aa*.45,vec2(.018)+aa*.45,edge);
      float grout=max(lines.x,lines.y)*(1.-smoothstep(.18,1.,max(aa.x,aa.y)));
      diffuseColor.rgb*=1.-grout*.36;
      float glow=.5+.5*cos(wp.z*1.257+wp.x*.48);
      diffuseColor.rgb*=.83+.17*glow;
      vec2 q=grid*.72+time*.6;
      float c=sin(q.x+sin(q.y*.83+time))+cos(q.y+cos(q.x-time));
      diffuseColor.rgb+=vec3(.21,.39,.34)*pow(1.-abs(c)*.5,9.)*(1.-darkness)*(1.-smoothstep(.2,2.6,wp.y))*smoothstep(0.,3.,-wp.z);
      diffuseColor.rgb*=mix(vec3(.26,.8,.74),vec3(1.),smoothstep(-1.9,1.,wp.y));`,
      )
  }
}

const target = new T.WebGLRenderTarget(1, 1)
const hdr = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })
let environment
const refract = new T.WebGLRenderTarget(1, 1)
refract.depthTexture = new T.DepthTexture(1, 1)
const size = { value: new T.Vector2() }
const reflect = { value: true }
const water = new Reflector(new T.PlaneGeometry(18, 110, 60, 240), {
  multisample: 0,
  clipBias: 0.001,
})
water.rotation.x = -Math.PI / 2
water.position.z = -55
const mirror = water.onBeforeRender
water.onBeforeRender = function (...args) {
  if (reflect.value) mirror.apply(this, args)
}
const mat = water.material
Object.assign(mat.uniforms, {
  time,
  darkness,
  size,
  attack,
  reflectOn: reflect,
  rise: { value: 0 },
  viewTex: { value: refract.texture },
  depthTex: { value: refract.depthTexture },
})
mat.vertexShader = `
uniform mat4 textureMatrix;
uniform float attack;
varying vec4 proj;
varying vec3 wp;
void main(){
  proj=textureMatrix*vec4(position,1.);
  wp=(modelMatrix*vec4(position,1.)).xyz;
  wp.y+=attack*exp(-.06*dot(wp.xz-cameraPosition.xz,wp.xz-cameraPosition.xz));
  gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
mat.fragmentShader = `
uniform float time,darkness,rise;
uniform sampler2D tDiffuse,viewTex,depthTex;
uniform bool reflectOn;
uniform vec2 size;
varying vec4 proj;
varying vec3 wp;
float linearZ(float d){return .035/(1.-d*.9999);}
void main(){
  vec2 p=wp.xz;
  float t=time*.85;
  vec2 n=sin(p*vec2(5.,8.)+t+sin(p.yx*4.-t))+.48*cos(p.yx*17.+t+cos(p*7.+t));
  vec3 eye=normalize(cameraPosition-wp);
  vec2 offset=n*.004*sqrt(abs(eye.y));
  vec2 uv=gl_FragCoord.xy/size;
  float depth=linearZ(texture2D(depthTex,uv+offset).r)-linearZ(gl_FragCoord.z);
  if(depth<0.)offset=vec2(0.);
  vec3 bed=texture2D(viewTex,uv+offset).rgb;
  vec3 reflected=reflectOn?texture2D(tDiffuse,proj.xy/proj.w+offset*2.).rgb:vec3(.85,.92,.86);
  float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(n.x*.052,1.,n.y*.052))),0.,1.),4.);
  vec3 pool=mix(bed*vec3(.36,.92,.85),vec3(.018,.24,.24),smoothstep(0.,24.,depth)*.65);
  pool+=vec3(.02,.17,.145);
  pool=mix(pool,reflected,.09+.58*fresnel);
  pool*=1.-.93*darkness;
  // Preserve the pale silhouette through the last fraction of the warning.
  pool+=rise*bed*vec3(.54,.65,.57)*smoothstep(.6,1.2,bed.r);
  pool*=mix(.44,1.,smoothstep(.0,.16,bed.g));
  gl_FragColor=vec4(mix(pool,vec3(.91,.85,.65),smoothstep(16.,75.,distance(cameraPosition,wp))*.75),1.);
}`
const pool = poolMaterial(mat)
scene.add(water)
const quad = new T.Mesh(
  new T.PlaneGeometry(2, 2),
  new T.ShaderMaterial({
    uniforms: {
      time,
      darkness,
      frame: { value: target.texture },
      film: { value: false },
      toneMappingExposure: { value: 0.9 },
      size,
      fade: { value: 0 },
      sub: { value: 0 },
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform bool film;
    uniform sampler2D frame;
    uniform float time,darkness,fade,sub;
    uniform vec2 size;
    void main(){
      vec2 p=gl_FragCoord.xy/size-.5;
      float d=dot(p,p);
      vec2 uv=.5+p*(.989+.023*d);
      vec3 col=texture2D(frame,uv).rgb;
      col.r=texture2D(frame,uv+p*d*.005).r;
      col.b=texture2D(frame,uv-p*d*.005).b;
      for(int i=0;i<8;i++){
        float a=float(i)*2.4;
        vec3 halo=texture2D(frame,uv+vec2(cos(a),sin(a))*(2.+float(i)*1.8)/size).rgb;
        col+=film ? clamp(halo-1.05,0.,4.)*.024 : max(halo-.68,0.)*.058;
      }
      if(film)col=ACESFilmicToneMapping(col);
      col*=1.-d*(.52+darkness*1.45);
      col=mix(col,col*vec3(.04,.33,.4),sub);
      col+=(film ? .002 : .016)*(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+time)*43758.54)-.5);
      gl_FragColor=vec4(col*(1.-fade),1.);
      #include <colorspace_fragment>
    }`,
  }),
)
quad.frustumCulled = false
export function resize(half, reflections) {
  const w = Math.round(innerWidth / (half ? 2 : 1)),
    h = Math.round(innerHeight / (half ? 2 : 1))
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h, false)
  size.value.set(w, h)
  for (const rt of [target, refract, hdr]) rt.setSize(w, h)
  water.getRenderTarget().setSize(Math.ceil(w / 2), Math.ceil(h / 2))
  reflect.value = reflections
}

export function draw(p, room) {
  time.value = p.time + p.death
  darkness.value = clamp((p.stare - 2.4) / 2.7, 0, 1)
  mat.uniforms.rise.value = clamp((p.stare - 5.1) / 0.9, 0, 1)
  attack.value = p.stare >= 6 ? Math.min(p.y + 2.2, p.death * 14) : 0
  const sub = clamp((p.death - 0.18) * 3, 0, 1)
  quad.material.uniforms.sub.value = sub
  quad.material.uniforms.fade.value = clamp((p.death - 0.55) / 2, 0, 1)
  const deep = room === 4 && p.s > 41
  scene.fog.color.setHex(deep ? 0x082338 : 0xf4ebd0)
  scene.fog.density = deep ? 0.069 : 0.027
  water.visible = false
  const bath = room === 1
  water.material = bath ? pool : mat
  water.position.z = bath ? -16 : -55
  water.scale.set(bath ? 22 / 18 : 1, bath ? 32 / 110 : 1, 1)
  sky.intensity = bath ? 0.018 : 1.85
  sun.intensity = bath ? 0.009 : 1.7
  if (bath) {
    scene.fog.color.setHex(0x123340)
    scene.fog.density = 0.024
    passage(renderer, camera, size.value, time.value, darkness.value)
    puddles(renderer, scene, camera, size.value, reflect.value)
    if (!environment) {
      const rt = new T.WebGLCubeRenderTarget(512, { type: T.HalfFloatType })
      const probe = new T.CubeCamera(0.1, 55, rt)
      probe.position.set(0, 1.6, -14)
      probe.update(renderer, scene)
      environment = rt.texture
    }
  }
  scene.environment = bath ? environment : null
  scene.environmentIntensity = 1.72
  const output = bath ? hdr : target
  quad.material.uniforms.film.value = bath
  quad.material.uniforms.frame.value = output.texture
  if (!deep && sub < 0.6) {
    renderer.setRenderTarget(refract)
    renderer.render(scene, camera)
    water.visible = true
  }
  renderer.setRenderTarget(output)
  renderer.render(scene, camera)
  renderer.setRenderTarget(null)
  renderer.render(quad, camera)
}
