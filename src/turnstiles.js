import * as T from 'three'
import { Reflector } from 'three/addons/objects/Reflector.js'

// All landings share one height. Capture their view of the fixtures once
// per frame, with a mip chain to spread highlights across rougher glaze.
const deck = new Reflector(new T.PlaneGeometry(), { multisample: 0, clipBias: 0.001 })
deck.position.y = 0.5
deck.rotation.x = -Math.PI / 2
deck.updateMatrixWorld()
const mirror = deck.getRenderTarget()
mirror.texture.generateMipmaps = true
mirror.texture.minFilter = T.LinearMipmapLinearFilter

export function puddles(renderer, scene, camera, size, enabled) {
  // Unbind before rendering to this texture, including on a respawn.
  uniforms.wetGlass.value = null
  uniforms.wetEnabled.value = false
  if (!enabled || camera.position.y <= 0.5) return
  mirror.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2))
  deck.onBeforeRender(renderer, scene, camera)
  uniforms.wetGlass.value = mirror.texture
  uniforms.wetEnabled.value = true
}

// The wake follows the plan view. The body itself gets a separate perspective
// pass so the player can see the flanks turn and overlap as it rolls.
const beneath = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  minFilter: T.LinearMipmapLinearFilter,
  generateMipmaps: true,
})
const shadow = new T.WebGLRenderTarget(224, 320, {
  minFilter: T.LinearMipmapLinearFilter,
  generateMipmaps: true,
})
const below = new T.Scene()
const plan = { value: false }
const overhead = new T.OrthographicCamera(-14, 14, 20, -20, 0.1, 40)
overhead.position.set(0, 1, -16)
overhead.rotation.x = -Math.PI / 2
const uniforms = {
  wetMatrix: deck.material.uniforms.textureMatrix,
  wetGlass: { value: null },
  wetEnabled: { value: false },
  submerged: { value: beneath.texture },
  undertow: { value: shadow.texture },
  waveA: { value: null },
  waveB: { value: null },
  focus: { value: null },
  clock: { value: 0 },
  dim: { value: 0 },
}
let body

const projection = `
uniform sampler2D submerged, undertow, waveA, waveB, focus;
uniform float clock, dim;
uniform mat4 wetMatrix;
uniform sampler2D wetGlass;
uniform bool wetEnabled;

// Closest approach of the visible ray segment to an ellipsoidal light pool.
// The two banks are centred on bays 1 and 4 of the Blender rig.
float mist(vec3 endPoint, vec3 lamp){
  vec3 shape=vec3(1.28,1.09,.51);
  vec3 ray=(endPoint-cameraPosition)*shape;
  vec3 start=(cameraPosition-lamp)*shape;
  float t=clamp(-dot(start,ray)/max(.001,dot(ray,ray)),0.,1.);
  vec3 d=start+ray*t;
  return exp(-dot(d,d)*1.42);
}
float ballast(){
  float t=mod(clock+2.7,9.6);
  return 1.-.74*exp(-t*5.)*pow(abs(sin(t*32.)),4.);
}
vec3 haze(vec3 endPoint){
  return vec3(.023,.062,.079)*(mist(endPoint,vec3(-2.568,3.53,-8.))
       +ballast()*mist(endPoint,vec3(2.392,3.53,-24.)));
}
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
      if(bathPoint.z< -19.){
        float reach=length(bathPoint-vec3(2.392,3.66,-24.));
        outgoingLight*=mix(ballast(),1.,smoothstep(1.6,5.7,reach));
      }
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
      if(abs(bathPoint.y-.5)<.024){
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 V=normalize(cameraPosition-bathPoint);
        if(wetEnabled && N.y>.84){
          vec4 projected=wetMatrix*vec4(bathPoint.x,-bathPoint.z,0.,1.);
          // Pool water in broad depressions that cross grout joints.
          vec2 floorUV=bathPoint.xz*vec2(.069,.11);
          float basin=textureLod(waveA,floorUV,2.).r+.45*textureLod(waveB,floorUV*1.83,2.).g;
          float puddle=smoothstep(.746,.768,basin);
          float waterFilm=max(puddle,1.-smoothstep(.085,.36,roughnessFactor));
          vec2 st=projected.xy/projected.w+N.xz*mix(.024,.003,puddle);
          vec3 sheen=textureLod(wetGlass,st,.48+roughnessFactor*9.*(1.-puddle)).rgb;
          float grazing=pow(1.-max(dot(V,N),0.),3.);
          outgoingLight*=1.-puddle*.27;
          outgoingLight+=sheen*(.043+.49*waterFilm)*(.54+grazing);
        }
        // Light leaking up from the edge lamps makes the coping readable
        // even in the unlit bays. Keep the grout and wet material visible.
        outgoingLight+=vec3(.048,.114,.13)*diffuseColor.rgb*(1.-.59*max(0.,N.y));
      }
      outgoingLight+=haze(bathPoint);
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
    uniforms: { clock: uniforms.clock, focus: uniforms.focus, plan },
    vertexShader: `
      uniform bool plan;
      uniform float clock;
      varying vec3 world, skinNormal;
      varying float axial, crown;
      void main(){
        vec3 p=position;
        axial=-p.z;
        crown=smoothstep(-6.3,-4.4,p.y);
        // A travelling lateral bend and a slower roll. Carry the normals
        // along with the cross-section, including the slope of the bend.
        float u=.17*axial+clock*.92;
        float angle=.23*sin(u*.61);
        mat2 roll=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
        p.y+=11.4;
        p.xy=roll*p.xy;
        vec2 bent=p.xy;
        p.xy+=vec2(1.38*sin(u),.37*cos(u)-11.4);
        vec2 slope=.17*(vec2(1.38*cos(u),-.37*sin(u))
                    +.23*.61*cos(.61*u)*vec2(-bent.y,bent.x));
        vec2 n=roll*normal.xy;
        skinNormal=mat3(modelMatrix)*vec3(n,normal.z+dot(n,slope));
        world=(modelMatrix*vec4(p,1.)).xyz;
        vec3 apparent=world;
        // Compress vertical distances for the apparent depth through water.
        if(!plan) apparent.y*=.52;
        gl_Position=projectionMatrix*viewMatrix*vec4(apparent,1.);
      }`,
    fragmentShader: `
      uniform bool plan;
      uniform float clock;
      uniform sampler2D focus;
      varying vec3 world, skinNormal;
      varying float axial, crown;
      void main(){
        float deep=-world.y;
        if(plan){
          gl_FragColor=vec4(1.-smoothstep(9.,16.,deep),0.,0.,1.);
          return;
        }
        vec3 n=normalize(skinNormal);
        vec3 eye=normalize(cameraPosition-world);
        vec3 key=normalize(vec3(-.61,.61,-.72));
        float back=max(0.,dot(n,key));
        float grazing=pow(1.-max(dot(n,eye),0.),2.5);
        float glint=pow(max(0.,dot(n,normalize(eye+key))),18.);
        float fade=exp(-.21*max(deep-4.,0.)-.042*length(cameraPosition-world));
        vec2 q=world.xz+world.y*vec2(.74,.61);
        float beams=texture2D(focus,q*.075+clock*.015).r
                   +texture2D(focus,q.yx*.12-clock*.019).r;
        float wash=.68+.32*sin(world.z*.61+world.x*.36+clock*.31);
        float light=(.245*back*back+.44*glint+.29*grazing*max(n.y+.55,0.))
                    *fade*wash*(.83+.46*beams);
        // The upper edge turns into the light before the flank. Let the
        // long dorsal keel catch a cool rim, then recede into depth fog.
        float rim=(.19*crown+.095*grazing)*fade*(.42+.58*max(n.y,0.));
        vec3 skin=vec3(.001,.003,.006)+vec3(.24,.75,.82)*light+vec3(.58,.84,.88)*rim;
        float visibility=(1.-smoothstep(10.,15.,deep))*(1.-smoothstep(68.,111.,abs(axial)))
                       *(1.-smoothstep(17.,43.,length(cameraPosition-world)));
        gl_FragColor=vec4(skin,1.)*visibility;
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

export function passage(renderer, camera, size, t, darkness) {
  uniforms.clock.value = t
  uniforms.dim.value = darkness
  const phase = t % 36
  // Sweep diagonally past the first jumps. Descend before the path resets.
  const dive = 1 - T.MathUtils.smoothstep(phase, 0, 3) + T.MathUtils.smoothstep(phase, 24, 32)
  body.rotation.y = 1.04
  body.position.set(-1.1 - 2.6 * (phase - 7), -48 * dive, -15 + 0.29 * (phase - 7))
  const alpha = renderer.getClearAlpha()
  renderer.setClearAlpha(0)
  plan.value = true
  renderer.setRenderTarget(shadow)
  renderer.render(below, overhead)
  plan.value = false
  beneath.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2))
  renderer.setRenderTarget(beneath)
  renderer.render(below, camera)
  renderer.setClearAlpha(alpha)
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
      vec2 n=waves*(.29+.4*wake)+slope*(.68+crest*.76);
      vec2 offset=n*.061*sqrt(abs(eye.y));
      float surface=linearZ(gl_FragCoord.z);
      float depth=linearZ(texture2D(depthTex,uv+offset).r)-surface;
      if(depth<0.){
        offset=vec2(0.);
        depth=linearZ(texture2D(depthTex,uv).r)-surface;
      }
      vec3 bed=texture2D(viewTex,uv+offset).rgb;
      vec3 trans=exp(-max(depth,0.)*vec3(.56,.15,.17));
      vec3 pool=bed*trans+vec3(.001,.029,.036)*(1.-trans);
      // The floor and lane lines remain a thin, translucent layer above it.
      vec4 form=textureLod(submerged,uv+offset*.54,1.07+smoothstep(5.,23.,surface));
      float pane=smoothstep(.15,1.3,depth)*(1.-smoothstep(10.,26.,surface));
      float veil=form.a*pane;
      pool=pool*(1.-veil*.9)+form.rgb*pane;
      vec3 reflected=reflectOn ? texture2D(tDiffuse,proj.xy/proj.w+n*.077).rgb : vec3(.016,.033,.04);
      float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(n.x,1.,n.y))),0.,1.),4.);
      pool=mix(pool,reflected,(.155+.82*fresnel)*(1.-veil*.6));
      pool+=vec3(.092,.32,.31)*wake*pow(max(crest,0.),4.)*.073;
      pool+=haze(wp);
      pool*=1.-.95*dim;
      pool+=rise*bed*vec3(.54,.65,.57)*smoothstep(.6,1.2,bed.r);
      gl_FragColor=vec4(mix(pool,vec3(.01,.03,.045),smoothstep(12.,55.,distance(cameraPosition,wp))*.68),1.);
    }`,
  })
}
