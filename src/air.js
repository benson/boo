import * as T from 'three'

function jetSpeed(n, a, b, u, v, velocity, spread) {
  const r = (a * u + b * v) * (n === 1 ? -1 : 1)
  const lateral = a * v - b * u
  return (
    velocity *
    (r >= 0 ? 1 : Math.exp(r / 0.65)) *
    Math.exp(-0.5 * (lateral / spread) ** 2 - Math.abs(r) / 11)
  )
}

// Use the same jet at the suspension's height as at the free surface.
export function draftAt(n, vents, x, s, height) {
  let across = 0,
    along = 0
  for (const jet of vents) {
    const distance = Math.max(0, jet.y - height)
    const spread = 1.1 + 0.26 * distance
    const a = x - jet.x,
      b = s - jet.s
    const speed = jetSpeed(n, a, b, jet.u, jet.v, 3.6 / Math.sqrt(1 + 0.22 * distance), spread)
    across += jet.u * speed
    along += jet.v * speed
  }
  return [across, along]
}

// Static forcing in hall coordinates. RG = acceleration of the shallow
// layer, B = net inlet volume per area per second, A = air dynamic pressure.
export function forcing(sea, depth) {
  const { left, right, length } = sea.d,
    width = right - left
  const nx = Math.ceil(width / 0.1),
    ns = Math.ceil(length / 0.1),
    dx = width / nx,
    ds = length / ns
  const map = new Float32Array(nx * ns * 4)
  if (!sea.services) return { map, nx, ns }
  for (const { x, s, u, v, y } of sea.services.vents) {
    // A jet spreads and loses centreline speed as it entrains room air.
    // In room 1 the grilles are returns, pulling across the hall.
    const spread = 1.1 + 0.26 * y
    const velocity = 3.6 / Math.sqrt(1 + 0.22 * y)
    for (let j = 0; j < ns; j++) {
      const z = (j + 0.5) * ds - s
      if (Math.abs(z) > spread * 5) continue
      for (let i = 0; i < nx; i++) {
        const a = (i + 0.5) * dx + left - x
        const plume = jetSpeed(sea.n, a, z, u, v, velocity, spread)
        const k = 4 * (j * nx + i)
        map[k] += plume * u
        map[k + 1] += plume * v
      }
    }
  }
  for (let k = 0; k < map.length; k += 4) {
    // rho_air Cd |U| U / (rho_water D)
    const speed = Math.hypot(map[k], map[k + 1])
    const drag = (1.2 * 0.0018 * speed) / (1000 * depth)
    map[k] *= drag
    map[k + 1] *= drag
    map[k + 3] = 0.6 * speed * speed
  }
  for (const { x, s, u, v, flow } of sea.services.ports) {
    const footprint = []
    let sum = 0
    for (let j = 0; j < ns; j++) {
      const b = (j + 0.5) * ds - s - v * 0.33
      if (Math.abs(b) > 0.65) continue
      for (let i = 0; i < nx; i++) {
        const a = (i + 0.5) * dx + left - x - u * 0.33
        const weight = Math.exp(-(a * a + b * b) / 0.029)
        if (weight < 1e-5) continue
        footprint.push([4 * (j * nx + i), weight])
        sum += weight
      }
    }
    for (const [k, w] of footprint) {
      const q = (flow * w) / (sum * dx * ds)
      map[k + 2] += q
      // The inlet injects a 1.2 m/s horizontal jet.
      if (q > 0) {
        map[k] += (1.2 * q * u) / depth
        map[k + 1] += (1.2 * q * v) / depth
      }
    }
  }
  return { map, nx, ns }
}

export function serviceTexture(sea, depth) {
  const { map, nx, ns } = forcing(sea, depth)
  const tex = new T.DataTexture(
    Uint16Array.from(map, T.DataUtils.toHalfFloat),
    nx,
    ns,
    T.RGBAFormat,
    T.HalfFloatType,
  )
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

// A second, finer band of the heightfield. One step per 60 Hz tick.
// R height (m), G vertical velocity, B correlated turbulent pressure
// expressed as head (m). Wind only enters as pressure and shear forces.
// A stores local capillary rise at the moving contact line.
export const shortWave = `
varying vec2 st;
uniform sampler2D shortState,mask,transport,services;
uniform vec3 extent;
uniform float clock;
uniform vec4 impacts[4];
uniform int impactCount;
const float dt=1./60.;
float gust(ivec2 p){
 // Independent innovations, seeded by cell and physics tick.
 uvec3 v=uvec3(p,uint(round(clock*60.)));
 v=v*1664525u+1013904223u;
 v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;
 v^=v>>16u;
 v.x+=v.y*v.z;
 return float(v.x)*(2./4294967295.)-1.;
}
void main(){
 vec2 pixel=1./vec2(textureSize(shortState,0)),spacing=pixel*extent.yz;
 vec2 X=vec2(pixel.x,0.),Y=vec2(0.,pixel.y);
 vec4 wet=texture2D(mask,st);
 if(wet.r>.999){gl_FragColor=vec4(0.);return;}
 vec4 c=texture2D(shortState,st);
 vec4 E=texture2D(shortState,st+X),W=texture2D(shortState,st-X),
      N=texture2D(shortState,st+Y),S=texture2D(shortState,st-Y);
 vec4 open=1.-vec4(texture2D(mask,st+X).r,texture2D(mask,st-X).r,
                    texture2D(mask,st+Y).r,texture2D(mask,st-Y).r);
 vec4 weights=open/(spacing.xxyy*spacing.xxyy);
 float lap=dot(weights,vec4(E.r+E.b,W.r+W.b,N.r+N.b,S.r+S.b)-(c.r+c.b));
 // Deep gravity-capillary dispersion at a 13 cm wavelength. Diffusion
 // of pressure models a finite eddy footprint and ~0.1 s lifetime.
 float k=48.;
 float c2=9.81/k+.000072*k;
 float pressure=texture2D(services,st).a;
 float head=.85*mix(c.b,.25*(E.b+W.b+N.b+S.b),.72)
    +gust(ivec2(gl_FragCoord.xy))*pressure*.000068;
 float v=(c.g+dt*c2*lap)*exp(-dt*2.6);
 vec2 pos=vec2(extent.x,0.)+st*extent.yz;
 for(int i=0;i<impactCount;i++){
   vec4 q=impacts[i];
   float r=max(.028,1.25*max(spacing.x,spacing.y));
   vec2 offset=(pos-q.xy)/r;
   // Cavity collapse. A volume-neutral velocity impulse with a rim.
   // Effective layer 1/k, integral of the squared profile = pi*r^2/4.
   // Couple 2% of the bead's kinetic energy into resolved short waves.
   float d=dot(offset,offset);
   float kick=sqrt(.02*q.z*4.*k/(3.141593*r*r));
   v-=kick*(1.-d)*exp(-d);
 }
 vec2 shift=clamp(dt*texture2D(transport,st).xy/spacing,vec2(-.45),vec2(.45));
 float h=texture2D(shortState,st-shift*pixel).r;
 float z=clamp(h+dt*v,-.006,.006);
 // The main solver handles run-up. Resolve the surface tension
 // response to short waves at wet solid faces on this finer lattice.
 float wall=1.-min(min(open.x,open.y),min(open.z,open.w));
 float rise=mix(c.a,.00271*wall*clamp(v/.014,0.,1.),1.-exp(-dt*28.));
 gl_FragColor=vec4(z,v,head,rise);
}`
