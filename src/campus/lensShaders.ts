export const vertex = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
`
const common = /* glsl */ `
  varying vec2 vUv;
  uniform highp sampler2D zTex;
  uniform sampler2D hdr, historyTex, fxTex, glowTex, motionTex;
  uniform vec2 px, invFocal, jitter;
  uniform float logFar, phase, shutter, tour, aerial;
  uniform bool valid, hasMotion, lite;
  uniform mat4 reprojection;
  float depthAt(vec2 uv){return exp2(texture2D(zTex,uv).r*logFar)-1.;}
  vec3 viewPoint(vec2 uv,float z){return vec3((2.*(uv-jitter)-1.)*invFocal,-1.)*z;}
  float lensLuma(vec3 rgb){return dot(rgb,vec3(.2126,.7152,.0722));}
  // reprojection = previous stable VP * current camera world matrix.
  // Compare stable screen positions, never interpret TAA jitter as motion.
  vec3 previous(vec2 uv,float z){
    vec4 old=reprojection*vec4(viewPoint(uv,z),1.);
    vec2 delta=.5+.5*old.xy/max(.01,old.w)-(uv-jitter);
    if(hasMotion)delta+=texture2D(motionTex,uv).rg;
    return vec3(delta,old.w);
  }
`

// Half-resolution obscurance. Pick the shorter finite differences so the
// reconstructed normal doesn't bridge a foreground silhouette and its background.
export const gather =
  common +
  /* glsl */ `
  vec3 point(vec2 uv){return viewPoint(uv,depthAt(uv));}
  vec3 shorter(vec3 a,vec3 b){return abs(a.z)<abs(b.z)?a:b;}
  float obscurance(vec2 uv){
    vec3 p=point(uv);
    float d=-p.z;
    if(d>115.)return 1.;
    vec3 dx=shorter(point(uv+vec2(px.x,0))-p,p-point(uv-vec2(px.x,0)));
    vec3 dy=shorter(point(uv+vec2(0,px.y))-p,p-point(uv-vec2(0,px.y)));
    vec3 n=normalize(cross(dx,dy)+vec3(0.,0.,1e-12));
    float angle=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583)))+phase);
    vec2 dir=vec2(cos(angle),sin(angle));
    float radius=min(.92,.34+.022*d);
    float pixels=clamp(radius/(2.*d*invFocal.y*px.y),3.,46.);
    float occ=0.;
    int count=lite?5:10;
    for(int i=0;i<10;i++){
      if(i>=count)break;
      float t=(float(i)+.5)/float(count);
      vec2 at=uv+round(dir*(1.+t*t*pixels))*px;
      vec3 v=point(at)-p;
      float len=max(length(v),.001);
      occ+=max(0.,(dot(n,v)-.003)/len-.08)*(1.-smoothstep(.08*radius,radius,len));
      dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
    }
    return 1.-min(.50,occ*2.25/float(count))*(1.-smoothstep(55.,115.,d));
  }
  void main(){
    vec2 centre=(floor(vUv/px)+.5)*px;
    vec3 c=texture2D(hdr,vUv).rgb;
    float y=lensLuma(c);
    vec3 glow=min(c,vec3(6.))*smoothstep(.73,1.55,y);
    gl_FragColor=vec4(glow,obscurance(centre));
  }
`

// Downsample and blur bright areas only, keeping dark edges and UI untouched.
export const diffuseGlow =
  common +
  /* glsl */ `
  // The directional shadow camera is orthographic. Transform the camera
  // origin and one ray delta, then advance linearly in shadow coordinates.
  // Reuse the existing 1/6 bloom pass; shafts occupy its unused alpha channel.
  #ifdef CAMPUS_INDOOR
  float sunlight(vec2 uv){return 0.;}
  #else
  uniform highp sampler2DShadow sunDepth;
  uniform mat4 eyeToSun;
  uniform vec3 sunView;
  float sunlight(vec2 uv){
    vec3 ray=viewPoint(uv,1.);
    float reach=min(44.,max(0.,depthAt(uv)*length(ray)-.20));
    if(reach<.8)return 0.;
    ray=normalize(ray);
    vec3 origin=eyeToSun[3].xyz;
    vec3 delta=mat3(eyeToSun)*ray*(reach/12.);
    // A fixed interleaved offset breaks up steps without flicker at rest.
    float offset=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
    vec3 p=origin+delta*offset;
    float lit=0.;
    for(int i=0;i<12;i++){
      if(all(lessThan(abs(p-.5),vec3(.499)))) lit+=texture(sunDepth,p);
      p+=delta;
    }
    float mu=max(0.,dot(ray,sunView));
    float forward=.19+.81*mu*mu+1.4*pow(mu,14.);
    return (lit/12.)*forward*(1.-exp(-reach*.0035));
  }
  #endif
  void main(){
    vec3 c=texture2D(fxTex,vUv).rgb*4.;
    vec2 d=vec2(1.,0.);
    for(int i=0;i<12;i++){
      float r=float(i)/12.;
      c+=texture2D(fxTex,vUv+px*d*(2.+r*14.)).rgb;
      d=mat2(-.73737,.67549,-.67549,-.73737)*d;
    }
    gl_FragColor=vec4(c/16.,sunlight(vUv));
  }
`

// Store view depth in history alpha. Disocclusion rejection, local colour
// bounds and reactive blending catch moving screens and abrupt lighting changes.
export const resolve =
  common +
  /* glsl */ `
  void main(){
    float z=depthAt(vUv);
    vec3 fresh=texture2D(hdr,vUv).rgb;
    float ao=texture2D(fxTex,vUv).a;
    // Do not imprint contact darkening on luminous signage or the sky.
    ao=mix(ao,1.,smoothstep(.65,1.6,lensLuma(fresh)));
    vec3 result=fresh*ao;
    if(valid){
      vec3 old=previous(vUv,z); vec2 at=vUv+old.xy;
      vec4 hist=texture2D(historyTex,at);
      float tolerance=max(.045,.021*z);
      if(old.z>0. && all(lessThan(abs(at-.5),vec2(.49999))) && abs(hist.a-old.z)<tolerance){
        vec3 a=texture2D(hdr,vUv+vec2(px.x,0)).rgb;
        vec3 b=texture2D(hdr,vUv-vec2(px.x,0)).rgb;
        vec3 c=texture2D(hdr,vUv+vec2(0,px.y)).rgb;
        vec3 d=texture2D(hdr,vUv-vec2(0,px.y)).rgb;
        vec3 lo=min(fresh,min(min(a,b),min(c,d)));
        vec3 hi=max(fresh,max(max(a,b),max(c,d)));
        vec3 clamped=clamp(hist.rgb,lo*max(0.,ao-.09),hi*min(1.,ao+.09)+.001);
        float change=abs(lensLuma(result-hist.rgb))/(.08+lensLuma(result+hist.rgb));
        float weight=mix(.87,.40,smoothstep(.5,20.,length(old.xy/px)));
        weight*=1.-.85*smoothstep(.20,.68,change);
        result=mix(result,clamped,weight);
      }
    }
    gl_FragColor=vec4(result,z);
  }
`

export const finish =
  common +
  /* glsl */ `
  void main(){
    vec4 center=texture2D(historyTex,vUv);
    float z=center.a;
    vec3 col=center.rgb;
    vec2 velocity=vec2(0.);
    if(valid && shutter>0.)velocity=previous(vUv,z).xy/px*shutter;
    float speed=length(velocity);
    velocity*=min(1.,(6.+4.*tour)/max(speed,.001));
    // Keep text and near interactions in focus. Aerial views have a deeper focal plane.
    float coc=smoothstep(mix(29.,270.,aerial),mix(168.,780.,aerial),z)*(1.38+tour*.62);
    if(!lite && (speed>.52 || coc>.34)){
      vec3 sum=col*2.;float total=2.;
      vec2 disc=vec2(.0,.8);
      for(int i=0;i<6;i++){
        float t=(float(i)+.5)/6.;
        vec2 q=vUv+px*((t-.5)*velocity+disc*coc);
        vec4 tap=texture2D(historyTex,q);
        float w=1.-smoothstep(.03,.17,abs(tap.a-z)/max(.4,z));
        sum+=tap.rgb*w;total+=w;
        disc=mat2(.5,.8660254,-.8660254,.5)*disc;
      }
      col=sum/total;
    }
    // Mild aerial perspective, before the one and only display transform.
    float mist=(1.-exp(-max(0.,z-9.)*.00132))*.60*(1.-smoothstep(500.,1150.,z));
    col=mix(col,vec3(.49,.635,.78),mist);
    vec2 radius=px*7.;
    vec4 light=texture2D(glowTex,vUv)*.5;
    light+=.125*(texture2D(glowTex,vUv+radius)+texture2D(glowTex,vUv-radius)
                +texture2D(glowTex,vUv+vec2(radius.x,-radius.y))+texture2D(glowTex,vUv+vec2(-radius.x,radius.y)));
    col+=light.rgb*(.064+.018*tour);
    // Stop a bright background leaking onto nearby faces and shelf edges.
    float beam=min(light.a,.0045*z)*smoothstep(.6,3.,z);
    col+=vec3(1.,.847,.61)*beam*(1.-smoothstep(.56,1.5,lensLuma(col)));
    vec2 v=vUv-.5;
    col*=1.-(.21+tour*.22)*dot(v,v);
    gl_FragColor=vec4(max(col,vec3(0.)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 outC=gl_FragColor.rgb;
    float l=lensLuma(outC);
    // Gentle film toe for shaded arcades; split tone only mid-range values,
    // keeping signs and lamp whites neutral. UI is drawn separately.
    float shade=1.-smoothstep(.14,.51,l);
    float sunlit=smoothstep(.38,.76,l)*(1.-smoothstep(.78,.98,l));
    outC=mix(vec3(l),outC,1.04-.07*shade);
    outC=mix(outC,outC*outC*(3.-2.*outC),.145);
    outC+=shade*vec3(.014,.024,.029)+sunlit*vec3(.019,.007,-.011);
    float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))))-.5;
    gl_FragColor=vec4(outC+noise*(.004+tour*.008),1.);
  }
`
