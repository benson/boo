import * as T from 'three'

// Metres. The halls sit alongside one another in a single ocean coordinate
// system. Move the camera between their local origins, never tile the animal.
const origins = [null, [-36, 0], [-124, 18], [96, 0], [-92, 49]]
const ocean = new T.Scene()
const clear = new T.Color()
const sea = new T.Color(0.006, 0.119, 0.163)
const eye = new T.PerspectiveCamera()
const target = new T.Vector3()
const hit = new T.WebGLRenderTarget(1, 1, {
  type: T.HalfFloatType,
  generateMipmaps: true,
  minFilter: T.LinearMipmapLinearFilter,
})
export const submerged = { value: hit.texture }
let body,
  elapsed = 0,
  previous = 0

export async function loadCreature(loader, focus, clock) {
  const asset = (name) =>
    import.meta.env.BASE_URL + 'assets/' + name + '?v=' + __ASSET_VERSIONS__[name]
  const [g, skin] = await Promise.all([
    loader.loadAsync(asset('leviathan.glb')),
    new T.TextureLoader().loadAsync(asset('dermis.png')),
  ])
  skin.wrapS = skin.wrapT = T.RepeatWrapping
  body = g.scene
  body.scale.setScalar(metresPerUnit)
  body.traverse((o) => {
    if (!o.isMesh) return
    const { color, name } = o.material
    o.material = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: {
        clock,
        focus,
        dermis: { value: skin },
        albedo: { value: color },
        iris: { value: name === 'Iris' ? 1 : 0 },
        enamel: { value: name === 'Ivory' ? 1 : 0 },
      },
      vertexShader: `
      uniform float clock;
      varying vec3 objectPoint, world, N;
      void main(){
        vec3 p=position;
        float tail=max(-p.z,0.);
        // All sections share the deformation, including their teeth and eyes.
        p.x+=.018*tail*tail*sin(clock*.31+.14*tail)*.18;
        p.y+=.065*tail*sin(.29*tail-clock*.42);
        p.xy*=1.+.017*cos(clock*1.16+.33*tail);
        p.y-=.32*smoothstep(.4,3.6,-p.y)*sin(clock*.88)*exp(-tail*.55);
        objectPoint=position;
        N=normalize(mat3(modelMatrix)*normal);
        world=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
      fragmentShader: `
      uniform vec3 albedo;
      uniform float clock,iris,enamel;
      uniform sampler2D dermis,focus;
      varying vec3 objectPoint, world,N;
      void main(){
        vec3 v=normalize(cameraPosition-world);
        vec3 normal=normalize(N)*(gl_FrontFacing?1.:-1.);
        vec3 p=objectPoint;
        vec2 uv=vec2(p.x+.61*p.z,p.y+.34*p.z)*.52;
        vec3 relief=texture2D(dermis,uv).xyz*2.-1.;
        vec3 n=normalize(normal+.34*relief.xyy);
        float d=length(cameraPosition-world);
        vec3 sun=normalize(vec3(-.54,1.,-.4));
        vec2 q=world.xz-world.y*sun.xz;
        float light=texture2D(focus,q*.009+clock*.003).r;
        float shaft=.5+.5*sin(.14*q.x+sin(.07*q.y+.26*clock));
        float wash=.34+1.37*shaft+light*1.36;
        float occlusion=smoothstep(-1.4,2.8,p.z);
        float diffuse=max(0.,dot(n,sun));
        float edge=pow(1.-clamp(abs(dot(v,n)),0.,1.),3.);
        float gloss=pow(max(dot(n,normalize(sun+v)),0.),37.);
        vec3 lit=albedo*(.14+wash*diffuse*1.42+.38*enamel)*(.22+.78*occlusion)
                 + vec3(.46,.8,.85)*(.098*edge+.13*gloss)*wash;
        lit*=mix(1.,.29+.28*diffuse+.28*light,enamel);
        lit+=iris*vec3(2.55,.72,.058);
        vec3 transmission=exp(-d*vec3(.011,.0062,.0049));
        vec3 fog=vec3(.004,.072,.098)*(1.-exp(-d*.0038));
        vec3 radiance=lit*transmission*vec3(.86,1.1,1.15)+fog;
        gl_FragColor=vec4(mix(radiance,vec3(.006,.119,.163),smoothstep(205.,500.,d)),d);
      }`,
    })
  })
  ocean.add(body)
}

export const metresPerUnit = 24

// Front of the sculpted jaw lies 4.17 model units ahead of the origin.
// Move it through the water without scaling the animal or changing the light.
export function swim(model, eyePosition, stare, phase) {
  const approach = T.MathUtils.clamp((stare - 2.4) / 3.6, 0, 1)
  model.position.set(
    12 * Math.sin(phase * 0.092),
    -262 + 6 * Math.cos(phase * 0.22),
    -71 + 13 * Math.sin(phase * 0.071),
  )
  target.set(eyePosition.x, -4.17 * metresPerUnit, eyePosition.z)
  model.position.lerp(target, approach)
  model.rotation.set(
    -Math.PI / 2 + 0.165 * Math.sin(0.24 * phase) * (1 - approach),
    0.18 * Math.sin(phase * 0.116),
    0,
    'YXZ',
  )
}

export function renderOcean(renderer, camera, size, p, room, clock) {
  // Room clocks restart at each entrance. Keep the swimming phase continuous.
  const time = p.time + p.death
  elapsed += Math.max(0, time - previous)
  previous = time
  clock.value = elapsed
  eye.copy(camera)
  eye.far = 2400
  eye.near = 0.25
  eye.position.x += origins[room][0]
  eye.position.z += origins[room][1]
  // The curved observation glass refracts the view below the rail.
  if (p.ride && p.s > 41) eye.rotateX(-0.79)
  eye.updateProjectionMatrix()
  swim(body, eye.position, p.stare, elapsed)
  const alpha = renderer.getClearAlpha()
  renderer.getClearColor(clear)
  renderer.setClearColor(sea, 1)
  hit.setSize(Math.ceil(size.x * 0.75), Math.ceil(size.y * 0.75))
  renderer.setRenderTarget(hit)
  renderer.render(ocean, eye)
  renderer.setClearColor(clear, alpha)
}
