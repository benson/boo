import * as T from 'three'
import { waveSizes, orbital } from './offshore.js'
import { transport, coastalMist } from './optics.js'

// Project a padded screen grid onto the tangent plane. Concentrate rows
// towards the horizon, but sample the ocean in world metres throughout.
// Fade the finite wake into the unbounded spectral field at the sponge.
const disturbance = `
uniform sampler2D wake;
vec4 response(vec2 xz){
  vec2 uv=vec2(.5+xz.x/72.,-xz.y/142.);
  vec2 edge=min(uv,1.-uv)*vec2(72.,142.);
  // The doorway is in the edge sponge. Match the first complete
  // model wavelength to the ambient FFT before the projected near row.
  return textureLod(wake,uv,0.)*smoothstep(0.,12.,edge.x)*smoothstep(0.,24.,edge.y);
}
`
const vertexShader =
  waveSizes +
  orbital +
  disturbance +
  `
varying vec3 world;
varying vec2 rest;
vec3 orbit(int band,float spacing){
  float size=span[band];
  float fade=1.-smoothstep(.035,.20,spacing/size);
  if(fade<=0.)return vec3(0.);
  vec2 texel=rest*float(N)/size;
  ivec2 base=ivec2(floor(texel));
  vec2 f=fract(texel);
  return fade*mix(
    mix(sampleD(base,band),sampleD(base+ivec2(1,0),band),f.x),
    mix(sampleD(base+ivec2(0,1),band),sampleD(base+ivec2(1,1),band),f.x),f.y);
}
void main(){
  vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  mat3 axes=transpose(mat3(viewMatrix));
  float u=position.x*1.32;
  vec3 mid=axes*vec3(u/focal.x,0.,-1.);
  vec3 up=axes[1]/focal.y;
  float top=clamp(-mid.y/max(up.y,.0001),-1.75,1.5);
  float f=.5-.5*position.y;
  vec3 ray=mid+mix(top,-1.75,f*f)*up;
  float h=cameraPosition.y-.5;
  float t=min(1800.,h/max(-ray.y,.00001));
  // Reserve the final guard rows for the trough beneath the observer.
  // Projection to mean sea level alone opens holes under passing crests.
  t*=1.-.91*smoothstep(.91,1.,f);
  rest=cameraPosition.xz+ray.xz*t;
  float spacing=max(t*2.64/(288.*focal.x),t*t/h*length(ray)*up.y*(top+1.75)*2.*f/216.);
  world=vec3(rest.x,.5,rest.y)+orbit(0,spacing)+orbit(1,spacing)+orbit(2,spacing);
  world.y+=response(rest).r;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`

const fragmentShader =
  waveSizes +
  transport +
  coastalMist +
  disturbance +
  `
varying vec3 world;
varying vec2 rest;
uniform sampler2D low,middle,high,reflection;
uniform mat4 reflectedView;
void main(){
  // texel centres denote integer FFT samples. Use each screen derivative
  // independently for anisotropic filtering along the line of sight.
  vec2 phase=vec2(.5/float(N));
  vec4 a=texture(low,rest/span.x+phase);
  vec4 b=texture(middle,rest/span.y+phase);
  vec4 c=texture(high,rest/span.z+phase);
  vec2 slope=a.xy+b.xy+c.xy;
  float spread=max(0.,a.z+b.z+c.z-dot(a.xy,a.xy)-dot(b.xy,b.xy)-dot(c.xy,c.xy));
  vec2 dx=vec2(.36,0.);
  slope-=vec2(response(rest+dx).x-response(rest-dx).x,
              response(rest+dx.yx).x-response(rest-dx.yx).x)/.72;
  vec3 normal=normalize(vec3(slope.x,1.,slope.y));
  vec3 eye=normalize(cameraPosition-world);
  vec3 ray=refract(-eye,normal,1./seaIOR);
  vec3 sea=vec3(35.,64.,78.)*phaseHG(.5*ray.y)*scattering/
      (absorption+scattering+diffuseKd*max(0.,-ray.y));
  vec3 bounced=reflect(-eye,normal);
  vec4 proj=reflectedView*vec4(bounced,0.);
  vec2 st=proj.xy/max(.001,proj.w)*.5+.5;
  // Angular reflection spread doubles the unresolved slope error.
  float radius=2.*sqrt(spread)*reflectedView[1][1]*float(textureSize(reflection,0).y)*.5;
  vec4 mirage=textureLod(reflection,st,clamp(log2(1.+abs(radius)),0.,7.));
  float cosine=clamp(dot(eye,normal),0.,1.);
  float t=sqrt(1.-(1.-cosine*cosine)/(seaIOR*seaIOR));
  vec2 r=(vec2(cosine,seaIOR*cosine)-vec2(seaIOR*t,t))/(vec2(cosine,seaIOR*cosine)+vec2(seaIOR*t,t));
  vec3 sky=overcast;
  float edge=min(min(st.x,st.y),min(1.-st.x,1.-st.y));
  vec3 reflected=sky+smoothstep(0.,.04,edge)*(mirage.rgb-mirage.a*sky);
  vec3 surface=mix(sea,reflected,.5*dot(r,r));
  float foam=1.-(1.-a.w)*(1.-b.w)*(1.-clamp(response(rest).z,0.,1.));
  surface=mix(surface,sky*(.38+.24*normal.y),foam);
  // Homogeneous coastal mist under the same overcast sky as the hide.
  float path=length(cameraPosition-world);
  gl_FragColor=vec4(aerial(surface,path,world.y,cameraPosition.y),1.);
}`

export function horizonMesh(fields, reflectedView, reflection, wake) {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2, 288, 216),
    new T.ShaderMaterial({
      uniforms: { ...fields, reflection, reflectedView, wake },
      vertexShader,
      fragmentShader,
      side: T.DoubleSide,
    }),
  )
  mesh.frustumCulled = false
  return mesh
}
