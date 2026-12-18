import { foamMap } from './foam.js'
import { field, sampleField } from './surface.js'
import * as T from 'three'
import { submerged, aperture, toSculpt, smoothSampling } from './ocean.js'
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
  ...field,
  shift: { value: Array.from({ length: 17 }, () => new T.Vector3()) },
  lean: { value: Array.from({ length: 17 }, () => new T.Vector3()) },
  plant: { value: false },
  hallId: { value: 1 },
  shadowSteps: { value: 44 },
  roomTime: { value: 0 },
  doorLight: { value: 0 },
  resolution: { value: new T.Vector2() },
  poolLength: { value: 32 },
  ceiling: { value: 3.88 },
  probePosition: { value: new T.Vector3() },
  // Footprints for the meniscus around shallow floating hulls.
  toys: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
  toyCount: { value: 0 },
  lines: { value: new Float32Array(30) },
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

const projection =
  sampleField +
  `
uniform sampler2D submerged, waveA, waveB, focus;
uniform float clock, poolLength, ceiling;
uniform vec2 resolution;
uniform vec3 probePosition;
uniform mat4 wetMatrix;
uniform sampler2D wetGlass;
uniform bool wetEnabled,plant;
uniform int hallId,shadowSteps;
uniform float roomTime,doorLight;

// A front moves from the far wall towards the entrance, blanking each
// lamp in sequence. Keep enough reflected light for the edges of the route.
float stationLight(float station) {
  float t=mod(roomTime+station/4.5,18.);
  return 1.-.87*smoothstep(11.9,12.5,t)*(1.-smoothstep(15.,16.3,t));
}
float bank(float s) {
  if(hallId!=11) return 1.;
  // Blend overlapping light pools between fixtures, not at the lamp.
  float a=3.6*(floor(s/3.6-.5)+.5);
  return mix(stationLight(a),stationLight(a+3.6),smoothstep(.48,3.12,s-a));
}
// Modulate the broad fill in the bake, preserving the luminous fixtures.
// Spacings and offsets match the bays in halls.py, plant.py and deep.py.
vec3 bounceFalloff(vec3 p){
  float x=abs(p.x);
  float s=-p.z;
  if(hallId==13){
    float dy=mod(s+2.75,3.5)-1.75;
    float panel=exp(-.16*x*x-.26*dy*dy);
    vec2 bench=max(abs(vec2(p.x+2.28,s-4.65))-vec2(.16,.96),0.);
    float shade=exp(-dot(bench,bench)*13.)*(1.-smoothstep(.5,.74,p.y));
    float baseboard=exp(-7.*abs(p.y-.5)-6.*abs(x-3.1));
    return vec3(.38+.48*panel)*(1.-.69*shade-.43*baseboard);
  }
  if(hallId==8){
    float radius=length(vec2(x,s-16.));
    float cone=exp(-.105*(radius-13.)*(radius-13.));
    return mix(vec3(.31,.47,.51),vec3(.92),cone*(.67+.33*smoothstep(1.,16.,p.y)));
  }
  if(hallId>=9){
    float spacing=hallId==9?4.:hallId==10?7.65:hallId==11?3.6:8.;
    float dz=mod(s,spacing)-spacing*.5;
    float wash=exp(-.23*dz*dz-.18*max(0.,p.y));
    return mix(vec3(.54,.63,.69),vec3(1.,1.14,1.17),wash);
  }
  float bays=hallId==1?6.:hallId==2?18.:hallId==3?9.:hallId==6?6.:7.;
  float spacing=poolLength/bays;
  float dz=mod(s,spacing)-spacing*.5;
  float dx=plant?x-(hallId==6?3.:2.):min(x,abs(x-5.));
  float pool=exp(-.13*dx*dx-.19*dz*dz);
  float falloff=plant?.45:hallId==1?.69:.47;
  return mix(vec3(.89,.97,1.)*falloff,vec3(.86,.89,.87),pool);
}
float glow(vec2 p) {
  float spacing=hallId==9?4.:hallId==10?7.65:hallId==11?3.6:8.;
  float x=hallId==9?6.35:hallId==10?6.52:hallId==11?3.34:7.98;
  vec2 q=vec2(abs(p.x)-x,mod(-p.y,spacing)-spacing*.5);
  return exp(-dot(q,q)*.5)*bank(-p.y);
}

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
  vec2 a = texture2D(waveA,p*.082+clock*vec2(.00063,.00037)).rg;
  vec2 b = texture2D(waveB,p.yx*.11-clock*vec2(.00035,.00052)).gr;
  return (a+b-1.)*.19;
}`

function glaze(material, lightMap, corners) {
  const m = material.clone()
  m.userData.bath = true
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
      float width=hallId==8?16.:hallId==11?4.25:hallId==13?3.1:8.8;
      vec3 limit=mix(vec3(-width,-3.,-poolLength),vec3(width,ceiling,0.),step(vec3(0.),reflectVec));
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
      attribute vec4 rig;
      uniform vec3 shift[17], lean[17];
      #ifdef CORNER_BAKE
        attribute vec4 _irradiance;
        varying vec3 bounce;
      #endif
      \n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      if(rig.w>0.){
        int slot=int(rig.w);
        vec3 tilt=lean[slot];
        vec3 delta=shift[slot];
        delta.y+=dot(tilt.xy,vec2(rig.x,-rig.y));
        transformed+=delta*max(0.,1.-rig.z*tilt.z);
      }`,
        )
        .replace(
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
      outgoingLight*=mix(bounceFalloff(bathPoint),vec3(1.),smoothstep(1.8,4.,totalEmissiveRadiance.g));
      // Keep grout and wet detail on the brightest route tiles through ACES.
      if(bathPoint.y<1.1 && hallId<=4 && totalEmissiveRadiance.g<.1){
        outgoingLight/=1.+.27*max(0.,outgoingLight.g-.52);
      }
      if(plant && bathPoint.x>0. && bathPoint.z<0. && bathPoint.z>-5. && bathPoint.y>ceiling-1.3){
        // A single ballast flutters very occasionally.
        float pulse=smoothstep(.95,1.,sin(clock*.63)) * pow(abs(sin(clock*17.)),8.);
        outgoingLight*=1.-.18*pulse*step(2.,max(outgoingLight.g,outgoingLight.b));
      }
      if(hallId>=9 && hallId<=12){
        float light=bank(-bathPoint.z);
        float rim=glow(bathPoint.xz)*exp(-abs(bathPoint.y)*.88);
        outgoingLight*=mix(.16,1.,light);
        outgoingLight+=vec3(.09,.39,.54)*rim;
        if(hallId==11 && abs(bathPoint.x)<2.4 && bathPoint.z < -4. && bathPoint.z > -50.){
          outgoingLight*=.28;
          outgoingLight+=vec3(.023,.055,.069)*smoothstep(.47,.77,bathPoint.y);
        }
      }
      if(hallId!=13 && bathPoint.y<1.25 && bathPoint.z<0. && bathPoint.z>-poolLength){
        vec2 p=bathPoint.xz;
        // Oblique projection keeps the moving highlights on vertical surfaces too.
        vec2 q=p+bathPoint.y*vec2(.74,.61);
        vec2 bend=ripple(q*.47);
        float light=texture2D(focus,q*.171+bend*.057+clock*.00045).r
                   +texture2D(focus,q.yx*.218-bend*.04-clock*.00055).r;
        float wet=1.-smoothstep(-.15,1.25,bathPoint.y);
        outgoingLight+=vec3(.026,.082,.07)*max(light-.32,0.)*wet*clamp(length(outgoingLight)*3.,.12,1.);
        outgoingLight*=mix(vec3(1.),vec3(.24,.85,.82),wet*.53);
      }
      if(hallId!=13 && abs(bathPoint.y-.5)<.024){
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
          outgoingLight+=sheen*(.06+.35*waterFilm)*(.54+grazing);
        }
        // Light leaking up from the edge lamps makes the coping readable
        // even in the unlit bays. Keep the grout and wet material visible.
        outgoingLight+=vec3(.048,.114,.13)*diffuseColor.rgb*(1.-.59*max(0.,N.y));
      }
      // Micro-pitting in the glaze is only resolved within arm's reach.
      float nearTile=1.-smoothstep(1.4,5.8,length(cameraPosition-bathPoint));
      if(nearTile>0.){
        vec2 uvFine=bathPoint.xz+bathPoint.y*vec2(.41,.92);
        vec2 pore=texture2D(waveB,uvFine*1.65).rg-.5;
        outgoingLight*=1.+nearTile*clamp(.59*pore.x+.18*pore.y,-.11,.12);
      }
      if(hallId==13){
        vec3 toDoor=bathPoint-vec3(0.,.5,-8.);
        float spill=exp(-.11*toDoor.z*toDoor.z-1.3*toDoor.x*toDoor.x);
        outgoingLight+=vec3(.36,.65,.73)*spill*doorLight;
      }
      // Salt blooms on damp fasteners and brushed steel, strongest
      // near the splash zone. World coordinates keep the wear stationary.
      if(metalnessFactor>.45 && bathPoint.y<3.){
        vec2 st=bathPoint.xz+bathPoint.y*vec2(.33,1.);
        float salt=texture2D(waveB,st*1.42).x;
        float streak=texture2D(waveA,st*vec2(7.,.63)).y;
        float crust=smoothstep(.49,.67,salt*.61+streak*.39);
        outgoingLight=mix(outgoingLight,vec3(.096,.128,.116),crust*.28);
      }
      if(hallId!=13 && bathPoint.y<2. && bathPoint.y>0.){
        vec2 uvWater=basinUV(bathPoint);
        vec4 waterState=texture2D(heights, uvWater);
        vec2 normalWater=slope(uvWater);
        float runup=waterState.w;
        float along=dot(bathPoint.xz,vec2(1.,.93));
        vec2 trail=vec2(along*1.4,bathPoint.y*.24+roomTime*.16);
        vec2 bead=texture2D(waveB,trail).rg;
        float front=runup*(.91+.2*bead.x)+.014*(bead.y-.5);
        float depth=front-bathPoint.y;
        float film=smoothstep(-.012,.008,depth)*smoothstep(.002,.044,runup);
        float glisten=exp(-abs(depth)*124.)*smoothstep(.035,.2,runup);
        float streak=smoothstep(.55,.72,bead.x+.09*bead.y);
        outgoingLight*=1.-film*(.18+.19*streak);
        outgoingLight+=vec3(.37,.56,.58)*(glisten+.58*streak*film)*(.25+.75*bead.y);
        float caustic=texture2D(focus,.21*bathPoint.xz+normalWater*.25).r;
        outgoingLight+=vec3(.14,.33,.36)*caustic*min(1.,length(normalWater)*3.);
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
${smoothSampling}
// Store distance subtracted from 600 m. Clear texels (alpha 1) then
// recede into the deep when filtered instead of producing a near halo.
vec4 obstruction(vec2 uv){
  float depth=600.-bicubicLevel(submerged,uv,5).a;
  float blur=5.*smoothstep(43.,265.,depth);
  vec4 form=smoothLod(submerged,uv,blur);
  form.a=600.-form.a;
  return form;
}
// The coarse depth samples measure the space occupied behind a ray.
// Use the gradient to push suspended matter away from the advancing front.
vec3 scatter(vec3 origin,vec3 ray,float distanceToBody,bool windowView,vec2 uv){
  float hit=distanceToBody;
  vec2 stepUV=vec2(.046,0.);
  vec2 gradient=vec2(
    bicubicLevel(submerged,uv+stepUV.xy,5).a-bicubicLevel(submerged,uv-stepUV.xy,5).a,
    bicubicLevel(submerged,uv+stepUV.yx,5).a-bicubicLevel(submerged,uv-stepUV.yx,5).a);
  float pressure=exp(-hit*.006);
  // The darkest part of a shaft is over the mass. Some of the lost
  // light scatters into adjacent, unobstructed columns.
  float openSea=smoothstep(140.,460.,hit);
  float fringe=length(gradient)/(80.+length(gradient))*openSea;
  float scatterGain=mix(.66,1.16,openSea)+.18*fringe;
  vec2 outward=pressure*(-gradient/(60.+length(gradient))+.62*(uv-.5));
  // Unproject the screen gradient and sample upstream in world space.
  vec3 flow=vec3(outward,0.)*mat3(viewMatrix);
  vec3 sum=vec3(0.);
  float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
  vec3 loss=windowView?vec3(.024,.011,.008):vec3(.024,.0096,.0072);
  int steps=shadowSteps;
  for(int i=0;i<steps;i++){
    float u=(float(i)+.395+.21*jitter)/float(steps);
    float t=310.*u*u;
    if(t>hit+15.) break;
    float dt=620.*u/float(steps);
    vec3 v=origin+ray*t;
    vec2 light=v.xz-vec2(.34,-.21)*v.y;
    float wake=smoothstep(.08,.94,t/max(hit,1.));
    light-=(flow.xz-vec2(.34,-.21)*flow.y)*(1.+13.*wake);
    float bend=textureLod(waveA,light*.004+clock*.0008,2.).r;
    float slot=abs(fract(.02*light.x+.002*light.y+.18*bend+.055*sin(light.y*.072))-.5);
    float beam=exp(-slot*slot*59.);
    float lens=textureLod(focus,light*vec2(.005,.003)+clock*.00046,1.9).r;
    float filaments=.63+.37*cos(41.*slot+6.*bend);
    float shafts=beam*filaments*(.27+lens*2.38);
    float unblocked=1.-smoothstep(hit-dt,hit+dt,t);
    // More absorption in the penumbra, and complete occlusion at the hide.
    float penumbra=1.-.94*smoothstep(.03,.81,t/hit);
    vec3 layer=origin+ray*(310.*pow((float(i)+.5)/float(steps),2.));
    vec2 sheet=(windowView?layer.xy:layer.xz)*.14;
    sheet+=vec2(.009,-.012)*clock+.074*sin(sheet.yx+clock*.18);
    sheet-=(windowView?flow.xy:flow.xz)*(.39+2.*wake);
    vec3 seed=hash3(vec3(floor(sheet),float(i)));
    float r=length(fract(sheet)-(.08+.84*seed.xy));
    float size=.005+.00023*t;
    float mote=(1.-smoothstep(size*.12,size,r))*step(.53,seed.z);
    vec3 trans=exp(-loss*t);
    float scatterLight=(.00032+.0078*shafts)*scatterGain;
    sum+=unblocked*trans*penumbra*(scatterLight*dt+mote*(.18+1.86*shafts));
  }
  return sum*(windowView?vec3(.074,.47,.8):vec3(.21,.99,1.13));
}`

function observationWindow(shaft) {
  return new T.ShaderMaterial({
    uniforms: shaft ? { ...uniforms, submerged: aperture } : uniforms,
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
        vec2 uv=plant?vec2(.5+pane.x/14.5,.5+(pane.y-6.85)/7.):gl_FragCoord.xy/resolution;
        if(plant || cameraPosition.z < -39.){
          vec2 glass=ripple(pane.xy+pane.z*.26);
          vec4 animal=texture2D(submerged,uv+glass*.038);
          float empty=1.-smoothstep(1.,2.,animal.a);
          vec2 line=vec2(uv.x-.14*uv.y,uv.y*.064);
          float dust=texture2D(waveA,line*.73+clock*.0012).g;
          float rayBand=texture2D(waveB,line*.53+vec2(.04*dust,clock*.0008)).r;
          float fall=smoothstep(.04,.95,uv.y);
          vec3 volume=mix(vec3(.001,.015,.033),vec3(.024,.193,.223),fall);
          volume*=.81+1.55*(rayBand-.45)+.67*(dust-.48);
          float rear=smoothstep(.44,.99,uv.x);
          vec3 murk=vec3(.001,.014,.029);
          vec3 sea=mix(animal.rgb,volume,empty);
          if(!plant)sea=mix(sea,murk,.11+.54*rear+.19*(1.-fall));
          sea+=volume*(1.-empty)*(.027+.051*fall);
          float rib=abs(fract(-pane.z*.25)-.5);
          if(!plant)sea+=vec3(.06,.19,.22)*(pow(2.*rib,54.)+.28*pow(abs(pane.x)/1.61,8.));
          else {
            vec2 edge=min(uv,1.-uv);
            float shafts=texture2D(focus,vec2(uv.x-.16*uv.y,uv.y*.042)+clock*.002).r;
            sea*=vec3(.66,.81,.78)*(.46+.54*smoothstep(0.,.19,min(edge.x,edge.y)));
            sea+=vec3(.019,.089,.092)*shafts*(.18+empty);
            sea+=vec3(.065,.11,.12)*pow(max(0.,1.-abs(dot(ray,vec3(0.,0.,1.)))),5.);
          }
          gl_FragColor=vec4(sea+scatter(cameraPosition,ray,52.+empty*105.,true,uv)*(plant?.54:.24),1.);
          return;
        }
        vec4 form=obstruction(uv);
        float hit=form.a;
        vec3 abyss=form.rgb*vec3(.51,.79,.82);
        abyss+=scatter(cameraPosition,ray,hit,true,uv);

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
  for (const name of [
    'Rope',
    'Raft',
    'Noodle',
    'Ring',
    'Grille',
    'Pad',
    'Bank',
    'Wheel',
    'Board',
    'Leaf',
  ]) {
    const model = hall.getObjectByName(name)
    if (!model) continue
    templates[name.toLowerCase()] = model.removeFromParent()
    model.traverse((o) => {
      if (!o.isMesh) return
      const m = (o.material = o.material.clone())
      const rubber = ['Raft', 'Ring', 'Rope', 'Noodle', 'Pad'].includes(name)
      m.emissive
        .copy(m.color)
        .multiplyScalar(rubber ? 0.055 : name === 'Leaf' ? 0.065 : name === 'Board' ? 0.18 : 0.26)
      if (rubber) {
        m.roughness = name === 'Noodle' ? 0.71 : 0.27
        m.onBeforeCompile = (shader) => {
          shader.vertexShader =
            'varying vec3 rubberPoint;\n' +
            shader.vertexShader.replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\nrubberPoint=position;',
            )
          shader.fragmentShader =
            'varying vec3 rubberPoint;\n' +
            shader.fragmentShader.replace(
              '#include <opaque_fragment>',
              `
            float seam=abs(fract((rubberPoint.z+.09)*2.5)-.5);
            float grip=1.-smoothstep(.015,.037,seam);
            float fleck=fract(sin(dot(floor(rubberPoint.xz*245.),vec2(15.37,8.91)))*2831.);
            float up=inverseTransformDirection(normal,viewMatrix).y;
            outgoingLight*=(.86+.12*fleck-.21*grip)*(.63+.37*smoothstep(-.45,.76,up));
            #include <opaque_fragment>`,
            )
        }
      }
      m.emissiveMap = m.map
    })
  }
  kits.set(hall, { a, b, c, templates })
  hall.traverse((o) => {
    if (!o.isMesh) return
    if (o.name === 'Glass') {
      o.material = observationWindow(hall.getObjectByName('room').userData.shaft)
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
    o.raycast = () => {}
  })
  hall.userData.wheels = []
  for (const o of hall.children.filter((o) => o.name.startsWith('flywheel'))) {
    const wheel = templates.wheel.clone()
    wheel.scale.setScalar(1.74)
    wheel.position.copy(o.position)
    hall.add(wheel)
    hall.userData.wheels.push(wheel)
  }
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
  uniforms.hallId.value = n
  uniforms.plant.value = n >= 5 && n <= 8
  uniforms.ceiling.value = [
    0, 3.88, 4.56, 6.24, 16.6, 4.85, 9.4, 5.26, 17, 6.45, 8.2, 4.85, 17.6, 4.2,
  ][n]
  uniforms.probePosition.value.set(0, n === 4 || n === 8 ? 8 : 1.6, -length * 0.45)
  return active
}

export function poolMaterial(base) {
  return new T.ShaderMaterial({
    uniforms: { ...base.uniforms, ...uniforms, toSculpt, foamTex: { value: foamMap() } },
    vertexShader: base.vertexShader,
    fragmentShader:
      projection +
      column +
      `
    uniform sampler2D tDiffuse,viewTex,depthTex,currents,foamTex;
    uniform mat4 lens;
    uniform bool reflectOn;
    uniform mat4 toSculpt;
    uniform int toyCount;
    uniform float lines[30];
    uniform vec4 toys[6];
    uniform vec2 size;
    varying vec3 wp;
    float linearZ(float d){return .035/(1.-d*.9999);}
    float border(vec2 uv){
      vec2 d=min(uv,1.-uv);
      return smoothstep(.0,.055,min(d.x,d.y));
    }
    // Approximate the reflected point on the enclosure, then project
    // it into the reflected camera. Never smear a clamped border texel.
    vec3 reflectedLight(vec3 ray,float rough){
      vec3 environment=plant?vec3(.11,.16,.14):vec3(.15,.23,.25);
      if(!reflectOn)return environment;
      vec3 end=mix(vec3(extent.x,0.,-extent.z),vec3(extent.x+extent.y,ceiling,0.),step(vec3(0.),ray));
      vec3 dist=(end-wp)/(ray+1.e-6);
      float reach=min(min(dist.x,dist.z),ray.y>0.?dist.y:60.);
      vec3 hit=wp+ray*clamp(reach,.1,60.);
      vec4 clip=lens*viewMatrix*vec4(hit.x,-hit.y,hit.z,1.);
      vec2 planar=.5+vec2(-.5,.5)*clip.xy/max(.01,clip.w);
      vec3 color=mix(environment,textureLod(tDiffuse,planar,rough*3.65).rgb,border(planar));
      // Nearby decks and railings can lie well in front of that box.
      // Ray march only where the disturbed surface can see those hits.
      if(rough>.065 && ray.y>.02){
        vec3 start=(viewMatrix*vec4(wp,1.)).xyz;
        vec3 dir=mat3(viewMatrix)*ray;
        float t=.09, front=0.;
        for(int i=0;i<10;i++){
          vec3 pos=start+dir*t;
          vec4 q=lens*vec4(pos,1.);
          vec2 pt=q.xy*.5/max(.001,q.w)+.5;
          float fade=border(pt);
          if(q.w<=.035 || fade<=0.)break;
          float delta=q.w-linearZ(texture2D(depthTex,pt).r);
          if(delta>=0.){
            if(i>0 && delta<.1+.34*t){
              float interp=clamp(front/(front-delta-.0001),0.,1.);
              vec3 approx=start+dir*mix((t-.064)/1.44,t,interp);
              vec4 a=lens*vec4(approx,1.);
              vec2 uv=.5+.5*a.xy/a.w;
              float weight=1.-smoothstep(.06,.25+.12*t,abs(a.w-linearZ(texture2D(depthTex,uv).r)));
              color=mix(color,texture2D(viewTex,uv).rgb,fade*weight*(1.-.4*rough));
            }
            break;
          }
          front=delta;
          t=t*1.44+.064;
        }
      }
      return color;
    }
    void main(){
      vec3 eye=normalize(cameraPosition-wp);
      vec2 p=wp.xz;
      vec2 uv=gl_FragCoord.xy/size;
      vec2 waves=ripple(p);
      vec2 st=basinUV(wp);
      vec4 state=texture2D(heights,st);
      vec2 n=waves*.078+slope(st);
      if(hallId==10){
        float phase=(roomTime-wp.z/8.)*.78539816;
        n.y-=.3927*(wp.y-state.x)*sin(phase)/max(.1,cos(phase));
      }
      vec2 offset=clamp((mat3(viewMatrix)*vec3(n.x,0.,n.y)).xy,vec2(-.85),vec2(.85))*.058*sqrt(abs(eye.y));
      float surface=linearZ(gl_FragCoord.z);
      float depth=linearZ(texture2D(depthTex,uv+offset).r)-surface;
      if(depth<0.){
        offset=vec2(0.);
        depth=linearZ(texture2D(depthTex,uv).r)-surface;
      }
      vec3 structure=texture2D(viewTex,uv+offset).rgb;
      // Only an actual hit along the refracted ray interrupts the ocean.
      vec4 form=obstruction(uv+offset);
      float hit=form.a;
      vec3 ocean=form.rgb*mix(vec3(1.),vec3(.36,.48,.64),smoothstep(24.,130.,hit));
      vec3 shafts=scatter(wp,-eye,hit,false,uv+offset);
      float path=max(depth,0.)/max(.01,(mat3(viewMatrix)*eye).z);
      vec3 trans=exp(-path*vec3(1.38,.85,.87));
      vec3 deep=ocean+.91*shafts;
      if(plant)deep=deep*vec3(.84,.86,.63)+vec3(.01,.023,.011);
      vec3 pool=mix(deep,structure,trans);
      vec4 flow=texture2D(currents,st);
      vec2 material=p-flow.zw*vec2(1.,-1.);
      float churn=smoothstep(.012,.65,length(n)+abs(state.y)*.19+.16*length(flow.xy));
      // Fine capillary normals interrupt the reflected bands on steep faces.
      vec2 fine=texture2D(waveB,material*.64).rg-.5;
      vec3 N=normalize(vec3(n.x,1.,n.y)+vec3(fine.x,0.,fine.y)*(.34*churn));
      float facing=clamp(dot(eye,N),0.,1.);
      float fresnel=.0204+.9796*pow(1.-facing,5.);
      vec3 ray=reflect(-eye,N);
      float rough=.68*churn+.26*state.z;
      vec3 reflected=reflectedLight(ray,rough);
      // Compress reflected light banks at near-normal incidence so
      // the clear water does not acquire apparent lane stripes.
      reflected/=1.+reflected*(3.65*smoothstep(.34,.74,facing)*(1.-.72*churn));
      pool=mix(pool,reflected,fresnel*(1.-rough*.32));
      // Thin, backlit shoulders transmit more blue-green than the troughs.
      float crest=smoothstep(.018,.24,state.x)*smoothstep(.015,.43,length(n)+.24*state.z);
      // Thin refracting ridges on the shoulders of the long swell, before
      // there is enough compression for aeration.
      float shoulder=smoothstep(.018,.145,length(n))*(1.-smoothstep(.16,.48,length(n)));
      float lensing=clamp(.5+dot(n,vec2(-2.,3.5)),.0,1.);
      float lit=smoothstep(.015,.15,state.x)*shoulder*lensing;
      pool+=vec3(.018,.109,.12)*lit*(.6+.55*fine.x);
      pool+=vec3(.012,.144,.135)*crest*(.28+.72*(1.-facing));
      // A thin broken meniscus hugs the actual draft. The divider runs
      // repeat every ten metres, with a two metre opening at the joists.
      float edge=1.;
      if(hallId==2 && p.y<=-4. && p.y>=-104.){
        float run=floor((-p.y-4.)*.1);
        float s=8.+10.*run;
        int lane=int(clamp(round(p.x*.25)+1.,0.,2.));
        float line=lines[lane*10+min(9,int(run))];
         edge=length(max(abs(p-vec2(line,-s))-vec2(.047,3.99),0.));
      }
      for(int i=0;i<toyCount;i++){
        vec4 toy=toys[i];
        vec2 delta=abs(p-toy.xy);
        float dist=toy.z<0.?abs(abs(length(delta)-.68)-.19)
                             :length(max(delta-vec2(toy.z,toy.w),0.));
        edge=min(edge,dist);
      }
      if(edge<.14){
        float lace=textureLod(focus,p*1.8+waves*.13,1.).r;
        float film=1.-smoothstep(.003,.019+.028*lace,edge);
        pool*=.66+.34*smoothstep(.0,.14,edge);
        pool+=vec3(.47,.82,.84)*film*(.32+.76*lace);
      }
      if(hallId>=9){
        pool*=vec3(.75,.81,.99)*(.43+.57*bank(-wp.z));
        pool+=vec3(.13,.63,.94)*glow(p)*.84;
        if(hallId==10){
          // A broken line of reflected uplight makes the crest legible
          // against a flooded tray, even at a shallow viewing angle.
          float lens=texture2D(focus,p*vec2(.12,.28)+vec2(0.,-.16)*roomTime).r;
          float crest=smoothstep(.36,.52,wp.y+.06*lens);
          pool+=vec3(.062,.26,.38)*wp.y*wp.y+vec3(.15,.48,.48)*crest*(.12+.82*lens);
        }
      }
      // Comb material coordinates along the pressure front. Old foam
      // survives only in winding threads, with scattered bubble rims.
      vec2 coord=material*vec2(.34,.64)+.115*n+fine*.02;
      coord+=vec2(flow.y,flow.x)*.12;
      vec4 lace=texture2D(foamTex,coord);
      vec4 grains=texture2D(foamTex,material*1.24+lace.ra*.027);
      float marble=abs(fract(2.2*lace.r+.37*grains.a+1.85*state.z)-.5);
      float aeration=max(state.z,(1.-smoothstep(.01,.13,edge))*churn);
      float thread=1.-smoothstep(.006,.028+.093*aeration,marble);
      float fringe=smoothstep(.44,.83,lace.a+.36*grains.r+.16*aeration);
      float bubbles=grains.g*.75+lace.g*.42;
      float white=smoothstep(.025,.41,aeration)*fringe*(thread*.89+bubbles*.73);
      float trail=1.-smoothstep(.0,.041,abs(fract(1.7*aeration+.61*lace.a+.21*grains.r+.36*flow.y)-.5));
      white+=trail*fringe*smoothstep(.045,.18,aeration)*.42;
      float fresh=smoothstep(.68,1.,aeration)*smoothstep(.21,.8,abs(state.y));
      white+=.78*fresh*smoothstep(.31,.71,lace.r+grains.b*.29);
      pool=mix(pool,vec3(.83,1.08,1.11)*(.7+.47*grains.b),min(.96,white));
      pool+=haze(wp);
      // Opaque geometry leaves alpha at 1. Only visible water pixels
      // contribute exposure, independently of the final water colour.
      vec3 local=(toSculpt*vec4(cameraPosition-eye*hit,1.)).xyz;
      float head=smoothstep(-8.,-1.,local.z);
      float visible=(1.-smoothstep(90.,310.,hit))*smoothstep(.18,.52,facing)*(1.-trans.g);
      float danger=visible*mix(.55,1.,head)*smoothstep(.29,.58,facing);
      gl_FragColor=vec4(mix(pool,hallId>=9?vec3(.089,.19,.22):vec3(.71,.8,.73),smoothstep(12.,65.,distance(cameraPosition,wp))*.68),1.-danger);
    }`,
  })
}
