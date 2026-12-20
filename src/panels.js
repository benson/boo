import * as T from 'three'

const pane = new T.PlaneGeometry(3.14, 1.89)
const frame = new T.MeshStandardMaterial({ color: 0x556d72, metalness: 0.65 })
const silver = new T.MeshStandardMaterial({ color: 0xb9cece, metalness: 0.94, roughness: 0.085 })
const slots = []
let panels = []
function slot(samples) {
  const rt = new T.WebGLRenderTarget(1, 1, {
    samples,
    resolveDepthBuffer: false,
    type: T.HalfFloatType,
  })
  const material = new T.ShaderMaterial({
    uniforms: { image: { value: rt.texture }, resolution: { value: new T.Vector2() } },
    vertexShader: `
    varying vec2 st;
    varying vec3 V,N;
    void main(){
      st=uv;
      vec4 q=modelViewMatrix*vec4(position,1.);
      N=normalMatrix*normal; V=-q.xyz;
      gl_Position=projectionMatrix*q;
    }`,
    fragmentShader: `
    varying vec2 st;
    varying vec3 V,N;
    uniform sampler2D image;
    uniform vec2 resolution;
    float rand(vec2 q){vec3 p=fract(q.xyx*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
    float grain(vec2 p){
      vec2 a=floor(p),f=smoothstep(0.,1.,fract(p));
      return mix(mix(rand(a),rand(a+vec2(1,0)),f.x),mix(rand(a+vec2(0,1)),rand(a+1.),f.x),f.y);
    }
    void main(){
      vec2 q=gl_FragCoord.xy/resolution;
      vec3 room=texture2D(image,vec2(1.-q.x,q.y)).rgb;
      // Air / glass Fresnel, then repeated internal bounces between
      // the front interface and the tarnished silver backing.
      float c=abs(dot(normalize(N),normalize(V)));
      float n=1.52,t=sqrt(1.-(1.-c*c)/(n*n));
      vec2 r=(vec2(c,n*c)-vec2(n*t,t))/(vec2(c,n*c)+vec2(n*t,t));
      float F=dot(r,r)*.5;
      vec2 m=st*vec2(3.14,1.89),e=min(st,1.-st)*vec2(3.14,1.89);
      float edge=min(e.x,e.y);
      float pits=grain(m*165.)*.014+grain(m*21.)*.024+grain(m*6.)*.018;
      float loss=1.-smoothstep(.0,.012,edge+.025-pits);
      float wipe=grain(m*vec2(9.,1.8)+grain(m*4.))*.046+grain(m*55.)*.011;
      vec3 backing=vec3(.93,.94,.91)*(1.-.88*loss-wipe);
      vec3 R=F+(1.-F)*(1.-F)*backing/(1.-F*backing);
      gl_FragColor=vec4(room*R+vec3(.018,.022,.023)*wipe,1.);
    }`,
  })
  return { rt, material }
}
export function mountPanels(hall) {
  if (!hall.userData.panels) {
    hall.userData.panels = hall.children
      .filter((o) => o.name.startsWith('mirror'))
      .map((point) => {
        const panel = new T.Mesh(pane, silver)
        panel.position.copy(point.position)
        panel.rotation.set(0.22, point.userData.yaw, 0, 'YXZ')
        const rim = new T.Mesh(new T.BoxGeometry(3.25, 2, 0.075), frame)
        rim.position.z = -0.045
        panel.add(rim)
        hall.add(panel)
        return panel
      })
  }
  panels = hall.userData.panels
}

// Reflection reverses handedness. Reconstruct the camera with its right
// axis flipped and sample the opposite pixel in the glass.
const views = new WeakMap()
export function reflectedCamera(camera, panel, slot = panel) {
  let eye = views.get(slot)
  if (eye) eye.copy(camera, false)
  else {
    eye = camera.clone(false)
    views.set(slot, eye)
  }
  const N = new T.Vector3(0, 0, 1).applyQuaternion(panel.quaternion)
  const plane = new T.Plane().setFromNormalAndCoplanarPoint(N, panel.position)
  eye.position.addScaledVector(N, -2 * plane.distanceToPoint(camera.position))
  eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion).reflect(N)
  eye.lookAt(camera.getWorldDirection(new T.Vector3()).reflect(N).add(eye.position))
  eye.updateMatrixWorld()
  // Lengyel oblique near-plane clip. Keep the far corner opposite the pane.
  plane.applyMatrix4(eye.matrixWorldInverse)
  const clip = new T.Vector4(...plane.normal, plane.constant)
  const corner = new T.Vector4(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(
    eye.projectionMatrixInverse,
  )
  clip.multiplyScalar(2 / clip.dot(corner))
  const m = eye.projectionMatrix.elements
  m[2] = clip.x
  m[6] = clip.y
  m[10] = clip.z + 1
  m[14] = clip.w
  eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert()
  return eye
}

export function reflectPanel(camera, size, tier, render) {
  const groups = new Map()
  const frustum = new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
  )
  for (const panel of panels) {
    panel.material = silver
    if (!frustum.intersectsObject(panel)) continue
    const normal = new T.Vector3(0, 0, 1).applyQuaternion(panel.quaternion)
    if (normal.dot(camera.position.clone().sub(panel.position)) <= 0) continue
    const rect = new T.Box2()
    for (const x of [-1.57, 1.57])
      for (const y of [-0.945, 0.945]) {
        const p = panel.localToWorld(new T.Vector3(x, y, 0)).applyMatrix4(camera.matrixWorldInverse)
        if (p.z >= -0.035) {
          rect.set(new T.Vector2(), size.clone())
          continue
        }
        p.applyMatrix4(camera.projectionMatrix)
        rect.expandByPoint(new T.Vector2(((1 - p.x) * size.x) / 2, ((1 + p.y) * size.y) / 2))
      }
    rect.min.clampScalar(0, Infinity).ceil().subScalar(2).max(new T.Vector2())
    rect.max.floor().addScalar(2).min(size)
    if (rect.isEmpty()) continue
    // Coplanar panes down a corridor share a view.
    const key = panel.rotation.y
    const g = groups.get(key) ?? { panels: [], rect, area: 0 }
    g.panels.push(panel)
    g.area += (rect.max.x - rect.min.x) * (rect.max.y - rect.min.y)
    g.rect.union(rect)
    groups.set(key, g)
  }
  const live = [...groups.values()].sort((a, b) => b.area - a.area).slice(0, tier.mirrors)
  for (const [i, g] of live.entries()) {
    const { rt, material } = (slots[i] ??= slot(tier.samples))
    if (rt.samples !== tier.samples) {
      rt.dispose()
      rt.samples = tier.samples
    }
    rt.setSize(size.x, size.y)
    const { min, max } = g.rect
    rt.scissorTest = true
    rt.scissor.set(min.x, min.y, max.x - min.x, max.y - min.y)
    material.uniforms.resolution.value.copy(size)
    render(reflectedCamera(camera, g.panels[0], rt), rt)
  }
  live.forEach((g, i) => {
    for (const panel of g.panels) panel.material = slots[i].material
  })
}

export function panelPasses(samples) {
  if (!panels.length) return []
  const active = (slots[0] ??= slot(samples))
  return [silver, active.material].map((m) => new T.Mesh(pane, m))
}
