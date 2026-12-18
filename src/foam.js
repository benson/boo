// The two depth bands carry material coordinates with the aerated
// surface. Jitter individual sub-cell rims in those coordinates.
// At subpixel scales integrate to their average projected coverage.
export const bubbleDetail = `
float rims(vec2 parcel,float spacing,float radius,float footprint){
 vec2 q=parcel/spacing;
 uvec2 cell=uvec2(ivec2(floor(q)));
 uint h=(cell.x*1597334677u)^(cell.y*3812015801u);
 h=(h^(h>>16u))*2246822519u;
 h^=h>>13u;
 vec2 offset=(vec2(h&1023u,(h>>10u)&1023u)/1023.-.5)*.38;
 float r=min(.29*spacing,radius*(.75+.5*float(h>>20u)/4095.));
 float width=.24*r;
 float distanceToRim=abs(length(fract(q)-.5-offset)*spacing-r);
 float mean=6.2831853*r*width/(spacing*spacing);
 float blur=max(width,footprint);
 return mix(max(0.,1.-distanceToRim/blur)*width/blur,mean,smoothstep(.15,.48,footprint/spacing));
}`
