import * as T from 'three'
import { submerged } from './ocean.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// The main decks share one height. Capture their view of the fixtures once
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

export const uniforms = {
  resolution: { value: new T.Vector2() },
  poolLength: { value: 32 },
  ceiling: { value: 3.88 },
  probePosition: { value: new T.Vector3() },
  // Contact darkening at the submerged collars of the six toys.
  toys: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
  toyCount: { value: 0 },
  wetMatrix: deck.material.uniforms.textureMatrix,
  wetGlass: { value: null },
  wetEnabled: { value: false },
  submerged,
  waveA: { value: null },
  waveB: { value: null },
  focus: { value: null },
  clock: { value: 0 },
}
const kits = new WeakMap()

const projection = `
uniform sampler2D submerged, waveA, waveB, focus;
uniform float clock, poolLength, ceiling;
uniform vec2 resolution;
uniform vec3 probePosition;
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
vec3 haze(vec3 endPoint){
  if(ceiling>4.)return vec3(0.);
  return vec3(.023,.062,.079)*(mist(endPoint,vec3(-2.568,3.53,-8.))
       +mist(endPoint,vec3(2.392,3.53,-24.)));
}
vec2 ripple(vec2 p) {
  vec2 a = texture2D(waveA,p*.19+clock*vec2(.004,.002)).rg;
  vec2 b = texture2D(waveB,p.yx*.29-clock*vec2(.003,.005)).gr;
  return a+b-1.;
}`

function glaze(material, lightMap, corners) {
  const m = material.clone()
  if (lightMap) {
    m.lightMap = lightMap
    // Cycles diffuse radiance, stored 2.5 stops down. Three expects irradiance.
    m.lightMapIntensity = Math.PI * 2 ** 2.5 * 0.78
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
      vec3 limit=mix(vec3(-8.8,-3.,-poolLength),vec3(8.8,ceiling,0.),step(vec3(0.),reflectVec));
      vec3 d=(limit-bathPoint)/(reflectVec+vec3(1e-6));
      float travel=min(min(d.x,d.y),d.z);
      if(travel>0.) reflectVec=bathPoint+reflectVec*travel-probePosition;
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
      if(bathPoint.y<1.25 && bathPoint.z<0. && bathPoint.z>-poolLength){
        vec2 p=bathPoint.xz;
        // Oblique projection keeps the moving highlights on vertical surfaces too.
        vec2 q=p+bathPoint.y*vec2(.74,.61);
        vec2 bend=ripple(q*.47);
        float light=texture2D(focus,q*.171+bend*.086+clock*.003).r
                   +texture2D(focus,q.yx*.218-bend*.052-clock*.004).r;
        float wet=1.-smoothstep(-.15,1.25,bathPoint.y);
        outgoingLight+=vec3(.053,.17,.14)*max(light-.32,0.)*wet*clamp(length(outgoingLight)*3.,.12,1.);
        outgoingLight*=mix(vec3(1.),vec3(.24,.85,.82),wet*.53);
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
          float grazing=pow(1.-clamp(dot(V,N),0.,1.),3.);
          outgoingLight*=1.-puddle*.27;
          outgoingLight+=sheen*(.04+.24*waterFilm)*(.54+grazing);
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

// Integrate shafts and drifting particles only as far as the first obstruction.
const column = `
vec3 hash3(vec3 p) {
  p=fract(p*vec3(.1031,.103,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
vec3 scatter(vec3 origin,vec3 ray,float distanceToBody,bool windowView){
  float hit=distanceToBody*.18;
  vec3 sum=vec3(0.);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  vec3 loss=windowView?vec3(.29,.109,.082):vec3(.212,.076,.066);
  for(int i=0; i<20; i++){
    float t=(float(i)+.35+.3*jitter)*2.06;
    vec3 v=origin+t*ray;
    float depth=max(.0,-v.y);
    vec2 light=v.xz+vec2(.34,-.21)*depth;
    // Broken bands of light from the skylights and overhead strips.
    float bend=textureLod(waveA,light*.037+clock*.002,2.).r;
    float slot=abs(fract(light.x*.216+.12*bend)-.5);
    float beam=exp(-slot*slot*112.);
    float filaments=.5+.5*cos(56.*slot+6.*bend);
    float lens=textureLod(focus,light*vec2(.071,.028)+clock*.002,1.4).r;
    float shafts=(.018+beam)*(.28+lens*2.1)*(.37+filaments);
    float unblocked=1.-smoothstep(hit-1.,hit+1.,t);
    // Sparse motes drift with the displaced water. Sample a plane across
    // each stratum rather than a screen-space overlay.
    vec3 layer=origin+(float(i)+.5)*2.06*ray;
    vec2 sheet=windowView?layer.xy:layer.xz;
    sheet+=vec2(.019,-.036)*clock+.083*sin(sheet.yx+clock*.8);
    vec3 seed=hash3(vec3(floor(sheet),float(i)));
    float r=length(fract(sheet)-(.07+.86*seed.xy));
    float size=.008+.00165*t;
    float mote=(1.-smoothstep(size*.16,size,r))*step(.31,seed.z);
    vec3 trans=exp(-loss*t);
    sum+=unblocked*trans*((.078+1.58*mote)*shafts+.27*mote);
  }
  return sum*(windowView?vec3(.078,.48,.86):vec3(.29,.93,1.));
}`

function observationWindow() {
  return new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 pane;
      void main(){
        pane=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(pane,1.);
      }`,
    fragmentShader:
      projection +
      column +
      `
      varying vec3 pane;
      void main(){
        vec3 ray=normalize(pane-cameraPosition);
        vec4 form=textureLod(submerged,gl_FragCoord.xy/resolution,1.32);
        float up=smoothstep(-.65,.74,ray.y);
        vec3 blue=mix(vec3(.001,.006,.019),vec3(.004,.082,.137),up);
        float visibility=smoothstep(95.,188.,form.a)*(1.-smoothstep(218.,388.,form.a));
        vec3 abyss=mix(blue,form.rgb*vec3(.44,.62,.77),visibility);
        abyss+=scatter(cameraPosition,ray,mix(2000.,form.a,visibility),true);
        float ring=abs(fract(-pane.z*.25)-.5);
        float rails=pow(abs(pane.x)/1.61,12.);
        abyss+=vec3(.022,.046,.065)*(.32*rails+pow(2.*ring,24.));
        gl_FragColor=vec4(abyss,1.);
      }`,
  })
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
  const templates = {}
  for (const name of ['Rope', 'Raft', 'Noodle', 'Ring']) {
    const model = hall.getObjectByName(name)
    if (!model) continue
    templates[name.toLowerCase()] = model.removeFromParent()
    model.traverse((o) => {
      if (!o.isMesh) return
      const m = (o.material = o.material.clone())
      m.emissive.copy(m.color).multiplyScalar(0.43)
      m.emissiveMap = m.map
    })
  }
  kits.set(hall, { a, b, c, templates })
  hall.traverse((o) => {
    if (!o.isMesh) return
    if (o.name === 'Glass') {
      o.material = observationWindow()
      o.raycast = () => {}
      return
    }
    if (o.material.name === 'Spray') {
      const m = o.material
      m.transparent = true
      m.depthWrite = false
      m.onBeforeCompile = (shader) => {
        shader.uniforms.clock = uniforms.clock
        shader.vertexShader =
          'uniform float clock; varying float stream;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
          #include <begin_vertex>
          stream=sin(position.y*21.+position.x*15.+clock*18.);
          transformed.x+=.009*stream;
        `,
          )
        shader.fragmentShader =
          'varying float stream;\n' +
          shader.fragmentShader.replace(
            '#include <opaque_fragment>',
            `
          diffuseColor.a=.45+.21*stream;
          outgoingLight+=vec3(.23,.41,.51)*max(stream,0.);
          #include <opaque_fragment>
        `,
          )
      }
      o.raycast = () => {}
      return
    }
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

// A background load must never replace textures or move the active body.
export function activateBath(hall, n) {
  const active = kits.get(hall)
  const { a, b, c } = active
  uniforms.waveA.value = a
  uniforms.waveB.value = b
  uniforms.focus.value = c
  const length = n === 4 ? 43 : hall.getObjectByName('room').userData.length
  uniforms.poolLength.value = length
  uniforms.ceiling.value = [0, 3.88, 4.56, 6.24, 16.6][n]
  uniforms.probePosition.value.set(0, n === 4 ? 8 : 1.6, -length * 0.45)
  return active
}

export function poolMaterial(base) {
  return new T.ShaderMaterial({
    uniforms: { ...base.uniforms, ...uniforms },
    vertexShader: base.vertexShader,
    fragmentShader:
      projection +
      column +
      `
    uniform sampler2D tDiffuse,viewTex,depthTex;
    uniform bool reflectOn;
    uniform int toyCount;
    uniform vec4 toys[6];
    uniform vec2 size;
    varying vec4 proj;
    varying vec3 wp;
    float linearZ(float d){return .035/(1.-d*.9999);}
    void main(){
      vec3 eye=normalize(cameraPosition-wp);
      vec2 p=wp.xz;
      vec2 uv=gl_FragCoord.xy/size;
      vec2 waves=ripple(p);
      vec2 n=waves*.078;
      vec2 offset=n*.044*sqrt(abs(eye.y));
      float surface=linearZ(gl_FragCoord.z);
      float depth=linearZ(texture2D(depthTex,uv+offset).r)-surface;
      if(depth<0.){
        offset=vec2(0.);
        depth=linearZ(texture2D(depthTex,uv).r)-surface;
      }
      vec3 bed=texture2D(viewTex,uv+offset).rgb;
      // No pool bed. Only actual structure intersecting the refracted
      // ray (a pier, the rim, a toy) can interrupt the ocean view.
      float dist=textureLod(submerged,uv+offset,0.).a;
      vec4 form=textureLod(submerged,uv+offset,.26+1.45*smoothstep(70.,296.,dist));
      float hit=form.a>1.?form.a:2000.;
      vec3 ocean=form.rgb;
      vec3 ray=-eye;
      vec3 shafts=scatter(wp,ray,hit,false);
      vec3 trans=exp(-max(depth,0.)*vec3(1.36,.85,.87));
      vec3 pool=mix(ocean+.72*shafts,bed,trans);
      vec3 reflected=reflectOn ? texture2D(tDiffuse,proj.xy/proj.w+n*.077).rgb : vec3(.24,.47,.49);
      float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(n.x,1.,n.y))),0.,1.),4.);
      pool=mix(pool,reflected,(.021+.84*fresnel));
      for(int i=0;i<toyCount;i++){
        vec4 toy=toys[i];
        vec2 delta=abs(p-toy.xy);
        float dist=toy.z<0.?abs(length(delta)-.68)-.19
                             :length(max(delta-vec2(toy.z,toy.w),0.));
        pool*=1.-.52*(1.-smoothstep(0.,.18,dist));
      }
      pool+=haze(wp);
      gl_FragColor=vec4(mix(pool,vec3(.71,.8,.73),smoothstep(12.,65.,distance(cameraPosition,wp))*.68),1.);
    }`,
  })
}
