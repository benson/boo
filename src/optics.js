// Jerlov oceanic III. Williamson & Hollins (2022), Table 7, proposed
// inherent optical properties, m^-1. https://doi.org/10.1364/AO.470464
// Three monochromatic samples in renderer RGB order. Kd is a diffuse
// irradiance coefficient and cannot replace a + b on a sight line.
export const seawater = {
  nm: [620, 530, 460],
  absorption: [0.3, 0.0806, 0.104],
  scattering: [0.275, 0.291, 0.307],
  // Austin & Petzold values tabulated by Mobley, Optical Properties
  // of Water, Table 17. Linear interpolation on the 25 nm grid.
  diffuse: [0.34892, 0.11238, 0.12926],
  // Mean cosine of Petzold's average particle function (Mobley, ch. 6).
  g: 0.924,
}

// A marine layer above the last doorway. Integrate constant haze and a
// linear increase in extinction above 14 m along the sight line.
export const coastalMist = `
const vec3 overcast=vec3(1.48,1.58,1.5);
vec3 aerial(vec3 colour,float metres,float lower,float upper){
  float cloud=max(0.,upper-14.);
  float mean=.00075+.00016*cloud*cloud/max(.001,upper-lower);
  return mix(overcast,colour,exp(-mean*metres));
}
`

export const transport = `
const vec3 absorption=vec3(${seawater.absorption.join(',')});
const vec3 scattering=vec3(${seawater.scattering.join(',')});
const float asymmetry=${seawater.g};
const vec3 diffuseKd=vec3(${seawater.diffuse.join(',')});
vec3 downwelling(float depth){
  return exp(-max(0.,depth)*diffuseKd);
}
const float seaIOR=1.34;
vec3 transmission(float metres){
  return exp(-max(0.,metres)*(absorption+scattering));
}
vec3 throughWater(vec3 radiance,float metres){
  return radiance*transmission(metres);
}
float phaseHG(float mu){
  float g=asymmetry;
  float h=1.+g*g-2.*g*clamp(mu,-1.,1.);
  return (1.-g*g)/(12.5663706*h*sqrt(h));
}
vec3 toEmitter(vec4 light){
  return normalize(vec3(-light.g,max(.001,light.r),light.b));
}
// Equivalent diffuse aperture for light escaping through the shaft
// glazing or a four-metre slide bay. The same flux lights the solid
// and the intervening water, irrespective of which surface is hit.
uniform float portFlux;
float portLight(bool shaft,float path){
  float area=shaft?14.5*7.:3.22*4.;
  return portFlux/(area+3.14159*path*path);
}
vec3 portScatter(bool shaft,float path){
  // Integrate the two-way beam analytically with midpoint spreading
  // over the effective scattering length.
  vec3 c=absorption+scattering;
  vec3 span=(1.-transmission(2.*path))/(2.*c);
  return portLight(shaft,.5*span.g)*phaseHG(-.5)*scattering*span;
}
// Fixture atlas stores the first directional moment and focused
// irradiance. Convert its relative units to the room's cold key light.
// Attenuate both legs. Ray points away from the observer.
vec3 scatterAt(vec4 light,vec3 ray,float distanceWet,float depth){
  vec3 sun=toEmitter(light);
  float fluence=light.a/(.41+light.a);
  float phase=phaseHG(dot(sun,ray));
  // Direct beam plus diffuse illumination from the rest of the
  // upper hemisphere. Only the focused term carries caustics.
  float diffuse=light.r/(.22+light.r);
  vec3 beam=fluence*phase*transmission(depth/sun.y);
  vec3 sky=diffuse*phaseHG(.5*ray.y)*downwelling(depth);
  return vec3(.245,.91,1.24)*scattering*transmission(distanceWet)*(34.*beam+39.*sky);
}
`

// World-space single scattering, integrated once up to the closest
// surface. The incident and hide-depth atlases share hall coordinates.
export const columnLight = `
uniform sampler2D hideDepth;

vec3 scatter(vec3 origin,vec3 ray,float hit,float level){
  vec3 sum=vec3(0.);
  // T_green(20m) < .0006, bound the quadrature even on misses.
  float lengthWet=min(20.,max(0.,hit));
  // Use the tier budget over the short visible interval. Concentrate
  // samples around the entry point where optical gradients are large.
  int steps=max(10,shadowSteps/2);
  for(int i=0;i<steps;i++){
    float u=(float(i)+.5)/float(steps);
    float t=lengthWet*u*u;
    float dt=2.*lengthWet*u/float(steps);
    vec3 v=origin+ray*t;
    vec4 light=incidentAt(v);
    float depth=max(0.,level-v.y);
    vec2 q=vec2(v.x,-v.z-bounds.z*.5)/384.+.5;
    float top=600.*textureLod(hideDepth,q,1.).r;
    vec2 incoming=light.gb/max(.001,light.r);
    if(dot(incoming,incoming)>.001 && top < -v.y){
      q-=incoming*(-v.y-top)/384.;
      top=600.*textureLod(hideDepth,q,1.).r;
    }
    float shade=smoothstep(top-.4,top+.4,-v.y)*
      (1.-smoothstep(.46,.5,max(abs(q.x-.5),abs(q.y-.5))));
    sum+=scatterAt(light,ray,t,depth)*dt*(1.-shade);
  }
  return sum;
}`
