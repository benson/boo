import { incident } from './lighting.js'

// Pigment and strata stay in the rest frame. Light, shadows and the
// reflected rectangles use the displaced world point.
export const hideShader = `
${incident}
uniform vec3 oceanOrigin,lampX[8],lampY[8];
uniform vec4 eyeshine[8];
uniform bool depthOnly,ocular,lid,vault,rakingLight,panorama,daylight;
uniform float reveal,clock;
uniform sampler2D dermis,focus;
varying vec3 world,N,objectPoint;
varying float seam;

float fleck(vec2 q){return texture2D(dermis,q).a;}
float glints(vec3 p,vec3 ray){
 float sheen=0.;
 for(int i=0;i<8;i++){
   if(eyeshine[i].w<=.001)continue;
   vec3 x=lampX[i],y=lampY[i],n=normalize(cross(x,y));
   float a=dot(ray,n);
   if(a<.002)continue;
   vec3 delta=eyeshine[i].xyz-p;
   float t=dot(delta,n)/a;
   if(t<=0.)continue;
   vec3 v=ray*t-delta;
   vec2 d=abs(vec2(dot(v,normalize(x)),dot(v,normalize(y))))-vec2(length(x),length(y));
   float edge=length(max(vec2(0.),d));
   float spread=.087+.012*t;
   sheen+=min(1.6,eyeshine[i].w*.036)*exp(-edge*edge/(spread*spread))/(1.+.0028*t*t);
 }
 return sheen;
}
vec3 iris(vec3 p,vec3 v,vec3 n,vec3 hall,float d,float beam){
 // Parallax from the curved, transparent outer layer to the stroma.
 vec2 xy=p.xy*(1.+.09*(1.-clamp(dot(n,v),0.,1.)));
 float ripple=fleck(xy*.083)-.42;
 xy+=.024*ripple;
 float r=length(xy)/6.85;
 float a=atan(xy.y,xy.x);
 vec2 radial=vec2(cos(a),sin(a));
 float cloud=fleck(xy*.074);
 float fibre=fleck(radial*1.85+vec2(.17*r,.11*r)+.021*cloud);
 float b=a+.023*sin(9.*a+4.*r)+.008*(cloud-.45);
 vec2 spoke=vec2(cos(b),sin(b));
 float filaments=fleck(spoke*3.31+.095*r);
 float curl=b+.035*sin(16.*b+3.*r)*sin(4.*r)+.015*sin(b*31.-5.*r);
 float fine=sin(curl*226.+r*4.)*.48+.32*sin(571.*curl+cloud*4.)+.2*sin(883.*b);
 float trace=fleck(vec2(.35*r,2.3*sin(b))+.037*fibre);
 float fibres=.43+.28*fine+.38*trace;
 float crypt=fleck(.51*spoke+.22*r+.05*cloud);
 float pupil=.34+.102*reveal+.009*sin(clock*.87);
 float scallop=r+.024*(crypt-.45)+.008*(fibre-.5)+.003*fine;
 float pit=smoothstep(pupil-.005,pupil+.012,scallop);
 float band=exp(-abs(scallop-pupil-.091)*13.);
 float strata=.5+.5*sin(88.*scallop+9.*fibre+1.75*sin(b*24.));
 float light=clamp((.17+1.5*filaments)*(.37+fibre)*(.22+1.32*crypt),.11,1.74);
 vec3 stone=mix(vec3(.018,.056,.063),vec3(.26,.39,.31),smoothstep(.21,.76,crypt));
 vec3 mineral=stone*light*(.41+.2*strata+1.2*band);
 mineral+=vec3(.29,.215,.095)*smoothstep(.43,.81,fibre)*(.21+band);
 float wreath=exp(-54.*abs(scallop-pupil-.09-.042*cloud-.048*fibre));
 mineral*=.31+1.22*fibres;
 mineral+=vec3(.12,.094,.039)*(wreath+.41*strata*trace);
 mineral*=1.-smoothstep(.71,1.05,r);
 mineral*=.38+.52*smoothstep(pupil,pupil+.085,r);
 mineral+=vec3(.036,.092,.096)*smoothstep(.5,.72,cloud)*fibres;
 vec3 base=vec3(.001,.003,.005)+pit*mineral;
 base+=vec3(.028,.054,.061)*smoothstep(.95,1.35,r)*(.33+cloud);
 float facing=clamp(dot(v,n),0.,1.);
 float spec=glints(hall,reflect(-v,normalize(n+.004*(texture2D(dermis,xy*.27).rgb-.5))));
 float fresnel=pow(1.-facing,3.);
 float edge=smoothstep(.1,.86,n.y);
 float focusEye=daylight?1.:1.-smoothstep(12.,55.,d);
 return base*(.42+beam*1.25)*(.05+.95*focusEye)*(.28+.72*edge)
   +vec3(.63,.89,.92)*spec*(.22+.6*focusEye)
   +vec3(.031,.11,.13)*(.36+beam)*fresnel;
}
void main(){
 if(depthOnly){gl_FragColor=vec4(-world.y/600.,0.,0.,1.);return;}
 vec3 v=normalize(cameraPosition-world),p=objectPoint;
 vec3 hall=world-oceanOrigin;
 float d=length(cameraPosition-world);
 vec4 light=incidentAt(hall);
 float beam=light.r/(.28+light.r);
 vec3 sun=normalize(vec3(-light.g,max(.001,light.r),light.b));
 vec3 n=normalize(N);
 if(lid)n=normalize(cross(dFdx(world),dFdy(world)));
 if(dot(n,v)<0.)n=-n;
 vec2 q=vault?vec2(p.x+p.y,p.z*.31):p.xy+p.z*vec2(.23,.17);
 float fault=fleck(q*.034);
 vec2 warp=q*.15+fault*.22;
 vec4 relief=texture2D(dermis,warp);
 float grit=fleck(q*.87);
 float seamNoise=fleck(vec2(q.x*.009,q.y*.061)+.024*fault);
 float vein=p.z*.77+q.y*.38+1.21*fault+.28*relief.a+.09*grit;
 if(vault)vein=vein*.16+fault*.79+relief.a*.36+q.x*.39;
 float cracks=exp(-42.*abs(fract(vein)-.5));
 float stripe=.5+.5*sin(vein*6.283);
 float lichen=smoothstep(.55,.79,.54*seamNoise+.21*grit+.25*relief.a);
 vec3 rock=mix(vec3(.027,.041,.045),vec3(.176,.184,.15),clamp(.63*relief.a+.36*stripe+.42*fault-.21,0.,1.));
 rock*=1.-cracks*.81;
 rock=mix(rock,vec3(.43,.46,.34),lichen*.82);
 if(lid)rock*=.68+.48*seam;
 vec3 normal=normalize(n+vec3(relief.r-.5,.0,relief.g-.5)*.68);
 float angle=max(dot(normal,sun),0.);
 float caustic=smoothstep(.12,.61,angle)*light.a/(.23+light.a)*(.21+fleck(q*.24)+texture2D(focus,(hall.xz+sun.xz*max(0.,-hall.y))*.064+clock*.00042).r);
 vec3 film=rock*(.18+angle*(.41+.93*beam+.48*caustic));
 if(lid){
   float edge=exp(-seam*33.)*(.24+.95*grit);
   film+=vec3(.13,.23,.24)*edge*(.23+beam+glints(hall,reflect(-v,normal)));
 }
 if(ocular && !daylight){
   film=iris(p,v,n,hall,d,beam);
   float shade=length(objectPoint.xy*vec2(.088,.123));
   film*=1.-.66*smoothstep(.79,1.12,shade);
 }
 if(daylight){
   if(world.y<.5)discard;
   float key=max(0.,dot(normal,normalize(vec3(.62,.64,.44))));
   vec3 air=rock*(.75+1.73*key);
   if(ocular){
     vec3 reflected=reflect(-v,n);
     float sky=smoothstep(-.04,.06,reflected.y);
     air=iris(p,v,n,hall,d,.82)+vec3(.76,.89,.93)*(.018+.12*sky);
   }
   air+=vec3(.29,.42,.45)*exp(-abs(world.y-.5)*.37);
   gl_FragColor=vec4(mix(air,vec3(1.48,1.58,1.5),smoothstep(32.,405.,d)),1.);
   return;
 }
 if(panorama){
   float path=rakingLight?max(0.,d-72.):max(0.,d-26.);
   if(vault)film=rock*vec3(.51,.91,.95)*(.18+1.22*max(0.,dot(n,normalize(vec3(.68,-.41,.61)))));
   vec3 fog=vec3(.002,.059,.079);
   gl_FragColor=vec4(mix(film,fog,1.-exp(-path*.009)),2.);
   return;
 }
 vec3 attenuation=exp(-d*vec3(.045,.022,.018));
 vec3 water=vec3(.002,.023,.047);
 gl_FragColor=vec4(mix(film*attenuation,water,smoothstep(70.,520.,d)),max(1.,600.-d));
}`
