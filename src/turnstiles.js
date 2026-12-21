import { receiverMask } from './clusters.js'
import { reflectedSample } from './reconstruct.js'
import { hallBlock, rigSlots } from './hall-block.js'
import { motion, hingeShader, swayNormals, swayPosition } from './sway.js'
import { footprintShader, tracks } from './prints.js'
import { dew, moisture } from './glazing.js'
import { finish, surfaceHash, tileSurface } from './patina.js'
import { lighting, incident } from './lighting.js'
import { transport, columnLight } from './optics.js'
import { sediment } from './sediment.js'
import { bubbleDetail } from './foam.js'
import { field, sampleField } from './surface.js'
import * as T from 'three'
import { hideDepth, submerged, aperture, toSculpt, smoothSampling } from './ocean.js'
import { Reflector } from 'three/addons/objects/Reflector.js'

// The main decks share one height. Capture their view of the fixtures once
// per frame, with a mip chain to spread highlights across rougher glaze.
const deck = new Reflector(new T.PlaneGeometry(), { multisample: 0, clipBias: 0.001 })
deck.position.y = 0.5
deck.rotation.x = -Math.PI / 2
deck.updateMatrixWorld()
export const deckCamera = deck.camera
export const deckReflection = deck.getRenderTarget()
const mirror = deckReflection
mirror.texture.generateMipmaps = true
mirror.texture.minFilter = T.LinearMipmapLinearFilter

// The first hall has fixed fixtures. Reuse only at a stationary eye,
// and bound the age of reflected caustics to four simulation frames.
const lastEye = new T.Matrix4(),
  lastLens = new T.Matrix4()
let lastPlayer, lastTime
export function puddles(renderer, scene, camera, size, enabled, player) {
  // Unbind before rendering to this texture, including on a respawn.
  uniforms.wetGlass.value = null
  uniforms.wetEnabled.value = false
  if (!enabled || camera.position.y <= 0.5) {
    lastPlayer = null
    return
  }
  const width = Math.ceil(size.x / 2),
    height = Math.ceil(size.y / 2)
  if (
    !player ||
    player !== lastPlayer ||
    player.time < lastTime ||
    player.time - lastTime >= 1 / 15 ||
    mirror.width !== width ||
    mirror.height !== height ||
    !lastEye.equals(camera.matrixWorld) ||
    !lastLens.equals(camera.projectionMatrix)
  ) {
    mirror.setSize(width, height)
    deck.onBeforeRender(renderer, scene, camera)
    lastEye.copy(camera.matrixWorld)
    lastLens.copy(camera.projectionMatrix)
    lastPlayer = player
    lastTime = player?.time
  }
  uniforms.wetGlass.value = mirror.texture
  uniforms.wetEnabled.value = true
}

export const uniforms = {
  ...field,
  ...tracks,
  ...motion,
  ...lighting,
  reflectedRoom: { value: null },
  grasping: { value: false },
  claw: { value: Array.from({ length: 16 }, () => new T.Vector4()) },
  shift: { value: Array.from({ length: rigSlots }, () => new T.Vector3()) },
  lean: { value: Array.from({ length: rigSlots }, () => new T.Vector3()) },
  plant: { value: false },
  hallId: { value: 1 },
  shadowSteps: { value: 44 },
  roomTime: { value: 0 },
  doorLight: { value: 0 },
  resolution: { value: new T.Vector2() },
  airFog: { value: new T.Vector4() },
  poolLength: { value: 32 },
  ceiling: { value: 3.88 },
  probePosition: { value: new T.Vector3() },
  wetMatrix: deck.material.uniforms.textureMatrix,
  wetGlass: { value: null },
  wetEnabled: { value: false },
  hideDepth,
  submerged,
  waveA: { value: null },
  waveB: { value: null },
  clock: { value: 0 },
}
const kits = new WeakMap()

const projection =
  sampleField +
  incident +
  transport +
  `
uniform sampler2D submerged, waveA, waveB;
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
// Preserve Cycles diffuse and bounced illumination. The near LTC lights
// supply specular on statics, leaving full direct shading for moving props.
float glow(vec2 p) {
  float irr=sliceAt(vec2(p.x,-p.y),0.).r;
  return irr/(1.+irr);
}

// Integrate the dry side of the same volume up to the first visible
// surface. Keep the step length short near the eye, even in long halls.
vec3 haze(vec3 endPoint){
  vec3 ray=endPoint-cameraPosition;
  float dist=length(ray);
  float span=min(22.,dist);
  int count=shadowSteps/4;
  vec3 travel=ray*(span/max(.01,dist));
  vec2 inset=vec2(2.)/vec2(textureSize(volume,0));
  vec2 centre=vec2(bounds.x+bounds.y*.5,bounds.z*.5);
  float fog=0.;
  for(int i=0;i<count;i++){
    float u=(float(i)+.5)/float(count);
    vec3 at=cameraPosition+travel*(u*u);
    float layer=clamp(at.y/airStep,0.,7.);
    vec2 st=(vec2(at.x,-at.z)-centre)/bounds.yz+.5;
    vec2 fade=smoothstep(vec2(0.),vec2(.038),.5-abs(st-.5));
    st=clamp(st,inset,1.-inset);
    // Four air layers per texel. Only the middle interval
    // needs a second bilinear gather.
    int channel=int(layer)%4;
    vec2 uv=(st+vec2(step(4.,layer),3.))*.25;
    vec4 group=textureLod(volume,uv,0.);
    float upper=group[min(3,channel+1)];
    if(channel==3&&layer<4.)upper=textureLod(volume,uv+vec2(.25,0.),0.).x;
    float light=mix(group[channel],upper,fract(layer))*fade.x*fade.y;
    fog+=min(1.5,light)*u*exp(-.084*u*u*span);
  }
  return vec3(.0022,.0041,.0045)*fog*(2.*span/float(count));
}
`

function glaze(material, lightMap, corners, room) {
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
  // Share compiler variants across rooms with the same material branches.
  const flags = { ...m.defines, DRY_ROOM: room === 13 ? 1 : 0 }
  if (['ivory', 'wet'].includes(m.userData.finish)) flags.FIRED = 1
  if (m.metalness > 0.45) flags.PLATED = 1
  if (m.userData.finish === 'enamel' || m.name === 'Ring') flags.PAINTED = 1
  m.defines = flags
  if (corners) m.defines = { ...m.defines, CORNER_BAKE: 1 }
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    // Block members can still be enumerated by getActiveUniform. Avoid
    // Three flattening their arrays for null per-material locations.
    for (const key of ['shift', 'lean', 'claw', 'eyeshine', 'arms', 'suspension', 'cells'])
      delete shader.uniforms[key]
    shader.vertexShader =
      `varying vec3 bathPoint,originalPoint;
      ${hingeShader}
      attribute vec4 rig;
      ${hallBlock}
      #ifdef CORNER_BAKE
        attribute vec4 _irradiance;
        varying vec3 bounce;
      #endif
      \n` +
      shader.vertexShader
        .replace('#include <beginnormal_vertex>', swayNormals)
        .replace(
          '#include <begin_vertex>',
          `
      #include <begin_vertex>
      ${swayPosition}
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
      originalPoint=position;
      bathPoint=(modelMatrix*vec4(transformed,1.)).xyz;
      #ifdef CORNER_BAKE
        bounce=_irradiance.rgb;
      #endif
      `,
        )
    shader.fragmentShader =
      `varying vec3 bathPoint,originalPoint;
      uniform bool grasping;
      ${hallBlock}
      #ifdef CORNER_BAKE
        varying vec3 bounce;
      #endif
      \n` +
      projection.replace(
        'int count=shadowSteps/4;',
        'const int count=NUM_RECT_AREA_LIGHTS==8?11:4;',
      ) +
      receiverMask +
      surfaceHash +
      footprintShader +
      shader.fragmentShader
        // Both LTC lookup coordinates are receiver properties. Evaluate
        // once, before the unrolled lights diverge on the cluster mask.
        .replace(
          '#include <lights_physical_pars_fragment>',
          'vec4 ltcTransform,ltcAmplitude;\n' +
            T.ShaderChunk.lights_physical_pars_fragment
              .replace('texture2D( ltc_1, uv )', 'ltcTransform')
              .replace('texture2D( ltc_2, uv )', 'ltcAmplitude'),
        )
        .replace(
          '#include <lights_fragment_begin>',
          T.ShaderChunk.lights_fragment_begin
            .replace(
              'RectAreaLight rectAreaLight;',
              `RectAreaLight rectAreaLight;
           vec2 ltcCoord=LTC_Uv(geometryNormal,geometryViewDir,material.roughness);
           ltcTransform=texture2D(ltc_1,ltcCoord);
           ltcAmplitude=texture2D(ltc_2,ltcCoord);
           uint activeLights=lightsAt(cameraPosition+transpose(mat3(viewMatrix))*geometryPosition);`,
            )
            .replace(
              /RE_Direct_RectArea\( rectAreaLight,[^;]+;/,
              `
          {
            vec3 p0=rectAreaLight.position+rectAreaLight.halfWidth-rectAreaLight.halfHeight;
            vec3 p1=rectAreaLight.position-rectAreaLight.halfWidth-rectAreaLight.halfHeight;
            vec3 p3=rectAreaLight.position+rectAreaLight.halfWidth+rectAreaLight.halfHeight;
            if((activeLights & (1u<<uint(UNROLLED_LOOP_INDEX)))!=0u &&
               dot(cross(p1-p0,p3-p0),geometryPosition-p0)>=0.)
              $&
          }`,
            ),
        )
        .replace('#include <map_fragment>', tileSurface)
        .replace(
          '#include <roughnessmap_fragment>',
          finish +
            `
      vec3 restNormal=normalize(cross(dFdx(originalPoint),dFdy(originalPoint)));
      float pixel=max(.0013,length(fwidth(originalPoint.xz))*.52);
      float imprint=0.;
      if(hasTracks && restNormal.y>.85 && pixel<.024){
        imprint=transfer(originalPoint,pixel)*(1.-smoothstep(.009,.024,pixel));
        roughnessFactor=mix(roughnessFactor,.042,imprint);
        diffuseColor.rgb*=1.-(.52+.18*imprint)*imprint;
      }`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
      // Cycles supplies diffuse bounce. Let direct irradiance reach
      // wet vertical tile from the same fixtures seen in the mirror.
      vec3 glazedNormal=inverseTransformDirection(normal,viewMatrix);
      float upright=1.-smoothstep(.15,.72,abs(glazedNormal.y));
      reflectedLight.directDiffuse *= mix(.035,1.,upright);`,
        )
        .replace('#include <envmap_physical_pars_fragment>', ibl)
        .replace(
          '#include <opaque_fragment>',
          `
      #ifdef CORNER_BAKE
        outgoingLight+=diffuseColor.rgb*bounce*(1.-metalnessFactor)*.91;
      #endif
      outgoingLight*=mix(vec3(hallId==1?.93:hallId==13?.72:plant?.8:hallId>=9?1.14:.84),vec3(1.),smoothstep(1.8,4.,totalEmissiveRadiance.g));
      // Keep grout and wet detail on the brightest route tiles through ACES.
      if(bathPoint.y<1.1 && hallId<=4 && totalEmissiveRadiance.g<.1){
        outgoingLight/=1.+.27*max(0.,outgoingLight.g-.52);
      }
      vec4 waterState=vec4(0.);
      if((DRY_ROOM==0 && bathPoint.y<2.) || (hallId>=9 && hallId<=12))
        waterState=texture2D(heights,basinUV(bathPoint));
      if(hallId>=9 && hallId<=12){
        float light=bank(-bathPoint.z);
        float gap=abs(bathPoint.y-waterState.r);
        float rim=glow(bathPoint.xz)*exp(-gap*.88);
        outgoingLight*=mix(.16,1.,light);
        outgoingLight+=vec3(.09,.39,.54)*rim;
        if(hallId==11 && abs(bathPoint.x)<2.4 && bathPoint.z < -4. && bathPoint.z > -50.){
          outgoingLight*=.71;
          outgoingLight+=vec3(.021,.059,.07)*light*smoothstep(.47,.77,bathPoint.y);
        }
      }
      if(DRY_ROOM==0 && bathPoint.y<1.25 && bathPoint.z<0. && bathPoint.z>-poolLength){
        vec2 p=bathPoint.xz;
        float travel=abs(bathPoint.y-waterState.r);
        vec4 flux=incidentAt(vec3(p.x,-travel,p.y));
        float light=clamp(flux.a/max(.03,flux.r)-1.,0.,1.);
        outgoingLight+=vec3(.028,.106,.099)*light*min(2.,flux.a)*transmission(travel/toEmitter(flux).y);
      }
      if(DRY_ROOM==0 && abs(bathPoint.y-.5)<.047){
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 V=normalize(cameraPosition-bathPoint);
        if(wetEnabled && N.y>.84){
          vec4 projected=wetMatrix*vec4(bathPoint.x,-bathPoint.z,0.,1.);
          float waterFilm=max(imprint,smoothstep(bathPoint.y-.04,bathPoint.y,waterState.w));
          vec2 st=projected.xy/projected.w+N.xz*mix(.024,.003,waterFilm);
          vec3 sheen=textureLod(wetGlass,st,.48+roughnessFactor*9.*(1.-waterFilm)).rgb;
          float grazing=pow(1.-clamp(dot(V,N),0.,1.),3.);
          outgoingLight*=1.-waterFilm*.27;
          outgoingLight+=sheen*(.06+.35*waterFilm+.105*imprint*imprint)*(.54+grazing);
        }
        // Light leaking up from the edge lamps makes the coping readable
        // even in the unlit bays. Keep the grout and wet material visible.
        outgoingLight+=vec3(.048,.114,.13)*glow(bathPoint.xz)*diffuseColor.rgb*(1.-.59*max(0.,N.y));
      }
      // Micro-pitting in the glaze is only resolved within arm's reach.
      float nearTile=1.-smoothstep(1.4,5.8,length(cameraPosition-bathPoint));
      if(nearTile>0.){
        vec2 uvFine=bathPoint.xz+bathPoint.y*vec2(.41,.92);
        vec2 pore=texture2D(waveB,uvFine*1.65).rg-.5;
        outgoingLight*=1.+nearTile*clamp(.59*pore.x+.18*pore.y,-.11,.12);
      }
      if(DRY_ROOM==1){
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
      if(DRY_ROOM==0 && bathPoint.y<2. && bathPoint.y>-.65){
        // Persistent peak reached by the fluid at this world coordinate.
        // A dry surface and a motionless bath add no stripe or emission.
        float wet=waterState.w;
        float coating=smoothstep(.001,.026,wet)*(1.-smoothstep(wet-.035,wet,bathPoint.y));
        outgoingLight*=1.-.31*coating;
      }
      // The plaster and the dark Deep End roof share materials with
      // the walls. Preserve their baked gradients but drop the wet BRDF,
      // normal detail and glaze on overhead faces, including vestibules.
      if(bathPoint.y>3. && totalEmissiveRadiance.g<.1 && metalnessFactor<.45){
        vec3 faceNormal=normalize(cross(dFdx(bathPoint),dFdy(bathPoint)));
        if(faceNormal.y<-.97 && (bathPoint.y>ceiling-.48 || bathPoint.z>0. || bathPoint.z < -poolLength)){
          vec3 plaster=reflectedLight.indirectDiffuse;
          #ifdef CORNER_BAKE
            plaster+=diffuseColor.rgb*bounce;
          #endif
          outgoingLight=mix(vec3(.14,.16,.16),plaster,.34)*bank(-bathPoint.z);
        }
      }
      if(grasping && distance(bathPoint.xz,claw[6].xz)<9.){
        // Finite penumbra, cast onto the real deformed tiles by the
        // centre of each of the two nearest active fixture rectangles.
        float sum=.01,shade=0.;
        for(int k=0;k<2;k++){
          vec3 ray=eyeshine[k].xyz-bathPoint;
          float l2=max(.001,dot(ray,ray));
          float watt=eyeshine[k].w/l2;
          float occlusion=0.;
          for(int i=0;i<16;i++){
            vec3 v=claw[i].xyz-bathPoint;
            float t=dot(ray,v)/l2;
            if(t<=0.||t>=1.)continue;
            float r=claw[i].w;
            occlusion=max(occlusion,1.-smoothstep(r*.69,r+.12+t*.61,length(v-t*ray)));
          }
          sum+=watt;
          shade+=watt*occlusion;
        }
        outgoingLight*=1.-.78*shade/sum;
      }
      outgoingLight+=haze(bathPoint);
      #include <opaque_fragment>`,
        )
  }
  return m
}

// Integrate only to the first opaque obstruction.
const column =
  columnLight +
  smoothSampling +
  `
// The alpha buffer stores distance subtracted from 600 m. Keep
// depth filtering independent of the colour blur at every tier.
vec4 obstruction(vec2 uv){
  float height=float(textureSize(submerged,0).y);
  float depth=600.-bicubicLevel(submerged,uv,height>600.?2:1).a;
  float blur=clamp(log2(height*.038),0.,5.)*smoothstep(43.,265.,depth);
  vec4 form=smoothLod(submerged,uv,blur);
  form.a=depth;
  return form;
}`

function observationWindow(shaft) {
  return new T.ShaderMaterial({
    uniforms: { ...uniforms, ...moisture, submerged: shaft ? aperture : submerged },
    vertexShader: `
      varying vec3 pane;
      void main(){
        pane=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(pane,1.);
      }`,
    fragmentShader:
      projection +
      column +
      dew +
      `
      varying vec3 pane;
      uniform samplerCube reflectedRoom;
      void main(){
        vec3 ray=normalize(pane-cameraPosition);
        vec2 uv=gl_FragCoord.xy/resolution;
        if(plant || cameraPosition.z < -39.){
          vec3 normal=normalize(cross(dFdx(pane),dFdy(pane)));
          vec3 flatN=normal;
          vec2 coord=plant?vec2(7.5+15.*atan(pane.x,-pane.z-16.),pane.y-3.7):
            vec2(-pane.z-48.,3.7+1.58*atan(pane.x,pane.y-14.05+.45*(-pane.z-20.)));
          vec3 T=plant?normalize(cross(vec3(0,1,0),normal)):normalize(vec3(0,-.45,-1));
          vec3 B=plant?vec3(0,1,0):normalize(cross(T,normal));
          float fog=mist(coord,T,B,normal);
          vec4 animal=texture2D(submerged,bent(pane,ray,normal,flatN,3.));
          float air=distance(pane,cameraPosition);
          float path=max(0.,600.-animal.a-air);
          vec3 sea=throughWater(animal.rgb,path)+scatter(pane,ray,path,0.)+portScatter(plant,path);
          float F=.043+.957*pow(1.-clamp(-dot(ray,normal),0.,1.),5.);
          vec3 back=reflect(ray,normal);
          vec3 paneLight=glints(pane,back)+textureCube(reflectedRoom,back).rgb;
          gl_FragColor=vec4(mix(mix(sea,vec3(.124,.17,.17),fog),paneLight,F),1.);
          return;
        }
        vec4 form=obstruction(uv);
        float hit=form.a;
        vec3 abyss=throughWater(form.rgb,max(0.,hit-distance(cameraPosition,pane)));
        abyss+=scatter(pane,ray,max(0.,hit-distance(cameraPosition,pane)),0.);

        gl_FragColor=vec4(abyss,1.);
      }`,
  })
}

// The streamed GLBs are self-contained. Share identical decoded images
// across halls, retaining each Texture's sampler, colour space and UVs.
// Names alone are unsafe (the entrance has a different enamel set).
const images = new Map()
let residentBake
async function shareFinishes(parser, hall, a, b) {
  if (!globalThis.crypto?.subtle) return
  const sources = new Set([a, b])
  hall.traverse((o) => {
    if (o.isMesh) for (const tex of Object.values(o.material)) if (tex?.isTexture) sources.add(tex)
  })
  await Promise.all(
    [...sources].map(async (tex) => {
      const index = parser.associations.get(tex)?.textures
      const source = parser.json.textures[index]?.extensions?.EXT_texture_webp?.source
      const view = parser.json.images[source]?.bufferView
      if (view == null) return
      const bytes = await parser.getDependency('bufferView', view)
      const hash = await crypto.subtle.digest('SHA-256', bytes)
      const key = String.fromCharCode(...new Uint8Array(hash))
      const shared = images.get(key)
      if (shared) tex.source = shared
      else images.set(key, tex.source)
    }),
  )
}

export async function prepareBath({ scene: hall, parser }, room) {
  const { bounce, waves } = hall.userData
  const [lightMap, a, b] = await Promise.all(
    [bounce, ...waves].map((id) => parser.getDependency('texture', id)),
  )
  await shareFinishes(parser, hall, a, b)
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
      m.emissive.setScalar(0)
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
  kits.set(hall, { a, b, templates, lightMap })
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
      m.emissive.setScalar(0)
      m.opacity = 0.48
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, field)
        shader.vertexShader =
          sampleField +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            `
          vec3 transformed=position;
          vec3 at=(modelMatrix*vec4(position,1.)).xyz;
          // Free fall from the lip at 1 m/s. Reuse the exported section rings.
          float i=step(19.,-at.z)+step(33.,-at.z);
          float feed=2.48+.75*mod(i+sign(at.x),3.);
          float fraction=pow(clamp(1.-at.y/feed,0.,1.),2./3.);
          vec2 hub=vec2(sign(at.x)*4.35,-(i<2.?12.+14.*i:41.));
          const float da=6.28318530718/48.;
          float j=mod(round(atan(hub.y-at.z,at.x-hub.x)/da),48.);
          vec2 axis=vec2(cos(j*da),-sin(j*da));
          float run=.32+.054*cos(j*3.);
          vec2 offset=at.xz-hub-axis*(1.42+run*fraction);
          float extra=.013*(1.-step(.5,mod(j,3.)));
          float level=elevation(basinUV(vec3(hub.x,0.,hub.y)+vec3(axis.x,0.,axis.y)*1.74));
          float speed=sqrt(1.+19.62*max(0.,feed-level));
          float t=fraction*(speed-1.)/9.81;
          transformed.y+=feed-t-4.905*t*t-at.y;
          // Conserve discharge as each jet narrows in free fall.
          float width=(.024+extra)/sqrt(1.+9.81*t);
          vec2 crossSection=offset*width/(.024+extra-.013*fraction);
          transformed.xz+=hub+axis*(1.42+run*9.81*t/(sqrt(1.+19.62*feed)-1.))+crossSection-at.xz;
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
      room,
    )
    if (o.geometry.attributes._sway) o.material.defines.SWING = 1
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
  // Only the current bake is sampled. Keep the decoded pixels for a
  // return visit but release the previous GPU allocation on transfer.
  if (residentBake !== active.lightMap) residentBake?.dispose()
  residentBake = active.lightMap
  const { a, b } = active
  uniforms.waveA.value = a
  uniforms.waveB.value = b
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
    uniforms: { ...base.uniforms, ...uniforms, toSculpt, sediment },
    vertexShader: base.vertexShader,
    fragmentShader:
      projection +
      column +
      `
    ${bubbleDetail}
    uniform sampler2D tDiffuse,viewTex,depthTex,currents,sediment;
    ${reflectedSample}
    uniform mat4 lens;
    uniform bool reflectOn;
    uniform samplerCube enclosure;
    uniform vec4 airFog;
    uniform mat4 toSculpt;
    uniform vec2 size;
    #ifdef PARTICLE_PHASE
    uniform sampler2D fluid,backdrop;
    uniform mat4 inverseLens;
    vec3 wp;
    #else
    varying vec3 wp;
    #endif
    // A wall mirror has an oblique near plane. Reconstruct view depth
    // from the actual third row, including its horizontal and vertical terms.
    float linearZ(float d,vec2 uv){
      if(d>=1.)return 350.;
      vec2 xy=(uv*2.-1.)/vec2(lens[0][0],lens[1][1]);
      float plane=dot(xy,vec2(lens[0][2],lens[1][2]))-lens[2][2];
      return -lens[3][2]/max(.00001,plane+1.-2.*d);
    }
    float border(vec2 uv){
      vec2 d=min(uv,1.-uv);
      return smoothstep(.0,.055,min(d.x,d.y));
    }
    // Approximate the reflected point on the enclosure, then project
    // it into the reflected camera. Never smear a clamped border texel.
    vec3 reflectedLight(vec3 ray,float rough){
      vec3 end=mix(vec3(extent.x,0.,-extent.z),vec3(extent.x+extent.y,ceiling,0.),step(vec3(0.),ray));
      vec3 dist=(end-wp)/(ray+1.e-6);
      float reach=min(min(dist.x,dist.z),ray.y>0.?dist.y:60.);
      vec3 hit=wp+ray*clamp(reach,.1,60.);
      vec3 environment=textureCube(enclosure,hit-probePosition).rgb;
      if(!reflectOn)return environment;
      vec4 clip=lens*viewMatrix*vec4(hit.x,-hit.y,hit.z,1.);
      vec2 planar=.5+vec2(-.5,.5)*clip.xy/max(.01,clip.w);
      vec3 color=mix(environment,planarSample(planar,rough*3.65),border(planar));
      // Nearby decks and railings can lie well in front of that box.
      // Ray march only where the disturbed surface can see those hits.
      if(rough>.065 && ray.y>.08){
        vec3 start=(viewMatrix*vec4(wp,1.)).xyz;
        vec3 dir=mat3(viewMatrix)*ray;
        float t=.09, front=0.;
        for(int i=0;i<10;i++){
          vec3 pos=start+dir*t;
          vec4 q=lens*vec4(pos,1.);
          vec2 pt=q.xy*.5/max(.001,q.w)+.5;
          float fade=border(pt);
          if(q.w<=.035 || fade<=0.)break;
          float delta=q.w-linearZ(texture2D(depthTex,pt).r,pt);
          if(delta>=0.){
            if(i>0 && delta<.1+.34*t){
              float interp=clamp(front/(front-delta-.0001),0.,1.);
              vec3 approx=start+dir*mix((t-.064)/1.44,t,interp);
              vec4 a=lens*vec4(approx,1.);
              vec2 uv=.5+.5*a.xy/a.w;
              float weight=1.-smoothstep(.06,.25+.12*t,abs(a.w-linearZ(texture2D(depthTex,uv).r,uv)));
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
      vec2 uv=gl_FragCoord.xy/size;
      #ifdef PARTICLE_PHASE
      vec4 layer=texture2D(fluid,uv);
      if(layer.a<.08)discard;
      float surface=layer.x/layer.a;
      vec3 d=(inverseLens*vec4(uv*2.-1.,1.,1.)).xyz;
      wp=cameraPosition+transpose(mat3(viewMatrix))*d*(surface/-d.z);
      vec4 fluidClip=lens*vec4(d*(surface/-d.z),1.);
      gl_FragDepth=.5+.5*fluidClip.z/fluidClip.w;
      #else
      float surface=linearZ(gl_FragCoord.z,uv);
      #endif
      vec3 eye=normalize(cameraPosition-wp);
      vec2 p=wp.xz;
      vec2 st=basinUV(wp);
      vec4 state=texture2D(heights,st);
      vec2 n=slope(st);
      // Snell refraction to the first submerged solid. Estimate travel
      // from the undistorted depth then reproject the bent ray in metres.
      vec3 N=normalize(vec3(n.x,1.,n.y));
      #ifdef PARTICLE_PHASE
      float rise=wp.y-elevation(st);
      if(rise<=0.)discard;
      // Reconstruct tangents from smoothed particle depths. Reject
      // neighbours on other sheets or the empty background.
      vec2 px=1./vec2(textureSize(fluid,0));
      vec4 a=texture2D(fluid,uv+vec2(px.x,0.)), b=texture2D(fluid,uv-vec2(px.x,0.));
      vec4 c=texture2D(fluid,uv+vec2(0.,px.y)), e=texture2D(fluid,uv-vec2(0.,px.y));
      vec4 dz=vec4(a.x,b.x,c.x,e.x)/max(vec4(a.a,b.a,c.a,e.a),vec4(.001))-surface;
      dz*=1.-smoothstep(vec4(.04),vec4(.16),abs(dz));
      vec2 grad=(dz.xz-dz.yw)*vec2(lens[0][0],lens[1][1])/(4.*px*surface);
      vec3 normal=transpose(mat3(viewMatrix))*normalize(vec3(grad.xy,1.+dot(grad,d.xy/d.z)));
      float separate=smoothstep(.004,.095,rise);
      N=normalize(mix(N,normal,separate));
      float thickness=layer.b;
      state.z=mix(state.z,layer.g,separate);
      #endif
      float depth=linearZ(texture2D(depthTex,uv).r,uv)-surface;
      vec3 bent=refract(-eye,N,1./seaIOR);
      float forward=max(.01,(mat3(viewMatrix)*eye).z);
      vec2 glassUV=uv;
      if(depth>0.&&surface+depth<349.){
        float reach=depth/forward;
        float segment=min(1.2,reach*length(eye.xz)/max(.08,length(bent.xz)));
        vec4 q=lens*viewMatrix*vec4(wp+bent*segment,1.);
        vec2 sampleUV=.5+.5*q.xy/max(.01,q.w);
        float opaque=linearZ(texture2D(depthTex,sampleUV).r,sampleUV);
        if(opaque>=surface){
          glassUV=sampleUV;
          // Never fold the off-screen ray back over the same submerged
          // tile. Once the ray misses the depth buffer, it sees deep water.
          depth=border(sampleUV)>0.?opaque-surface:350.;
        }
      }
      vec4 sceneHit=texture2D(viewTex,glassUV);
      vec3 structure=sceneHit.rgb;
      // Bend the actual world ray. A screen-space offset scales with
      // aspect and rotates with the lens, especially away from centre.
      // The ocean camera already looks into the water. Reproject the
      // *change* from a flat interface to keep its world rays registered.
      vec3 levelRay=refract(-eye,vec3(0.,1.,0.),1./seaIOR);
      vec3 rayIn=normalize(-eye+bent-levelRay);
      vec4 projected=lens*vec4(mat3(viewMatrix)*rayIn,0.);
      vec2 oceanUV=.5+.5*projected.xy/max(.001,projected.w);
      // The colour buffer ends at the frustum. Ease back to the
      // unbent ray at its limit rather than stretching a border texel.
      rayIn=normalize(mix(-eye,rayIn,border(oceanUV)));
      projected=lens*vec4(mat3(viewMatrix)*rayIn,0.);
      oceanUV=.5+.5*projected.xy/max(.001,projected.w);
      vec4 form=obstruction(oceanUV);
      float hit=form.a;
      float waterPath=max(0.,hit-distance(wp,cameraPosition));
      vec3 ocean=throughWater(form.rgb,waterPath);
      float path=max(depth,0.)/forward;
      float solid=(1.-step(349.,depth+surface))*(1.-smoothstep(waterPath-.25,waterPath,path));
      vec3 shafts=vec3(0.);
      #ifdef PARTICLE_PHASE
      // Detached sheets refract the already-integrated backdrop below.
      if(separate<1.)
      #endif
        shafts=scatter(wp,rayIn,mix(waterPath,path,solid),state.x);
      vec3 snow=texture2D(sediment,oceanUV).rgb;
      float motes=snow.g;
      // Downwelling light on submerged ceramic travels from the
      // interface to the hit, then back up the refracted segment.
      float down=path*max(0.,-bent.y);
      structure=throughWater(structure*downwelling(down),path);
      vec3 pool=mix(ocean+snow,structure,solid)+shafts;
      vec4 flow=texture2D(currents,st);
      vec2 material=p-flow.zw*vec2(1.,-1.);
      float churn=smoothstep(.012,.65,length(n)+abs(state.y)*.19+.16*length(flow.xy));
      float facing=clamp(dot(eye,N),0.,1.);
      // Exact unpolarized Fresnel, air to seawater. Keep radiance
      // linear until after reflection and transmission have been mixed.

      float ct=sqrt(1.-(1.-facing*facing)/(seaIOR*seaIOR));
      float rs=(facing-seaIOR*ct)/(facing+seaIOR*ct);
      float rp=(seaIOR*facing-ct)/(seaIOR*facing+ct);
      float fresnel=.5*(rs*rs+rp*rp);
      vec3 ray=reflect(-eye,N);
      float rough=.68*churn+.26*state.z;
      vec3 reflected=reflectedLight(ray,rough);
      // Fixture switching is already in the incident field.
      #ifdef PARTICLE_PHASE
      // Detached sheets have a second interface. Use the actual
      // lit scene (including water) at the refracted exit point.
      vec3 exitPoint=wp+refract(-eye,N,1./seaIOR)*thickness;
      vec4 exitClip=lens*viewMatrix*vec4(exitPoint,1.);
      vec2 outUV=.5+.5*exitClip.xy/max(.01,exitClip.w);
      vec3 behind=texture2D(backdrop,mix(uv,outUV,border(outUV))).rgb;
      vec3 thin=throughWater(behind,thickness)+thickness*scatterAt(incidentAt(wp),-eye,thickness*.5,thickness*.5);
      pool=mix(pool,thin,separate);
      #endif
      pool=mix(pool,reflected,fresnel);
      // Gas fraction controls optical thickness. The bubble map only
      // resolves sub-cell rims. It cannot create whitewater on its own.
      float gas=clamp(state.z,0.,1.);
      float radius=mix(.0028,.00065,smoothstep(.0,.55,gas));
      // Local air fraction gradient per metre, independent of camera
      // range. The shortest-lived threads trace steep entrainment fronts.
      vec2 span=max(vec2(.0001),vec2(length(dFdx(wp)),length(dFdy(wp))));
      float edge=length(vec2(dFdx(gas),dFdy(gas))/span);
      float footprint=max(span.x,span.y);
      float rim=0.;
      if(gas>.001){
        rim=rims(material,.009,radius,footprint)+
          rims(mat2(.8,-.6,.6,.8)*material,.0053,.62*radius,footprint);
      }
      float lace=smoothstep(.55,2.5,edge)*(.44+.56*min(1.,rim));
      float depthAerated=.019*gas;
      #ifdef PARTICLE_PHASE
      depthAerated=mix(depthAerated,min(.065,thickness)*gas,separate);
      #endif
      // Projected area per volume of bubbles = 3 phi / (4 r).
      float tau=.75*gas*depthAerated/(radius*max(.48,facing));
      float cover=(1.-exp(-tau))*min(.91,.095+.49*rim+.68*lace);
      if(cover>0.){
        vec4 flux=incidentAt(wp);
        float irradiance=flux.r/(.15+flux.r);
        vec3 froth=vec3(.78,.88,.87)*irradiance*mix(.48,1.,max(0.,dot(toEmitter(flux),N)));
        froth*=exp(-7.*depthAerated)*(1.+.85*lace);
        pool=mix(pool,froth,cover);
      }
      pool+=haze(wp);
      // The arm writes the same exposure channel as the submerged body.
      // Otherwise it can hide the eye and stall its own approach.
      // Recognition is gameplay-only. Never use the head weight in RGB.
      vec3 local=(toSculpt*vec4(cameraPosition+rayIn*hit,1.)).xyz;
      float head=1.-smoothstep(9.,20.,length(local.xy));
      float visible=smoothstep(.001,.022,transmission(waterPath).g)*smoothstep(.18,.52,facing)*(1.-solid);
      float danger=visible*mix(.48,1.,head)*smoothstep(.29,.58,facing);
      danger=max(danger,solid*(1.-sceneHit.a)*smoothstep(.06,.31,transmission(depth).g));
      float airPath=airFog.w*distance(cameraPosition,wp);
      gl_FragColor=vec4(mix(pool,airFog.rgb,1.-exp(-airPath*airPath)),1.-danger);
      #ifdef PARTICLE_PHASE
      gl_FragColor.a=layer.a*smoothstep(.0,.018,rise)*smoothstep(.0,.025,thickness);
      #endif
    }`,
  })
}
