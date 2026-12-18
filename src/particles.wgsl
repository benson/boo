// Metres, seconds, axes (x, height, station). Units of mass are one
// water parcel. C is the APIC affine velocity gradient, J the volume ratio.
struct Parcel {
  pos:vec3f, J:f32,
  velocity:vec3f, age:f32,
  C:mat3x3f,
  foam:f32, fill:f32, spare:vec2f
}
struct Cell {
  m:atomic<i32>, x:atomic<i32>, y:atomic<i32>, z:atomic<i32>
}
struct Boundary {
  water:vec4f, hide:vec4f, solid:vec4f, motion:vec4f
}
struct Settings {
  slots:u32, tick:u32, dx:f32, dt:f32,
  origins:array<vec4f,4>,
  stride:u32
}
@group(0) @binding(0) var<uniform> sim:Settings;
@group(0) @binding(1) var<storage,read_write> particles:array<Parcel>;
@group(0) @binding(2) var<storage,read_write> grid:array<Cell>;
@group(0) @binding(3) var<storage,read> bath:array<Boundary>;
@group(0) @binding(4) var<storage,read_write> ledger:array<Cell>;
@group(0) @binding(5) var<storage,read_write> renderData:array<vec2u>;
const n=48u;
const area=n*n;
const cube=n*area;
const units=65536.;
// Grow the active slot window without moving live APIC states.
fn indexOf(i:u32)->u32{return (i/sim.slots)*sim.stride+(i%sim.slots);}
fn idx(p:vec3u,z:u32)->u32{return z*cube+p.x+n*p.y+area*p.z;}
fn column(p:vec3f,z:u32)->u32{
 let xz=vec2u(clamp(floor(p.xz/sim.dx+.5),vec2f(0),vec2f(47)));
 return z*area+xz.x+n*xz.y;
}
fn addGrid(k:u32,m:f32,q:vec3f){
 atomicAdd(&grid[k].m,i32(round(units*m)));
 atomicAdd(&grid[k].x,i32(round(units*q.x)));
 atomicAdd(&grid[k].y,i32(round(units*q.y)));
 atomicAdd(&grid[k].z,i32(round(units*q.z)));
}
// Opposite signs on conversion into particles and back to the ocean.
// All three components cross the bridge, including impact pressure.
fn exchange(k:u32,sign:i32,v:vec3f){
 let p=vec3i(round(v*4096.))*sign;
 atomicAdd(&ledger[k].m,sign);
 atomicAdd(&ledger[k].x,p.x);
 atomicAdd(&ledger[k].y,p.y);
 atomicAdd(&ledger[k].z,p.z);
}
fn hash(s:u32)->f32{
 var x=s*747796405u+2891336453u;
 x=((x>>((x>>28u)+4u))^x)*277803737u;
 return f32((x>>22u)^x)/4294967296.;
}
fn weights(f:vec3f)->mat3x3f{
 let a=1.5-f; let b=f-1.; let c=f-.5;
 return mat3x3f(.5*a*a,.75-b*b,.5*c*c);
}
// Sample the upward volume flux in the breaking layer, converting only
// resolved top parcels. A staggered block of slots visits each column.
@compute @workgroup_size(128) fn seed(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 let z=i/sim.slots;
 let slot=i%sim.slots;
 if(sim.origins[z].w<=0. || particles[indexOf(i)].J>0.){return;}
 let r=(slot+sim.slots-((sim.tick*area*4u)%sim.slots))%sim.slots;
 if(r>=4u*area){return;}
 let k=r/4u;
 let a=k%n;let b=k/n;
 if(min(a,b)<5u||max(a,b)>42u){return;}
 let cell=z*area+k;
 let h=bath[cell];let w=h.water;
 let s=h.solid;
 if(w.w < -10.){return;}
 if(w.x<s.z && w.x>s.y && s.x<.02){return;}
 if(w.x<sim.dx*3.||w.x>sim.dx*44.||h.hide.x>w.x+.01){return;}
 let side=dot(w.yz-h.motion.zw,h.motion.xy);
 let submerged=smoothstep(s.y-.08,s.y+.04,w.x)*(1.-smoothstep(s.z,s.z+.1,w.x));
 let bank=submerged*(1.-smoothstep(.02,.38,s.x));
 let approach=max(0.,-side)*bank;
 // The swept cross section of a plunging body ejects a radial
 // sheet at its perimeter. Couple only while it pierces the water.
 let jet=max(0.,-s.w)*bank;
 let slope=vec2f(bath[cell+1].water.x-bath[cell-1].water.x,
   bath[cell+n].water.x-bath[cell-n].water.x)/(2.*sim.dx);
 let spill=max(0.,-dot(w.yz,slope/max(.6,length(slope))));
 let breach=smoothstep(-.18,.0,h.hide.x-w.x)*max(0.,h.hide.y);
 let drive=max(max(w.w,approach+jet),max(breach,spill*.62));
 let edge=min(min(a,b),47u-max(a,b));
 // Convert the resolved breaking flux per tick / sheet spacing.
 let chance=clamp((drive-.42)*(6.*sim.dt/sim.dx)*.75,0.,.75)*smoothstep(4.,10.,f32(edge));
 let key=i+sim.tick*200000u;
 if(hash(key)>=chance){return;}
 // Stratify the entering mass across each face. Decorrelation
 // between successive layers prevents columns of identical drops.
 let sub=vec2f(f32(r%2u),f32((r/2u)%2u))-.5+
   .75*(vec2f(hash(key+8421u),hash(key+25111u))-.5);
 let xz=(vec2f(f32(a),f32(b))+.5*sub)*sim.dx;
 // Normal inflow at a barrier turns upward, retaining tangential flow.
 let vel=w.yz+(approach+jet*.52)*h.motion.xy;
 let v=vec3f(vel.x,clamp(max(w.w,0.)+approach+jet*.76+breach*.65+spill*.32,0.,5.),vel.y);
 var p:Parcel;
 p.pos=vec3f(xz.x,w.x+sim.dx*.19,xz.y);
 p.velocity=clamp(v,vec3f(-5.),vec3f(5.));
 p.J=1.;p.foam=0.;
 particles[indexOf(i)]=p;
 exchange(cell,-1,p.velocity);
}

@compute @workgroup_size(128) fn scatter(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;let a=particles[indexOf(i)];
 if(a.J==0.){return;}
 let z=i/sim.slots;
 let xp=a.pos/sim.dx;
 let base=floor(xp-.5);
 let W=weights(xp-base);
 // MLS stress term, compressible water with zero tensile pressure.
 // P = rho0 c^2 (J^-gamma - 1) / gamma. c = 5 m/s, gamma = 4.
 let p=6.25*max(0.,1./(a.J*a.J*a.J*a.J)-1.);
 let stress=4.*sim.dt*a.J*p/(sim.dx*sim.dx);
 for(var k=0u;k<3u;k++){for(var j=0u;j<3u;j++){for(var l=0u;l<3u;l++){
   let node=base+vec3f(f32(l),f32(j),f32(k));
   let w=W[l].x*W[j].y*W[k].z;
   let d=(node-xp)*sim.dx;
   addGrid(idx(vec3u(node),z),w,w*(a.velocity+a.C*d+stress*d));
 }}}
}
fn contact(v:vec3f,normal:vec3f,obstacle:vec3f,d:f32)->vec3f{
 let rel=dot(v-obstacle,normal);
 return v+normal*max(0.,min(2.,-d/sim.dt)-rel);
}
@compute @workgroup_size(128) fn integrate(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;let m=atomicLoad(&grid[i].m);
 if(m<=1){return;}
 let z=i/cube;
 let cell=z*area+i%n+n*((i/area)%n);
 let h=bath[cell];
 let y=f32((i/n)%n)*sim.dx;
 var v=vec3f(f32(atomicLoad(&grid[i].x)),f32(atomicLoad(&grid[i].y)),f32(atomicLoad(&grid[i].z)))/f32(m);
 v.y-=9.81*sim.dt;
 let normal=normalize(vec3f(-h.hide.z,1.,-h.hide.w));
 v=contact(v,normal,vec3f(0.,h.hide.y,0.),(y-h.hide.x)*normal.y);
 // Extrude the signed horizontal section between the measured keel
 // and crest. Select the nearest face, including the underside.
 let s=h.solid;
 let d=max(s.x,max(y-s.z,s.y-y));
 if(d<.16){
   var nrm=vec3f(h.motion.x,0.,h.motion.y);
   if(d>s.x){nrm=vec3f(0.,select(-1.,1.,y-s.z>s.y-y),0.);}
   v=contact(v,nrm,vec3f(h.motion.z,s.w,h.motion.w),d);
 }
 v=clamp(v,vec3f(-6.),vec3f(6.));
 atomicStore(&grid[i].x,i32(round(v.x*units)));
 atomicStore(&grid[i].y,i32(round(v.y*units)));
 atomicStore(&grid[i].z,i32(round(v.z*units)));
}

@compute @workgroup_size(128) fn gather(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;var a=particles[indexOf(i)];
 if(a.J==0.){return;}
 let z=i/sim.slots;
 let xp=a.pos/sim.dx;let base=floor(xp-.5);
 let W=weights(xp-base);
 var C:mat3x3f;var v=vec3f(0.);
 var density=0.;
 for(var k=0u;k<3u;k++){for(var j=0u;j<3u;j++){for(var l=0u;l<3u;l++){
   let node=base+vec3f(f32(l),f32(j),f32(k));
   let g=idx(vec3u(node),z);
   let w=W[l].x*W[j].y*W[k].z;
   let u=vec3f(f32(atomicLoad(&grid[g].x)),f32(atomicLoad(&grid[g].y)),f32(atomicLoad(&grid[g].z)))*(w/units);
   let d=(node-xp)*(4./sim.dx);
   C+=mat3x3f(u*d.x,u*d.y,u*d.z);
   v+=u;
   density+=w*f32(atomicLoad(&grid[g].m))/units;
 }}}
 a.velocity=v;a.C=C;
 let div=C[0].x+C[1].y+C[2].z;
 a.J=clamp(a.J*(1.+div*sim.dt),.72,1.12);
 a.pos+=v*sim.dt;a.age+=sim.dt;
 let cell=column(a.pos,z);
 let h=bath[cell];
 let height=a.pos.y-h.water.x;
 a.fill=smoothstep(.25,3.,density);
 let air=1.-smoothstep(.4,4.,density);
 // Aeration requires a deforming free surface. Ballistic motion
 // alone carries existing bubbles without generating new ones.
 let strain=abs(div)+.5*length(vec3f(C[1].x+C[0].y,C[2].x+C[0].z,C[2].y+C[1].z));
 let entrain=air*smoothstep(.1,1.2,density)*min(12.,.31*strain);
 a.foam=clamp(a.foam*exp(-sim.dt*3.4)+sim.dt*entrain*(1.-a.foam),0.,1.);
 let q=a.pos/sim.dx;
 let leaving=any(q<vec3f(2.))||any(q>vec3f(45.));
 if(leaving || (height<0. && v.y<=h.water.w && a.age>.032) || a.age>1.6){
   exchange(cell,1,v);a.J=0.;
 }
 particles[indexOf(i)]=a;
}
@compute @workgroup_size(128) fn pack(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;let a=particles[indexOf(i)];
 // Use the ten fraction bits of a positive half in [1,2). Keep
 // separate aeration and local volume fraction for reconstruction.
 let optics=1.+(round(63.*a.foam)*16.+round(15.*a.fill))/1024.;
 renderData[i]=select(vec2u(0),vec2u(pack2x16float(a.pos.xy),pack2x16float(vec2f(a.pos.z,optics))),a.J>0.);
}
