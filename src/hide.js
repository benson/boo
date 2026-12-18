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
varying vec3 world,N,objectPoint,localView;
varying float seam;

float fleck(vec2 q){return texture2D(dermis,q).a;}
float glints(vec3 p,vec3 ray,float roughness){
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
   // Subpixel strips through the observation glass need an angular
   // footprint wide enough to survive the pane's filtered lookup.
   float spread=.045+(panorama?max(.024,roughness):roughness)*t;
   float x2=edge*edge/(spread*spread);
   float lobe=exp(-x2)+.085*exp(-.08*x2);
   sheen+=min(1.6,eyeshine[i].w*.056)*lobe/(1.+(panorama?.00013:.00045)*t*t);
 }
 return sheen;
}
vec3 iris(vec3 p,vec3 v,vec3 n,vec3 hall,float d,float beam){
 // Trace the view through the spherical surface onto two recessed
 // layers. Use the undistorted point for scratches and the wet film.
 vec3 ray=refract(-normalize(localView),normalize(p),.89);
 vec2 slope=ray.xy/max(.16,-ray.z);
 vec2 disc=p.xy+slope*max(0.,p.z-9.55);
 vec2 back=disc+.46*slope;
 float r=length(disc)/6.25;
 float theta=atan(disc.y,disc.x);
 vec2 radial=vec2(cos(theta),sin(theta));

 // The iris contracts around a slightly uneven aperture. Stretch
 // the fibres with it, keeping the outer pigment ring fixed.
 float radius=.296+.124*reveal+.012*sin(clock*.91);
 vec2 aperture=disc*vec2(.954,1.055);
 float rim=length(aperture)/6.25-radius*(1.+.043*sin(3.*theta+.5)+.023*cos(7.*theta)+.032*radial.x);
 float t=clamp(rim/(1.-radius),0.,1.);
 float root=fleck(back*.104);
 float arc=theta+.031*sin(9.*theta+4.*t)+.062*(root-.4)+.021*sin(19.*theta-2.*t);
 vec2 spoke=vec2(cos(arc),sin(arc));
 float bundles=fleck(.74*radial+.083*t);
 float furrow=fleck(2.11*spoke+.14*t+.032*root);
 float fine=fleck(4.8*spoke+.16*t);
 float strand=.5+.5*sin(arc*213.+2.3*sin(arc*71.+t*6.)+furrow*3.);
 float thread=.5+.5*sin(arc*427.+fine*4.+t*4.);
 float fibres=clamp(.21+1.48*(furrow-.37)+.86*(fine-.4)+.27*strand+.16*thread,.08,1.2);
 float collar=t-.18-.15*(bundles-.42)-.056*sin(13.*theta+.21);
 float ridge=exp(-abs(collar)*23.);
 float cleft=exp(-abs(collar-.07)*16.);
 float depth=fleck(normalize(back+vec2(.0001))*1.17+length(back)*.021);
 float crypt=smoothstep(.48,.72,fleck(back*vec2(.32,.21)+furrow*.063));
 float folds=.5+.5*sin(152.*r+6.*root+1.3*furrow);
 float pits=smoothstep(.55,.85,fleck(disc*.41+spoke*.13));
 vec3 pigment=mix(vec3(.036,.078,.082),vec3(.154,.174,.132),smoothstep(.25,.72,bundles));
 pigment*=.32+.91*fibres+.25*depth;
 pigment*=.78+.46*root-.34*cleft;
 pigment*=1.-.43*crypt-.48*pits+.12*folds;
 pigment+=vec3(.099,.076,.046)*ridge*(.39+fibres);
 pigment*=smoothstep(-.012,.061,t)*(1.-.78*smoothstep(.66,1.,t));
 float opening=smoothstep(-.007,.008,rim+.009*(fine-.4));
 vec3 base=mix(vec3(.0006,.0013,.002),pigment,opening);
 // Dark limbus and a pale, incomplete arc of age outside it.
 float edge=r+.012*(root-.4);
 float age=exp(-abs(edge-1.073)*26.)*(.28+.95*root);
 vec3 sclera=vec3(.061,.091,.087)*(.52+root)+vec3(.23,.254,.218)*age;
 base=mix(base,vec3(.004,.011,.014),smoothstep(.91,.99,edge));
 base=mix(base,sclera,smoothstep(1.015,1.085,edge));

 vec2 uv=p.xy;
 vec2 scratch=mat2(.84,.54,-.54,.84)*uv;
 float scuff=fleck(vec2(scratch.x*.071,scratch.y*2.1+.15*sin(scratch.x*.83)));
 float scratches=smoothstep(.65,.84,scuff)*smoothstep(.36,.65,fleck(uv*.18));
 // Hairline scuffs curve across the film. Filter the groove at
 // distance and let it interrupt the clean fixture reflection.
 float groove=scratch.y+.032*scratch.x*scratch.x+.014*scuff;
 float width=max(.008,fwidth(groove));
 float nick=min(abs(groove-1.14),abs(groove+.93));
 float scar=(1.-smoothstep(0.,width*1.34,nick))*min(1.,.01/width)
           *smoothstep(.29,.56,fleck(scratch*.145));
 float haze=smoothstep(.22,.74,fleck(uv*.052));
 base+=vec3(.041,.066,.075)*(.03+.11*haze+.91*scratches+.73*scar);
 float facing=clamp(dot(v,n),0.,1.);
 float fresnel=pow(1.-facing,3.);
 float spec=glints(hall,reflect(-v,normalize(n+.003*(texture2D(dermis,uv*.27).rgb-.5))),.011);
 float clarity=daylight||panorama?1.:1.-smoothstep(20.,76.,d);
 float key=panorama?1.24:.55+.8*beam;
 // Absorption is applied once in the ocean pass below.
 return base*key
   +vec3(.76,.95,1.)*spec*(panorama?1.79:.18+.93*clarity)*(1.-.14*haze-.31*scar)
   +vec3(.037,.095,.112)*(.43+beam)*fresnel;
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

 if(ocular && !daylight){
   film=iris(p,v,n,hall,d,beam);
   film*=1.-.63*smoothstep(1.17,1.63,length(objectPoint.xy)/6.25);
 }
 // At the lid margin, a narrow convex meniscus picks up the lamps.
 if(panorama && rakingLight && !ocular)
   film=rock*(.21+1.02*max(0.,dot(n,normalize(vec3(-.73,.51,.35)))));
 if(lid){
   vec3 along=cross(dFdx(world)*dFdy(seam)-dFdy(world)*dFdx(seam),n);
   vec3 wet=normalize(n+normalize(along+vec3(.00001))*(.45-13.*seam));
   float line=exp(-abs(seam-.018)*69.);
   float shine=glints(hall,reflect(-v,wet),.06);
   film+=vec3(.39,.64,.68)*line*(.18+.46*beam+1.5*shine)*(.56+grit);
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
   if(rakingLight)film=film*vec3(.74,1.,1.02)+vec3(.001,.009,.013);
   vec3 fog=vec3(.002,.059,.079);
   gl_FragColor=vec4(mix(film,fog,1.-exp(-path*.009)),2.);
   return;
 }
 vec3 attenuation=exp(-d*vec3(.045,.022,.018));
 vec3 water=vec3(.002,.023,.047);
 gl_FragColor=vec4(mix(film*attenuation,water,smoothstep(70.,520.,d)),max(1.,600.-d));
}`
