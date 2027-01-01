import * as T from 'three'

// Smooth interpolation comes from the GPU sampler. The same tile is sampled
// at unrelated scales, so clouds can drift for hours without a seam.
export function noiseTile(){
  const data=new Uint8Array(128*128)
  let seed=784
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    data[i]=seed>>>24
  }
  const map=new T.DataTexture(data,128,128,T.RedFormat)
  map.wrapS=map.wrapT=T.RepeatWrapping
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}
export function atmosphere(noise:T.Texture){
  return new T.ShaderMaterial({
    name:'shu:weather-sky',side:T.BackSide,depthWrite:false,depthTest:false,fog:false,
    uniforms:{horizon:{value:new T.Color()},zenith:{value:new T.Color()},sunDir:{value:new T.Vector3()},
      weatherNoise:{value:noise},wind:{value:0},day:{value:1},cloud:{value:0},dusk:{value:0},flash:{value:0}},
    vertexShader:`varying vec3 skyPos;
    void main(){skyPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 skyPos;
    uniform vec3 horizon,zenith,sunDir;
    uniform float day,wind,cloud,dusk,flash;
    uniform sampler2D weatherNoise;
    float noiseSky(vec2 p){return texture2D(weatherNoise,p).r;}
    float starSeed(vec2 p){vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
    void main(){
      vec3 d=normalize(skyPos);
      float height=max(d.y,0.);
      float s=max(0.,dot(d,sunDir)),clear=1.-smoothstep(.05,.83,cloud);
      vec3 col=mix(horizon,zenith,1.-exp(-3.3*height));
      col+=vec3(1.,.235,.068)*dusk*clear*(.19+pow(s,5.)*1.45)*exp(-height*3.4);
      float horizonMask=smoothstep(.0,.13,height);
      vec2 loc=d.xz/(.15+height);
      vec2 p=loc*.032+vec2(wind,wind*.24);
      float a=noiseSky(p)*.51+noiseSky(p*2.35+vec2(.73,0.))*.26+noiseSky(p*5.1)*.14+noiseSky(p*12.7)*.09;
      float coverage=smoothstep(.53-.55*cloud,.76-.39*cloud,a)*horizonMask;
      vec3 wool=mix(vec3(.038,.062,.123),vec3(1.22,1.30,1.38),day);
      wool=mix(wool,vec3(.97,.42,.23),dusk*.8*clear);
      wool*=mix(1.,.52,cloud)*(.48+.75*a);
      col=mix(col,wool,coverage*(.80-.22*cloud));
      col+=mix(vec3(1.,.98,.81),vec3(1.,.47,.19),dusk)*clear*(1.-coverage*.84)*smoothstep(-.12,.02,sunDir.y)*
         (.32*pow(s,15.)+1.1*pow(s,340.)+7.*smoothstep(.99980,.99992,s));
      if(day<.99 && clear>.01 && d.y>0.){
        vec3 moon=normalize(vec3(-sunDir.x,.45+abs(sunDir.y)*.33,-sunDir.z));
        float m=max(0.,dot(d,moon));
        vec2 field=d.xz/(1.+height)*345.;
        float b=starSeed(floor(field));
        float stars=smoothstep(.975,.998,b)*(1.-smoothstep(.032,.245,length(fract(field)-.5)));
        col+=vec3(.74,.83,1.)*clear*(1.-day)*horizonMask*(1.-coverage)*(.165*pow(m,115.)+2.1*smoothstep(.99969,.99977,m)+stars*.85);
      }
      gl_FragColor=vec4(col+vec3(.50,.64,.91)*flash,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  })
}
