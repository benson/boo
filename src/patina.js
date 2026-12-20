// UVs are in metres / 1.6 on every static fitting. The same small offset
// bends the colour, normal, occlusion and roughness maps together.
export const tileSurface = `
#ifdef FIRED
  vec2 metric=vMapUv*1.6;
  vec2 uvSet=vMapUv+.00074*sin(metric.yx*5.2+sin(metric*2.1)+float(hallId));
  vec2 grid=uvSet*16.;
  float resolved=1.-smoothstep(.18,.85,max(fwidth(grid.x),fwidth(grid.y)));
  // Offset facing walls independently, without crossing a batch boundary
  // when a rig moves. originalPoint is in the undeformed room mesh.
  vec3 facing=normalize(cross(dFdx(originalPoint),dFdy(originalPoint)));
  vec3 course=floor(abs(facing)*originalPoint*3.+.25);
  vec2 id=floor(grid)+float(hallId)*vec2(117.,49.)+course.xz+course.y*vec2(5.,7.);
  float firing=cellHash(id);
  float batch=cellHash(floor(id/vec2(11.,6.)));
  vec2 edge=abs(fract(grid)-.5);
  float joint=smoothstep(.454,.489,max(edge.x,edge.y));
  float repair=step(.985,firing);
  float chip=(1.-smoothstep(.009,.065,max(fwidth(grid.x),fwidth(grid.y))))*smoothstep(.409,.473,max(edge.x,edge.y))*
     smoothstep(.76,.92,cellHash(floor(grid*19.)))*step(.87,cellHash(id.yx));
  float uprightTile=1.-abs(facing.y);
  float brine=hallId==13?0.:uprightTile*exp(-abs(originalPoint.y)*2.45);
  float polish=(1.-uprightTile)*exp(-2.9*pow(abs(originalPoint.x-.23*sin(originalPoint.z*1.7)),2.));
  #define vMapUv uvSet
  #define vNormalMapUv uvSet
  #define vAoMapUv uvSet
  #define vRoughnessMapUv uvSet
#endif
#include <map_fragment>
#ifdef FIRED
  vec3 glazeTint=vec3(1.)+vec3(.16,.055,-.082)*(batch-.5);
  glazeTint+=.092*(firing-.5)-repair*vec3(.22,.11,.04);
  diffuseColor.rgb*=mix(vec3(1.),glazeTint,resolved)*(1.-.07*polish);
  diffuseColor.rgb*=1.-resolved*joint*(.09+.46*brine)-.38*chip;
#endif`

export const finish = `
#include <roughnessmap_fragment>
#ifdef FIRED
  roughnessFactor=clamp(roughnessFactor+resolved*(.11*(batch-.5)+.13*(firing-.5)
    +.17*repair+.44*chip)-polish*.057,.046,1.);
#endif
#if defined(PLATED) || defined(PAINTED)
  vec2 metalUV=originalPoint.xz+vec2(.47,1.)*originalPoint.y;
  float streak=texture2D(waveA,metalUV*vec2(3.71,.38)).g;
  float grain=texture2D(waveB,metalUV*1.7).r;
  float deposit=smoothstep(.545,.713,grain*.54+streak*.46);
  #ifdef PLATED
    // Condensation on the cold risers and isolated oxide on collars.
    float rust=smoothstep(.68,.81,streak)*deposit;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.081,.034),rust*.68);
    roughnessFactor=mix(roughnessFactor,.59,.61*deposit);
    roughnessFactor=mix(roughnessFactor,.092,smoothstep(.68,.79,grain)*(1.-deposit));
  #else
    float worn=deposit*(.15+.35*exp(-abs(originalPoint.y-.76)*5.));
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.53,.55,.48),worn);
    roughnessFactor=mix(roughnessFactor,.64,worn);
  #endif
#endif`

export const surfaceHash = `
float cellHash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.103,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
`

// Coalesced beads on the air side of observation glass. Use the pane's
// world position, including in mirrors. Fade before droplets alias.
export const condensate = `
  vec2 cell=vec2(pane.x+.89*pane.z,pane.y)*vec2(68.,52.);
  float detail=1.-smoothstep(.27,1.,length(fwidth(cell)));
  vec2 bead=fract(cell)-.5;
  vec2 key=floor(cell);
  bead+=.49*(vec2(cellHash(key),cellHash(-key))-.5);
  float radius=.19*cellHash(key+12.);
  float wet=detail*(1.-smoothstep(radius,radius+.06,length(bead)));
  normal=normalize(normal+wet*.84*vec3(bead.x,bead.y,.89*bead.x));`
