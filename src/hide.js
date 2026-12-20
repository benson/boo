import { incident } from './lighting.js'

import { transport, coastalMist } from './optics.js'

// Pigment and strata stay in the rest frame. Light, shadows and the
// reflected rectangles use the displaced world point.
export const hideShader = `
${incident}
${transport}
${coastalMist}
uniform vec3 oceanOrigin,lampX[8],lampY[8];
uniform vec4 eyeshine[8];
uniform vec3 bathSize;
uniform sampler2D filmMap,freeSurface,runoff;
uniform bool ocular,lid,vault,daylight;
uniform float reveal,clock,glazing;
uniform mat3 portBasis;
uniform vec3 portOrigin;
uniform sampler2D dermis;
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
   float spread=.045+roughness*t;
   float x2=edge*edge/(spread*spread);
   float lobe=exp(-x2)+.085*exp(-.08*x2);
   sheen+=min(1.6,eyeshine[i].w*.056)*lobe/(1.+.00045*t*t);
 }
 return sheen;
}
vec3 iris(vec3 p, out float polish, out vec3 polishNormal){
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
 polish=(1.-.14*haze-.31*scar);
 polishNormal=.003*(texture2D(dermis,uv*.27).rgb-.5);
 return base;
}
void main(){
 vec3 v=normalize(cameraPosition-world),p=objectPoint;
 vec3 hall=world-oceanOrigin;
 vec2 cell=(vec2(hall.x,-hall.z)-vec2(bathSize.x,0.))/bathSize.yz;
 #ifdef BREACH
 if((any(lessThan(cell,vec2(0.)))||any(greaterThan(cell,vec2(1.)))||
    world.y<texture2D(freeSurface,cell).r))discard;
 #endif
 float d=length(cameraPosition-world);
 vec4 light=incidentAt(hall);
 float beam=light.r/(.28+light.r);
 vec3 sun=toEmitter(light);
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
 // Only the material varies across the socket. All submerged parts
 // use the same incident field, diffuse response and optical path.
 float polish=0.;
 vec3 bump=vec3(relief.r-.5,.0,relief.g-.5)*.68;
 vec3 albedo=rock;
 if(ocular) albedo=iris(p,polish,bump);
 vec3 normal=normalize(n+bump);
 float angle=max(dot(normal,sun),0.);
 vec2 footprint=hall.xz+sun.xz*max(0.,-hall.y);
 float caustic=smoothstep(.12,.61,angle)*light.a/(.23+light.a)*
    clamp(light.a/max(.02,light.r),.45,1.65);
 vec3 reflected=reflect(-v,normal);
 if(daylight){
   // In the direct view the displaced ocean depth-tests the waterline.
   if(cameraPosition.y<.5 && world.y<.5)discard;
   float key=max(0.,dot(normal,normalize(vec3(.62,.64,.44))));
   vec3 air=albedo*(.75+1.73*key);
   air+=polish*vec3(.76,.89,.93)*(.018+.12*smoothstep(-.04,.06,reflected.y));
   vec2 chart=(portBasis*(world-portOrigin)).xy/52.;
   float margin=1.-smoothstep(.43,.49,max(abs(chart.x),abs(chart.y)));
   chart+=.5;
   float film=texture2D(runoff,chart).r;
   vec2 slope=vec2(texture2D(runoff,chart+vec2(.005,0.)).r,
                   texture2D(runoff,chart+vec2(0.,.005)).r)-film;
   float wet=margin*film/(.8+film);
   air*=1.-.16*wet;
   air+=wet*vec3(.31,.4,.42)*(.09*key+smoothstep(.32,.65,reflected.y+clamp(slope.y*.14,-.45,.45))*.22);
   // In the virtual camera, only integrate to the plane. The ocean
   // shader handles the leg from there to the real camera.
   float path=cameraPosition.y<.5?d*(world.y-.5)/(world.y-cameraPosition.y):d;
   gl_FragColor=vec4(aerial(air,path,max(.5,cameraPosition.y),world.y),1.);
   return;
 }
 float spec=0.;
 if(ocular) spec=polish*glints(hall,reflected,.014);
 if(lid){
   vec3 along=cross(dFdx(world)*dFdy(seam)-dFdy(world)*dFdx(seam),n);
   vec3 wet=normalize(n+normalize(along+vec3(.00001))*(.45-13.*seam));
   float line=exp(-abs(seam-.018)*69.);
   spec=glints(hall,reflect(-v,wet),.06)*line*(.56+grit);
 }
 float depth=max(0.,texture2D(freeSurface,cell).r-hall.y);
 vec3 irradiance=transmission(depth/sun.y);
 // Diffuse return from the upper hemisphere plus the directional
 // irradiance. The scattered part survives when the specular lobe misses.
 vec3 diffuse=downwelling(depth)*(.14+.54*beam+angle*(.24+1.32*beam));
 vec3 film=albedo*diffuse+irradiance*(albedo*angle*.43*caustic+vec3(.6,.74,.77)*spec);
 // In the observation captures the room lamps also illuminate the
 // water from the dry side. Treat the lit port as one diffuse disk,
 // with the solid angle of its opening and the nearby cluster's power.
 if(glazing!=0.){
   // World-to-port basis follows the sculpture, independent of the
   // viewer. In these coordinates +Z points towards the dry hall.
   vec3 qPort=portBasis*(world-portOrigin);
   vec3 dPort=portBasis*v;
   bool shaft=glazing>0.;
   float path=shaft?(13.45-qPort.z)/max(.06,dPort.z):
                    (14.3-qPort.z-abs(glazing));
   path=max(0.,path);
   vec3 key=transpose(portBasis)*vec3(0.,0.,1.);
   float energy=portLight(shaft,path);
   film=albedo*max(.05,dot(normal,key))*energy*transmission(path);
 }
 #ifdef BREACH
 {
   vec2 px=1./vec2(textureSize(filmMap,0));
   float sheet=texture2D(filmMap,cell).g;
   vec2 grad=vec2(texture2D(filmMap,cell+vec2(px.x,0.)).g-texture2D(filmMap,cell-vec2(px.x,0.)).g,
                  texture2D(filmMap,cell+vec2(0.,px.y)).g-texture2D(filmMap,cell-vec2(0.,px.y)).g);
   vec3 wet=normalize(mix(normal,n,.72)-vec3(grad.x,0.,-grad.y)*.29);
   float gleam=glints(hall,reflect(-v,wet),.035);
   float edge=pow(1.-abs(dot(wet,v)),4.);
   film+=min(1.,sheet)*vec3(.51,.74,.79)*(.6*gleam+.33*edge+.19*length(grad));
   gl_FragColor=vec4(film,.02);return;
 }
 #endif
 // Store outgoing radiance before attenuation back to the surface.
 gl_FragColor=vec4(film,max(1.,600.-d));
}`
