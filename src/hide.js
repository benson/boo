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
   float spread=.14+.028*t;
   sheen+=min(1.6,eyeshine[i].w*.036)*exp(-edge*edge/(spread*spread))/(1.+.0028*t*t);
 }
 return sheen;
}
vec3 iris(vec3 p,vec3 v,vec3 n,vec3 hall,float d,float beam){
 // Folds in the stroma follow the ragged pupil margin. Surface wear
 // lives on the cornea, optically above those darker layers.
 float facing=clamp(dot(v,n),0.,1.);
 vec2 uv=p.xy;
 vec2 xy=uv*(1.+.09*(1.-facing));
 float cloud=fleck(xy*.057);
 float silt=fleck(xy*.23);
 xy+=vec2(.54*(cloud-.42),.47*(fleck(xy.yx*.093)-.4));
 float spread=.8+.32*reveal+.079*sin(clock*.68);
 vec2 q=xy/vec2(4.93,1.52*spread);
 q.y+=.39*sin(4.5*q.x+.39*sin(.5*clock))+.24*q.x;
 q.y*=1.+.12*sin(8.*q.x+.21*clock)+.3*q.x;
 float r=length(q)+.14*(cloud-.4)+.12*(silt-.4);
 float pit=smoothstep(.92,1.05,r);
 float strata=.56*r+.19*xy.y+.18*sin(.83*xy.x+.4*xy.y)+.55*cloud;
 vec2 bedding=vec2(xy.x*.055,strata*.71);
 float fibre=fleck(bedding+vec2(.14*silt,.085*cloud));
 float layer=.5+.5*sin(strata*32.+2.8*fibre+cloud*5.);
 float sediment=smoothstep(.48,.81,fibre+.12*silt);
 float rim=exp(-3.1*abs(r-1.12));
 vec3 stone=mix(vec3(.014,.036,.038),vec3(.116,.129,.093),sediment);
 stone*=.42+.4*layer+.5*cloud+.38*rim;
 stone+=vec3(.047,.038,.015)*rim*layer;
 float limbus=length(xy*vec2(.115,.15))+.31*(cloud-.43);
 vec3 base=mix(vec3(.001,.003,.005),stone,pit);
 base*=1.-.81*smoothstep(.6,1.3,limbus);
 vec2 scratch=mat2(.84,.54,-.54,.84)*uv;
 float grit=fleck(uv*.91);
 float scuff=fleck(vec2(scratch.x*.071,scratch.y*1.6+.15*sin(scratch.x*.83)));
 float scratches=smoothstep(.66,.84,scuff+.035*grit)*smoothstep(.38,.64,silt);
 float haze=smoothstep(.27,.73,cloud+.1*grit);
 float grains=smoothstep(.72,.85,grit+.17*silt);
 base+=vec3(.049,.075,.078)*(.09+.39*haze+1.14*scratches+.87*grains);
 float spec=glints(hall,reflect(-v,normalize(n+.021*(texture2D(dermis,uv*.27).rgb-.5))));
 float focusEye=daylight?1.:1.-smoothstep(14.,54.,d);
 float key=panorama?.86:.46+.78*beam;
 return base*key*(.07+.93*focusEye)
   +vec3(.5,.72,.75)*spec*(.16+.24*focusEye)*(1.-.6*haze)
   +vec3(.023,.071,.089)*(.32+beam)*pow(1.-facing,3.);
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
 float split=abs(fleck(vec2(.041*q.x,.097*q.y)+.047*relief.a)-.46);
 float faultLine=1.-smoothstep(.002,.028,split);
 rock*=(1.-cracks*.81)*(1.-.85*faultLine);
 rock+=vec3(.02,.019,.016)*exp(-85.*abs(split-.037));
 rock=mix(rock,vec3(.43,.46,.34),lichen*.82);
 if(lid)rock*=.49+.46*seam;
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
   if(rakingLight && !ocular)film=rock*(.21+1.02*max(0.,dot(n,normalize(vec3(-.73,.51,.35)))));
   if(vault)film=rock*vec3(.51,.91,.95)*(.18+1.22*max(0.,dot(n,normalize(vec3(.68,-.41,.61)))));
   if(rakingLight)film=film*vec3(.74,1.,1.02)+vec3(.001,.009,.013);
   vec3 fog=vec3(.002,.059,.079);
   gl_FragColor=vec4(mix(film,fog,1.-exp(-path*.009)),2.);
   return;
 }
 vec3 attenuation=exp(-d*vec3(.045,.022,.018));
 vec3 water=vec3(.002,.023,.047);
 gl_FragColor=vec4(mix(film*attenuation,water,smoothstep(70.,520.,d)),max(1.,600.-d));
}`
