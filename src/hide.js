import { incident } from './lighting.js'
// Bind-space triplanar gradients keep the pattern attached to the moving hide.
// A second, rotated octave breaks up long folds. Alpha carries pigment.
export const hideShader = `
${incident}
uniform vec3 oceanOrigin;
uniform mat4 modelMatrix;
uniform bool depthOnly;
uniform bool rakingLight,daylight,panorama,ocular,iris,cup;
uniform float reveal,clock;
uniform vec3 albedo,socket;
uniform sampler2D dermis,focus;
varying vec3 objectPoint,world,N,bindNormal;
varying vec2 cupUV;

vec4 skinSample(vec3 p,vec3 axis){
  vec3 w=pow(abs(axis),vec3(4.));
  w/=max(.001,w.x+w.y+w.z);
  vec4 a=texture2D(dermis,p.zy);
  vec4 b=texture2D(dermis,p.xz);
  vec4 c=texture2D(dermis,p.xy);
  vec3 grad=vec3(0.);
  grad.zy+=w.x*(a.rg*2.-1.);
  grad.xz+=w.y*(b.rg*2.-1.);
  grad.xy+=w.z*(c.rg*2.-1.);
  return vec4(grad,dot(w,vec3(a.a,b.a,c.a)));
}
void main(){
  if(depthOnly){
    gl_FragColor=vec4(-world.y/600.,0.,0.,1.);
    return;
  }
  vec3 v=normalize(cameraPosition-world);
  vec3 base=normalize(N)*(gl_FrontFacing?1.:-1.);
  vec3 axis=normalize(bindNormal);
  vec3 p=objectPoint;
  float d=length(cameraPosition-world);
  vec4 relief=skinSample(p*.237,axis);
  vec4 grain=skinSample(p.yzx*.813+.157,axis.yzx);
  vec4 mottle=skinSample(p*.061,axis);
  vec4 creases=skinSample(p.zxy*1.73+.51,axis.zxy);
  float close=1.-smoothstep(60.,170.,d);
  vec3 groove=relief.xyz+.62*grain.zxy+.39*mottle.xyz+close*.64*creases.yzx;
  float fissure=grain.w+.28*(relief.w-.42);
  // Cracked patches follow the folds instead of a constant cell size.
  float plate=smoothstep(.42,.49,fissure)*smoothstep(.32,.56,mottle.w);
  groove*=1.+.32*plate;
  vec3 slope=mat3(modelMatrix)*(groove-axis*dot(groove,axis))/24.;
  vec3 n=normalize(base+slope*(ocular?.008:.71));
  float dye=dot(vec3(relief.w,grain.w,mottle.w),vec3(.45,.3,.25));
  float scar=smoothstep(.65,.89,relief.w);
  float tone=.32+1.15*smoothstep(.266,.597,dye)+.22*plate;
  // Pale, abraded edges and a darker seam inside the fissure.
  tone*=1.+close*(.87*(creases.a-.42)+.13*clamp(groove.y-groove.x,-1.,1.));
  vec3 hide=mix(albedo*vec3(.79,.99,1.05),vec3(.21,.197,.175),scar*(.44+.55*grain.w))*tone;
  float occlusion=1.;
  if(cup){
    // The hollow below the rolled rim receives almost no skylight.
    occlusion=mix(.08,1.,smoothstep(.13,.86,cupUV.x));
    hide*=mix(.48,1.,cupUV.y);
  }
  // Use the deformed world point, even in the two observation cameras.
  vec3 hall=world-oceanOrigin;
  vec4 light=incidentAt(hall);
  float beam=light.x/(.28+light.x);
  vec3 sun=normalize(vec3(-light.g,max(.001,light.r),light.b));
  float upper=smoothstep(.04,.67,dot(base,sun));
  float lambert=max(0.,dot(n,sun));
  vec2 q=hall.xz+sun.xz*max(0.,-hall.y);
  float lens=texture2D(focus,q*.056+clock*.00042).r;
  float caustic=upper*light.a/(.23+light.a)*(.21+.94*lens);
  float rim=pow(1.-clamp(dot(base,v),0.,1.),3.);
  float diffuse=(.075+lambert*(.38+1.28*beam+1.17*caustic))*occlusion;
  vec3 water=vec3(.002,.023,.047);
  if(panorama){
    // The tunnel looks across the open sea, the shaft across the much
    // nearer arm crown. Absorb red first. Let the long arms disappear.
    float path=rakingLight?max(0.,d-105.):max(0.,d-430.);
    float sinking=max(0.,-world.y)*.029;
    vec3 trans=exp(-vec3(.0048,.0024,.0018)*path-sinking*.075);
    vec3 film=hide*diffuse*1.55+vec3(.017,.08,.095)*upper*(.25+caustic)*lambert;
    film+=vec3(.015,.08,.11)*upper*rim;
    vec3 fog=vec3(.0015,.019,.039);
    if(rakingLight)film+=hide*(.38+.22*rim)*occlusion;
    gl_FragColor=vec4(film*trans+fog*(1.-trans),2.);
    return;
  }
  float nearLight=max(.56*(1.-smoothstep(85.,235.,d)),reveal);
  float rake=lambert*(.34+.96*beam);
  vec3 film=hide*(diffuse+nearLight*(.23+2.65*rake));
  film*=1.+1.5*beam*smoothstep(48.,130.,d);
  film+=nearLight*vec3(.034,.164,.205)*(.32+1.21*caustic)*(.24+.76*beam)*(upper*rim+rake);
  if(rakingLight)film+=vec3(.04,.19,.22)*(.17+caustic)*(rim*.3+lambert);
  if(ocular){
    // A dark globe below the brow. Restrict the catchlight to the
    // reflecting part of the cornea, leaving the pupil black.
    float catchLight=pow(max(dot(base,normalize(v+sun)),0.),180.);
    float reflection=pow(max(0.,dot(reflect(-v,base),sun)),24.);
    vec3 eyeDelta=vec3(abs(p.x),p.yz)-socket;
    float theta=atan(eyeDelta.y-.05,dot(eyeDelta.xz,vec2(-.44,.9)));
    float radius=length(cross(eyeDelta,normalize(vec3(.902,.072,.43))));
    float fibre=texture2D(dermis,vec2(theta*.31831,.19*radius)).a;
    float band=smoothstep(.255,.31,radius)*(1.-smoothstep(.3,.375,radius));
    vec3 irisColor=vec3(.074,.067,.049)*(.19+1.82*fibre);
    // Diffuse reflection of the lit surface through a cloudy cornea.
    float skylight=pow(max(0.,dot(base,normalize(v+sun))),54.);
    vec3 globe=vec3(.002,.003,.004)*(.67+dye);
    film=(iris?mix(globe,irisColor,band):globe)*(.36+1.08*lambert);
    film+=vec3(.31,.56,.62)*(.22+.9*beam)*(.55*catchLight+.23*reflection+.046*rim+.117*skylight);
  }
  if(daylight){
    if(world.y<.5)discard;
    float key=max(0.,dot(n,normalize(vec3(.62,.64,.44))));
    vec3 skin=hide*(1.1+key*2.)+vec3(.12,.22,.24)*key;
    skin+=vec3(.29,.42,.45)*exp(-abs(world.y-.5)*.36);
    skin+=rim*vec3(.22,.34,.36);
    gl_FragColor=vec4(mix(skin,vec3(1.48,1.58,1.5),smoothstep(198.,1240.,d)),1.);
    return;
  }
  vec3 attenuation=exp(-d*vec3(.021,.009,.006));
  gl_FragColor=vec4(mix(film*attenuation,water,smoothstep(70.,520.,d)),max(1.,600.-d));
}`
