import * as T from 'three'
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

// Shadows and displaced particles follow the plan view. The body itself gets a separate perspective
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
const overhead = new T.OrthographicCamera(-14, 14, 20, -20, 0.1, 130)
overhead.position.set(0, 1, -16)
overhead.rotation.x = -Math.PI / 2
export const uniforms = {
  resolution: { value: new T.Vector2() },
  poolLength: { value: 32 },
  ceiling: { value: 3.88 },
  probePosition: { value: new T.Vector3() },
  warning: { value: 0 },
  // Contact darkening at the submerged collars of the six toys.
  toys: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
  toyCount: { value: 0 },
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
const warningTarget = new T.Vector3()
const kits = new WeakMap()
let active

const projection = `
uniform sampler2D submerged, undertow, waveA, waveB, focus;
uniform float clock, dim, poolLength, ceiling;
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
vec2 mass(vec2 p, float blur){
  return textureLod(undertow,vec2(.5)+vec2(p.x/28.,(p.y+poolLength*.5)/(poolLength+8.)),blur).rg;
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
        float shade=mass(p,2.).x;
        // Oblique projection keeps the moving highlights on vertical surfaces too.
        vec2 q=p+bathPoint.y*vec2(.74,.61);
        vec2 bend=ripple(q*.47);
        float light=texture2D(focus,q*.171+bend*.086+clock*.003).r
                   +texture2D(focus,q.yx*.218-bend*.052-clock*.004).r;
        float wet=1.-smoothstep(-.15,1.25,bathPoint.y);
        outgoingLight+=vec3(.053,.17,.14)*max(light-.32,0.)*wet*clamp(length(outgoingLight)*3.,.12,1.)*(1.-dim)*(1.-shade);
        outgoingLight*=mix(vec3(1.),vec3(.24,.85,.82),wet*.53);
        outgoingLight*=1.-.59*shade*(1.-smoothstep(-1.,.08,bathPoint.y));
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

// The deep pass stores distance to the first occluder, irradiance on its
// dorsal folds, warning light and coverage. Integrate the remaining column
// of water front to back. The same shaft field continues outside the flume.
const column = `
vec3 hash3(vec3 p) {
  p=fract(p*vec3(.1031,.103,.0973));
  p+=dot(p,p.yxz+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}
vec3 scatter(vec3 origin,vec3 ray,vec4 form,float wake,bool windowView){
  float hit=form.r/max(.001,form.a);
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
    shafts*=1.-.84*form.a*smoothstep(hit*.37,hit+.01,t);
    float unblocked=1.-form.a*smoothstep(hit-1.,hit+1.,t);
    if(!windowView){
      float shade=mass(light,2.).r;
      shafts*=1.-shade*smoothstep(11.,23.,depth);
    }
    // Sparse motes drift with the displaced water. Sample a plane across
    // each stratum rather than a screen-space overlay.
    vec3 layer=origin+(float(i)+.5)*2.06*ray;
    vec2 sheet=windowView?layer.xy:layer.xz;
    sheet+=vec2(.019,-.036)*clock+wake*.23*sin(sheet.yx+clock*.8);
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
        vec4 form=textureLod(submerged,gl_FragCoord.xy/resolution,1.92);
        float up=smoothstep(-.65,.74,ray.y);
        vec3 blue=mix(vec3(.001,.006,.019),vec3(.004,.082,.137),up);
        vec3 abyss=blue*(1.-.92*form.a)+vec3(.014,.14,.25)*form.g;
        abyss+=scatter(cameraPosition,ray,form,1.,true);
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
  const body = hall.getObjectByName('Undertow')
  body.material = new T.ShaderMaterial({
    uniforms: {
      clock: uniforms.clock,
      focus: uniforms.focus,
      plan,
      warning: uniforms.warning,
      depthScale: { value: 1 },
      direct: { value: false },
      windowView: { value: false },
    },
    vertexShader: `
      #include <common>
      uniform bool plan,direct,windowView;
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
        skinNormal=inverseTransformDirection(normalMatrix*vec3(n,normal.z+dot(n,slope)),viewMatrix);
        world=(modelMatrix*vec4(p,1.)).xyz;
        vec3 apparent=world;
        // Compress vertical distances for the apparent depth through water.
        if(!plan && !direct && !windowView) apparent.y*=.56;
        gl_Position=projectionMatrix*viewMatrix*vec4(apparent,1.);
      }`,
    fragmentShader: `
      uniform bool plan,direct,windowView;
      uniform float clock, depthScale;
      uniform sampler2D focus;
      uniform float warning;
      varying vec3 world, skinNormal;
      varying float axial, crown;
      void main(){
        float deep=(direct || windowView) ? length(world-cameraPosition)*.36/depthScale : (-world.y-6.)/depthScale;
        if(plan){
          gl_FragColor=vec4(1.-smoothstep(9.,16.,deep),0.,0.,1.);
          return;
        }
        vec3 n=normalize(skinNormal);
        vec3 eye=normalize(cameraPosition-world);
        vec3 key=normalize(vec3(-.61,.61,-.72));
        float back=max(0.,dot(n,key));
        float grazing=pow(1.-clamp(dot(n,eye),0.,1.),2.5);
        float glint=pow(max(0.,dot(n,normalize(eye+key))),18.);
        float fade=exp(-.145*max(deep-4.,0.)-.026*length(cameraPosition-world)/depthScale);
        vec2 q=world.xz+world.y*vec2(.74,.61);
        float beams=texture2D(focus,q*.075+clock*.004).r
                   +texture2D(focus,q.yx*.12-clock*.005).r;
        float wash=.68+.32*sin(world.z*.61+world.x*.36+clock*.31);
        float light=(.245*back*back+.44*glint+.29*grazing*max(n.y+.55,0.))
                    *fade*wash*(.83+.46*beams);
        // The upper edge turns into the light before the flank. Let the
        // long dorsal keel catch a cool rim, then recede into depth fog.
        float rim=(.19*crown+.095*grazing)*fade*(.42+.58*max(n.y,0.));
        vec3 skin=vec3(.001,.009,.016)+vec3(.24,.75,.82)*light+vec3(.58,.84,.88)*rim;
        float visibility=(1.-smoothstep(11.,17.,deep))*(1.-smoothstep(68.,111.,abs(axial)))
                       *(1.-smoothstep(25.,62.,length(cameraPosition-world)/depthScale));
        if(direct){
          vec3 abyss=vec3(.002,.017,.039);
          gl_FragColor=vec4(mix(abyss,skin*vec3(.15,.49,.76),visibility*.72),1.);
        }else{
          float distanceAlong=windowView ? length(world-cameraPosition) : -world.y;
          float signal=(light+rim)*(.85+.35*wash);
          float pale=warning*(.22+.56*back+.15*crown);
          gl_FragColor=vec4(distanceAlong,signal,pale,1.)*visibility;
        }
      }`,
  })
  body.removeFromParent()
  // Animated vertices, including the compressed depth, leave the static bounds.
  body.frustumCulled = false
  const outside = body.clone()
  outside.name = 'Outside'
  outside.material = new T.ShaderMaterial({
    uniforms: { ...body.material.uniforms, direct: { value: true } },
    vertexShader: body.material.vertexShader,
    fragmentShader: body.material.fragmentShader,
  })
  outside.raycast = () => {}
  outside.visible = false
  kits.set(hall, { a, b, c, body, outside, templates })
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
  hall.add(outside)
  return hall
}

// A background load must never replace textures or move the active body.
export function activateBath(hall, n) {
  active = kits.get(hall)
  const { a, b, c, body, outside } = active
  below.clear()
  below.add(body)
  outside.visible = false
  uniforms.waveA.value = a
  uniforms.waveB.value = b
  uniforms.focus.value = c
  const length = n === 4 ? 43 : hall.getObjectByName('room').userData.length
  uniforms.poolLength.value = length
  uniforms.ceiling.value = [0, 3.88, 4.56, 6.24, 16.6][n]
  uniforms.probePosition.value.set(0, n === 4 ? 8 : 1.6, -length * 0.45)
  overhead.top = length / 2 + 4
  overhead.bottom = -overhead.top
  overhead.position.z = -length / 2
  overhead.updateProjectionMatrix()
  shadow.setSize(224, 8 * (length + 8))
  return active
}

export function passage(renderer, camera, size, p, room, darkness) {
  const { body, outside } = active
  const t = p.time + p.death
  uniforms.clock.value = t
  uniforms.dim.value = darkness
  const warning = T.MathUtils.smoothstep(p.stare, 5.1, 6)
  uniforms.warning.value = warning
  uniforms.resolution.value.copy(size)
  outside.visible = !!p.death
  if (p.death) {
    outside.rotation.y = 1.4
    outside.position.set(p.x + 12 - p.death * 26, 1, -p.s - 4)
    outside.scale.set(1, 0.55, 1)
  }
  const phase = t % (room === 2 ? 52 : 36)
  let dive = 1 - T.MathUtils.smoothstep(phase, 0, 3) + T.MathUtils.smoothstep(phase, 24, 32)
  // The back alone is wider than the hall, with hundreds of metres of
  // spine passing below the tiles. Only a small part crosses the light.
  body.scale.set(2.85, 2.18, 1.76)
  if (room === 2) {
    // The crest sweeps past lane two during the scripted rope wake.
    dive = 1 - T.MathUtils.smoothstep(phase, 0, 5) + T.MathUtils.smoothstep(phase, 42, 51)
    body.rotation.y = 0.025
    body.position.set(-9, -7 - 96 * dive, 29 - phase * 6.2)
  } else if (room === 3) {
    body.scale.x = 3.27
    body.rotation.y = -1.21
    body.position.set(3.4 * (phase - 12), -8 - 96 * dive, -43)
  } else if (room === 4) {
    body.rotation.y = 0.68
    body.position.set(25 - 3 * phase, -9 - 96 * dive, -22 - 0.61 * phase)
  } else {
    body.rotation.y = 1.04
    body.position.set(-1.1 - 4.1 * (phase - 7), -6 - 96 * dive, -27 + 0.43 * (phase - 7))
  }
  const windowView = room === 4 && p.s > 41
  body.material.uniforms.windowView.value = windowView
  if (windowView) {
    body.rotation.y = 1.36
    body.scale.set(1.7, 1.64, 1.86)
    body.position.set(7 - 12 * (p.ride - 3), 9, -81)
  }
  if (warning > 0) {
    body.position.lerp(warningTarget.set(p.x, 2, -p.s - 4), warning)
    body.scale.y += warning * (1 - body.scale.y)
  }
  body.material.uniforms.depthScale.value = body.scale.y
  const alpha = renderer.getClearAlpha()
  renderer.setClearAlpha(0)
  if (!windowView) {
    plan.value = true
    renderer.setRenderTarget(shadow)
    renderer.render(below, overhead)
    plan.value = false
  }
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
      column +
      `
    uniform sampler2D tDiffuse,viewTex,depthTex;
    uniform bool reflectOn;
    uniform float rise;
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
      float edge=mass(p,3.).x;
      float wake=4.*edge*(1.-edge);
      vec2 n=waves*.078;
      vec2 offset=n*.044*sqrt(abs(eye.y));
      float surface=linearZ(gl_FragCoord.z);
      float depth=linearZ(texture2D(depthTex,uv+offset).r)-surface;
      if(depth<0.){
        offset=vec2(0.);
        depth=linearZ(texture2D(depthTex,uv).r)-surface;
      }
      vec3 bed=texture2D(viewTex,uv+offset).rgb;
      vec3 trans=exp(-max(depth,0.)*vec3(.74,.36,.35));
      vec3 pool=bed*trans+vec3(.003,.112,.131)*(1.-trans);
      vec4 form=textureLod(submerged,uv+offset*.54,2.56+smoothstep(5.,23.,surface));
      float pane=smoothstep(.32,1.82,depth)*(1.-smoothstep(10.,30.,surface));
      float veil=form.a*pane;
      // Intersect the apparent ray with successive layers below the tile.
      vec3 ray=-eye*(.56/max(.26,eye.y));
      ray.y=-1.;
      vec3 shafts=scatter(wp,ray,form,wake,false);
      pool*=1.-veil*.69;
      pool+=pane*(shafts+vec3(.09,.33,.37)*form.g);
      vec3 reflected=reflectOn ? texture2D(tDiffuse,proj.xy/proj.w+n*.077).rgb : vec3(.24,.47,.49);
      float fresnel=pow(1.-clamp(dot(eye,normalize(vec3(n.x,1.,n.y))),0.,1.),4.);
      pool=mix(pool,reflected,(.067+.82*fresnel)*(1.-veil*.66));
      for(int i=0;i<toyCount;i++){
        vec4 toy=toys[i];
        vec2 delta=abs(p-toy.xy);
        float dist=toy.z<0.?abs(length(delta)-.68)-.19
                             :length(max(delta-vec2(toy.z,toy.w),0.));
        pool*=1.-.52*(1.-smoothstep(0.,.18,dist));
      }
      pool+=haze(wp);
      pool*=1.-.95*dim;
      pool+=rise*vec3(.56,.82,.68)*form.b*pane;
      gl_FragColor=vec4(mix(pool,vec3(.71,.8,.73),smoothstep(12.,65.,distance(cameraPosition,wp))*.68),1.);
    }`,
  })
}
