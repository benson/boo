import * as T from 'three'

// Spatial reconstruction in display-referred RGB. No history trails on
// droplets or disocclusions. Use a 12-tap footprint (four corners omitted),
// stretching the filter along contours and clipping ringing to local bounds.
export function reconstruction(geometry) {
  const image = new T.WebGLRenderTarget(1, 1, { depthBuffer: false })
  const pass = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { source: { value: image.texture } },
      vertexShader: `
      varying vec2 st;
      void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `
      uniform sampler2D source;
      varying vec2 st;
      float lum(vec3 c){return dot(c,vec3(.25,.625,.125));}
      float kernel(vec2 d,vec2 n,float edge){
        vec2 axis=vec2(dot(d,n),dot(d,vec2(-n.y,n.x)));
        axis*=vec2(1.+.15*edge,1.-.32*edge);
        // Compact polynomial approximation to the two-lobe sinc.
        float r=min(dot(axis,axis),4.);
        float w=1.-.25*r;
        return (1.-r)*w*w*w*w;
      }
      void main(){
        vec2 dim=vec2(textureSize(source,0));
        vec2 q=st*dim-.5, base=floor(q), f=q-base;
        vec3 taps[12];
        const vec2 offsets[12]=vec2[12](
          vec2(0,0),vec2(1,0),vec2(0,1),vec2(1,1),
          vec2(0,-1),vec2(1,-1),vec2(-1,0),vec2(-1,1),
          vec2(2,0),vec2(2,1),vec2(0,2),vec2(1,2));
        for(int i=0;i<12;i++) taps[i]=texture2D(source,(base+offsets[i]+.5)/dim).rgb;
        vec3 a=taps[0],b=taps[1],c=taps[2],d=taps[3];
        vec3 lo=min(min(a,b),min(c,d)), hi=max(max(a,b),max(c,d));
        vec2 g=vec2(lum(b+d-a-c),lum(c+d-a-b));
        vec2 n=dot(g,g)>1.e-7?normalize(g):vec2(1.,0.);
        float contrast=lum(hi-lo);
        float edge=smoothstep(.02,.24,contrast);
        vec3 sum=vec3(0.),ring=vec3(0.);
        float norm=0.;
        for(int i=0;i<12;i++){
          float w=kernel(offsets[i]-f,n,edge);
          sum+=taps[i]*w;
          norm+=w;
          if(i>=4)ring+=taps[i];
        }
        vec3 center=sum/max(norm,.001);
        // Directional post AA along the local edge. Increase smoothing
        // on unresolved high-contrast thin lines, leave flat tiles alone.
        vec2 tangent=vec2(-n.y,n.x)/dim;
        vec3 along=.5*(texture2D(source,st+.67*tangent).rgb+
                       texture2D(source,st-.67*tangent).rgb);
        float alias=smoothstep(.02,.18,abs(lum(along-center)));
        center=mix(center,along,edge*(.22+.38*alias));
        vec3 detail=(a+b+c+d)*.25-ring*.125;
        center+=detail*(.26-.19*edge);
        gl_FragColor=vec4(clamp(center,lo,hi),1.);
      }`,
    }),
  )
  pass.frustumCulled = false
  return { image, pass }
}

// Joint spatial/radiometric weights preserve narrow reflected fixtures.
// Keep the rough mip chain for spreading highlights as the wave slope rises.
export const reflectedSample = `
  uniform bool reconstruct;
  vec3 planarSample(vec2 uv,float lod){
    vec3 guide=textureLod(tDiffuse,uv,lod).rgb;
    if(!reconstruct || lod>=1.)return guide;
    vec2 size0=vec2(textureSize(tDiffuse,0));
    vec2 p=uv*size0-.5,f=fract(p);
    vec3 sum=vec3(0.);
    float total=0.;
    for(int i=0;i<4;i++){
      vec2 off=vec2(i%2,i/2);
      vec3 v=textureLod(tDiffuse,(floor(p)+off+.5)/size0,0.).rgb;
      vec3 delta=(v-guide)/(.09+guide);
      vec2 w=1.-abs(off-f);
      float k=w.x*w.y/(1.+dot(delta,delta)*.25);
      sum+=v*k;
      total+=k;
    }
    return mix(sum/max(total,1.e-8),guide,lod);
  }`
