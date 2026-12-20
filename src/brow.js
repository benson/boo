import * as T from 'three'

// The overhead waterplane cannot represent the overhang of a wet lid.
// Rasterize a second chart normal to the eye, in the rotating head frame.
// Each sample stores the actual displaced world position. Gravity drives
// shared edge fluxes in mm of film, with an attached porous reservoir.
export const runoff = { value: null }
const N = 192
const quad = 'void main(){gl_Position=vec4(position.xy,0.,1.);}'
const shader = `
uniform sampler2D skin,prior,drops,water;
uniform float dt,compression;
uniform bool reset;
uniform vec3 face;
layout(location=1) out vec4 rain;
vec4 state(ivec2 i){return reset?vec4(4.,19.,0.,0.):texelFetch(prior,i,0);}
float flux(ivec2 a,ivec2 b,vec3 p,float thickness){
  if(any(lessThan(b,ivec2(0)))||any(greaterThanEqual(b,textureSize(skin,0))))return 0.;
  vec3 q=texelFetch(skin,b,0).xyz;
  float head=p.y-q.y;
  float slope=head/max(.12,length(p-q));
  float donor=head>0.?thickness:state(b).r;
  float speed=sqrt(19.62*abs(head))*slope;
  return clamp(speed*dt/.271,-.24,.24)*donor;
}
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy),X=ivec2(1,0),Y=X.yx;
  vec3 p=texelFetch(skin,i,0).xyz;
  vec4 old=state(i);
  float h=old.r;
  float net=flux(i,i+X,p,h)+flux(i,i-X,p,h)+flux(i,i+Y,p,h)+flux(i,i-Y,p,h);
  // Contracting folds squeeze out the water trapped on the last immersion.
  float seep=old.g*(1.-exp(-dt*(.026+.075*compression)));
  h=max(0.,h-net+seep);
  float store=old.g-seep;
  float sea=.5+texture(water,vec2(.5+p.x/72.,-p.z/142.)).r;
  if(p.y<sea){h=4.;store=19.;}
  // The free edge of an overhang releases a drop once the retained
  // mass exceeds capillary adhesion. Carry the packet until re-entry.
  vec3 lower=texelFetch(skin,max(i-Y,ivec2(0)),0).xyz;
  float lip=smoothstep(.04,.25,dot(p-lower,face));
  rain=reset?vec4(0.):texelFetch(drops,i,0);
  if(rain.w>0.){
    rain.w+=dt*9.81;
    rain.y-=dt*rain.w;
    if(rain.y<=sea)rain.w=0.;
  }
  if(rain.w==0. && p.y>sea && lip*h>1.6){
    rain=vec4(p+face*.09,.35);
    h-=1.6;
  }
  gl_FragColor=vec4(h,store,net,lip);
}`

function spray(parcel) {
  const g = new T.BufferGeometry()
  if (parcel) g.setAttribute('parcel', new T.Float16BufferAttribute(new Uint16Array(4), 4))
  else g.setAttribute('position', new T.BufferAttribute(new Float32Array(N * N * 3), 3))
  const mesh = new T.Points(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        drops: { value: null },
        origins: { value: Array.from({ length: 4 }, () => new T.Vector3()) },
        count: { value: 1 },
      },
      vertexShader: `
    uniform sampler2D drops;
    uniform vec3 origins[4];
    uniform int count;
    varying vec2 shape;
    ${parcel ? 'attribute vec4 parcel;' : ''}
    void main(){
      ${
        parcel
          ? `vec4 d=vec4((origins[gl_VertexID/count]+parcel.xyz)*vec3(1.,1.,-1.)+vec3(0.,.5,0.),parcel.w);`
          : `vec4 d=texelFetch(drops,ivec2(gl_VertexID%${N},gl_VertexID/${N}),0);`
      }
      gl_Position=d.w>0.?projectionMatrix*viewMatrix*vec4(d.xyz,1.):vec4(2.,2.,2.,1.);
      float px=115./max(1.,gl_Position.w);
      ${
        parcel
          ? `shape=vec2(1.,.15+.3*floor((d.w-1.)*64.)/63.);
      gl_PointSize=clamp(px,1.,3.);`
          : `// Integrate the vertical fall over a half-frame shutter.
      float stretch=1.+min(3.,d.w*.15);
      shape=vec2(stretch,.6);
      gl_PointSize=clamp(px*stretch,1.,7.);`
      }
    }`,
      fragmentShader: `
    varying vec2 shape;
    void main(){
      vec2 p=(gl_PointCoord-.5)*vec2(shape.x,1.);
      gl_FragColor=vec4(.84,1.,.98,shape.y*(1.-smoothstep(.06,.5,length(p))));
    }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}
export function brow() {
  const camera = new T.OrthographicCamera(-26, 26, 26, -26, 0.1, 160)
  const skin = new T.WebGLRenderTarget(N, N, { type: T.FloatType })
  const sheets = [0, 1].map(
    () => new T.WebGLRenderTarget(N, N, { type: T.HalfFloatType, count: 2, depthBuffer: false }),
  )
  const drips = spray(false),
    parcels = spray(true)
  const u = {
    face: { value: new T.Vector3() },
    skin: { value: skin.texture },
    prior: {},
    drops: {},
    dt: {},
    compression: {},
    reset: {},
    water: {},
  }
  const step = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      vertexShader: quad,
      fragmentShader: shader,
      depthTest: false,
      depthWrite: false,
    }),
  )
  step.frustumCulled = false
  let last = -1,
    owner,
    version
  const attach = (m) => {
    if (!m?.visible) return
    const g = parcels.geometry
    if (owner !== m) {
      owner = m
      version = -1
      g.dispose()
      g.setAttribute(
        'parcel',
        new T.Float16BufferAttribute(m.points, 4).setUsage(T.DynamicDrawUsage),
      )
    }
    if (version !== m.version) {
      version = m.version
      const a = g.attributes.parcel
      a.array.set(m.points.subarray(0, m.drawCount * 4))
      a.addUpdateRange(0, m.drawCount * 4)
      a.needsUpdate = true
      g.setDrawRange(0, m.drawCount)
    }
    const params = parcels.material.uniforms
    params.count.value = m.drawCount / m.renderZones
    m.origins.forEach((o, i) => params.origins.value[i].set(o.x, o.y, o.s))
    parcels.visible = true
  }
  return {
    drips,
    parcels,
    step,
    update(renderer, body, time, water, sea, draw, door) {
      if (last !== time) {
        camera.position.copy(body.position)
        camera.quaternion.copy(body.quaternion)
        camera.translateZ(66)
        renderer.setRenderTarget(skin)
        draw(renderer, camera, 'chart')
        u.face.value.set(0, 0, 1).applyQuaternion(camera.quaternion)
        u.compression.value = Math.max(0, -Math.cos(0.61 * (door - 1)))
        u.dt.value = Math.min(0.08, Math.max(0, time - last))
        u.reset.value = last < 0 || time < last
        u.water.value = water
        u.prior.value = sheets[0].texture
        u.drops.value = sheets[0].textures[1]
        renderer.setRenderTarget(sheets[1])
        renderer.render(step, camera)
        sheets.reverse()
        runoff.value = sheets[0].texture
        drips.material.uniforms.drops.value = sheets[0].textures[1]
        last = time
      }
      drips.visible = true
      attach(sea?.zones)
    },
  }
}
