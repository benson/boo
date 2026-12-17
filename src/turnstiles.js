import * as T from 'three'

// A low-resolution orthographic image of the submerged mesh drives both
// the shadow at the bottom of the bath and the disturbance at the surface.
const shadow = new T.WebGLRenderTarget(224, 320, {
  minFilter: T.LinearMipmapLinearFilter,
  generateMipmaps: true,
})
const below = new T.Scene()
below.background = new T.Color(0)
const overhead = new T.OrthographicCamera(-14, 14, 20, -20, 0.1, 40)
overhead.position.set(0, 1, -16)
overhead.rotation.x = -Math.PI / 2
const uniforms = {
  undertow: { value: shadow.texture },
  waveA: { value: null },
  waveB: { value: null },
  focus: { value: null },
  clock: { value: 0 },
  dim: { value: 0 },
}
let body

const projection = `
uniform sampler2D undertow, waveA, waveB, focus;
uniform float clock, dim;
vec2 mass(vec2 p, float blur){
  return textureLod(undertow,vec2(.5)+vec2(p.x/28.,(p.y+16.)/40.),blur).rg;
}
vec2 ripple(vec2 p) {
  vec2 a = texture2D(waveA,p*.19+clock*vec2(.021,.014)).rg;
  vec2 b = texture2D(waveB,p.yx*.29-clock*vec2(.018,.027)).gr;
  return a+b-1.;
}`

function glaze(material, lightMap, corners) {
  const m = material.clone()
  if (lightMap) {
    m.lightMap = lightMap
    // Cycles diffuse radiance, stored 0.5 stops down. Three expects irradiance.
    m.lightMapIntensity = Math.PI * 2 ** 0.5 * 0.91
  }
  for (const tex of [m.map, m.normalMap, m.roughnessMap]) if (tex) tex.anisotropy = 8
  // Keep the baked indirect light. Only the specular lobe needs the probe.
  const ibl = T.ShaderChunk.envmap_physical_pars_fragment
    .replace('return PI * envMapColor.rgb * envMapIntensity;', 'return vec3(0.);')
    .replace(
      'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );',
      `
      reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
      // Parallax correction against the pool enclosure.
      vec3 limit=mix(vec3(-7.,-3.,-32.),vec3(8.7,3.72,0.),step(vec3(0.),reflectVec));
      vec3 d=(limit-bathPoint)/(reflectVec+vec3(1e-6));
      float travel=min(min(d.x,d.y),d.z);
      if(travel>0.) reflectVec=bathPoint+reflectVec*travel-vec3(0.,1.6,-14.);
    `,
    )
  if (corners) m.defines = { ...m.defines, CORNER_BAKE: 1 }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader =
      `varying vec3 bathPoint;
      #ifdef CORNER_BAKE
        attribute vec4 _irradiance;
        varying vec3 bounce;
      #endif
      \n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
      bathPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      #ifdef CORNER_BAKE
        bounce=_irradiance.rgb;
      #endif
      `,
      )
    shader.fragmentShader =
      `varying vec3 bathPoint;
      #ifdef CORNER_BAKE
        varying vec3 bounce;
      #endif
      \n` +
      projection +
      '\n' +
      shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', ibl).replace(
        '#include <opaque_fragment>',
        `
      #ifdef CORNER_BAKE
        outgoingLight+=diffuseColor.rgb*bounce*(1.-metalnessFactor)*.91;
      #endif
      if(bathPoint.y<1.25 && bathPoint.z<0. && bathPoint.z>-32.){
        vec2 p=bathPoint.xz;
        float shade=mass(p,2.).x;
        // Oblique projection keeps the moving highlights on vertical surfaces too.
        vec2 q=p+bathPoint.y*vec2(.74,.61);
        vec2 bend=ripple(q*.47);
        float light=texture2D(focus,q*.171+bend*.086+clock*.013).r
                   +texture2D(focus,q.yx*.218-bend*.052-clock*.016).r;
        float wet=1.-smoothstep(-.15,1.25,bathPoint.y);
        outgoingLight+=vec3(.074,.26,.22)*max(light-.32,0.)*wet*clamp(length(outgoingLight)*3.,.12,1.)*(1.-dim)*(1.-shade);
        outgoingLight*=mix(vec3(1.),vec3(.24,.85,.82),wet*.53);
        outgoingLight*=1.-.73*shade*(1.-smoothstep(-1.,.08,bathPoint.y));
      }
      #include <opaque_fragment>`,
      )
  }
  return m
}

export async function prepareBath({ scene: hall, parser }) {
  const { bounce, waves, focus } = hall.userData
  const [lightMap, a, b, c] = await Promise.all(
    [bounce, ...waves, focus].map((id) => parser.getDependency('texture', id)),
  )
  lightMap.channel = 1
  lightMap.wrapS = lightMap.wrapT = T.ClampToEdgeWrapping
  lightMap.colorSpace = T.SRGBColorSpace
  // Avoid bleeding across disconnected charts at the far end of the hall.
  lightMap.generateMipmaps = false
  lightMap.minFilter = T.LinearFilter
  uniforms.waveA.value = a
  uniforms.waveB.value = b
  uniforms.focus.value = c
  body = hall.getObjectByName('Undertow')
  body.material = new T.ShaderMaterial({
    vertexShader: `varying float height;
      void main(){
        height=(modelMatrix*vec4(position,1.)).y;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `varying float height;
      void main(){
        gl_FragColor=vec4(smoothstep(-12.,-6.,height),smoothstep(-9.,-4.,height),0.,1.);
      }`,
  })
  below.add(body)
  hall.traverse((o) => {
    if (!o.isMesh) return
    o.material = glaze(
      o.material,
      o.geometry.attributes.uv1 ? lightMap : null,
      o.geometry.attributes._irradiance,
    )
    // Stare rays use the exported walking surfaces instead of every bevel.
    o.raycast = () => {}
  })
  return hall
}

export function passage(renderer, t, darkness) {
  uniforms.clock.value = t
  uniforms.dim.value = darkness
  const phase = t % 32
  body.position.set(-20 + phase * 1.43, 0, 32 - phase * 3.6)
  renderer.setRenderTarget(shadow)
  renderer.render(below, overhead)
}

export function poolMaterial(base) {
  return new T.ShaderMaterial({
    uniforms: { ...base.uniforms, ...uniforms },
    vertexShader: base.vertexShader,
    fragmentShader:
      projection +
      `
    uniform sampler2D tDiffuse,viewTex,depthTex;
    uniform bool reflectOn;
    uniform float rise;
    uniform vec2 size;
    varying vec4 proj;
    varying vec3 wp;
    float linearZ(float d){return .035/(1.-d*.9999);}
    void main(){
      vec3 eye=normalize(cameraPosition-wp);
      vec2 p=wp.xz;
      vec2 uv=gl_FragCoord.xy/size;
      vec2 waves=ripple(p);
      vec2 disturbed=p+.29*waves+.073*sin(p.yx*3.2+clock);
      float edge=mass(disturbed,3.).x;
      float wake=4.*edge*(1.-edge);
      vec2 slope=vec2(mass(disturbed+vec2(.35,0.),3.).x,mass(disturbed+vec2(0.,.35),3.).x)-edge;
      float crest=sin(edge*24.-clock*2.2+waves.x*1.8)*wake;
      vec2 n=waves*(.35+.4*wake)+slope*(.68+crest*.76);
      vec2 offset=n*.061*sqrt(abs(eye.y));
      float surface=linearZ(gl_FragCoord.z);
      float depth=linearZ(texture2D(depthTex,uv+offset).r)-surface;
      if(depth<0.){
        offset=vec2(0.);
        depth=linearZ(texture2D(depthTex,uv).r)-surface;
      }
      vec3 bed=texture2D(viewTex,uv+offset).rgb;
      vec3 trans=exp(-max(depth,0.)*vec3(.56,.15,.17));
      vec3 pool=bed*trans+vec3(.002,.056,.060)*(1.-trans);
      // Look through the tiled bed as if it were a thin pane. Refract
      // the sight line towards vertical before sampling the deep silhouette.
      vec3 ray=refract(-eye,normalize(vec3(n.x,1.,n.y)),.751);
      vec2 form=mass(p+ray.xz*3.5,1.75);
      // Broad scattering along the upper fold keeps the curved back readable
      // even as its shadow fills the entire gap between two landings.
      float ridge=smoothstep(.33,1.,form.y);
      float veil=form.x*smoothstep(.15,1.4,depth);
      pool=mix(pool,vec3(.0004,.002,.004)+vec3(.006,.035,.038)*ridge,veil*.974);
      vec3 reflected=reflectOn ? texture2D(tDiffuse,proj.xy/proj.w+n*.077).rgb : vec3(.016,.033,.04);
      float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(n.x,1.,n.y))),0.,1.),4.);
      pool=mix(pool,reflected,(.066+.72*fresnel)*(1.-veil*.6));
      pool+=vec3(.092,.32,.31)*wake*pow(max(crest,0.),4.)*.13;
      pool*=1.-.95*dim;
      pool+=rise*bed*vec3(.54,.65,.57)*smoothstep(.6,1.2,bed.r);
      gl_FragColor=vec4(mix(pool,vec3(.041,.11,.125),smoothstep(12.,55.,distance(cameraPosition,wp))*.68),1.);
    }`,
  })
}
