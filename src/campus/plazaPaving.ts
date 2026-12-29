import * as THREE from 'three'

// Adapted from the authorized zone_c plaza shader. The packed model contains the
// original sloping paving, but its custom onBeforeCompile hook is not serializable.
// Use survey coordinates so the concentric courses follow the two curved risers.
const paving = `
{
  vec2 q=vPlazaXZ-vec2(87.499, -76.789);float r=length(q),a=atan(q.y,q.x)+3.14159265,fw=fwidth(vPlazaXZ.x)+fwidth(vPlazaXZ.y);bool disc=r<13.19;
  float bh=disc?.088:.115,bw=disc?.08:.145,rr=r;if(r>24.){float s=(fract(a*3.0239)-.5)*8.;rr=r+.058*s*s;}
  float k=floor(rr/bh),n=max(1.,floor(6.2831853*(k+.5)*bh/bw)),t=a/6.2831853*n+plazaNoise(vec2(k,3.)),j=floor(t);
  vec2 e=vec2(min(fract(t),1.-fract(t))*6.2831853*r/n,min(fract(rr/bh),1.-fract(rr/bh))*bh);float w=.0045,fade=clamp(1.15-fw*5.,0.,1.),line=(1.-smoothstep(w,w+max(.004,fw*.8),min(e.x,e.y))),v=plazaNoise(vec2(j,k)),big=plazaNoise(floor(vPlazaXZ*.35))*.05;
  vec3 pink=mix(vec3(.40,.18,.155),vec3(.57,.30,.265),v),c=pink,cream=mix(vec3(.50,.40,.31),vec3(.66,.55,.45),v),red=mix(vec3(.36,.15,.10),vec3(.48,.22,.155),v),avg=vec3(.485,.24,.21);
  if(disc){float m5=mod(k,5.),m2=mod(k,2.);if(r>12.9){c=mix(vec3(.46,.24,.165),vec3(.60,.36,.26),v);avg=vec3(.53,.30,.21);}else if(r>11.85){c=m2<.5?cream:red;avg=vec3(.5,.33,.25);}else if(r>10.05){c=m5<2.5?red:cream;avg=m5<2.5?vec3(.42,.185,.13):vec3(.58,.475,.38);}else if(r>9.75){c=mix(vec3(.10,.10,.115),vec3(.17,.165,.18),v);avg=vec3(.135);}else{c=mod(k,3.)<.5?cream*.82:red;avg=vec3(.43,.23,.17);}}
  else if((r>19.55&&r<20.02)||(r>35.6&&r<36.2)){c=mix(vec3(.38,.385,.33),vec3(.54,.54,.47),v);avg=vec3(.46,.46,.40);}
  else if(r<13.5){c=mix(vec3(.46,.24,.165),vec3(.60,.36,.26),v);}
  c*=.95+big+.10*(plazaNoise(floor(vPlazaXZ*90.))-.5)*fade;c=mix(c,vec3(.085,.06,.05),line*.82*fade);c=mix(c,avg*.93,(1.-fade)*.9);
  float d0=r-13.5,d1=r-23.28;if(d0>0.&&d0<.75){bool g=d0>.15&&d0<.65;c=g?(fract(a*r/.034)<.45?vec3(.16,.165,.16):vec3(.025))*(1.-.35*step(.47,fract(d0*8.))):vec3(.33,.33,.30)*(.8+.35*plazaNoise(floor(vPlazaXZ*24.)));c=mix(c,g?vec3(.085):c,1.-fade);}
  if(d1>0.&&d1<.72){bool g=d1>.14&&d1<.60;c=g?(fract(a*r/.034)<.45?vec3(.13,.135,.14):vec3(.018))*(1.-.35*step(.47,fract(d1*8.))):vec3(.74,.75,.73)*(.88+.2*plazaNoise(floor(vPlazaXZ*18.)));c=mix(c,g?vec3(.07):c,1.-fade);}
  diffuseColor.rgb*=c;
}
`

export function finishPaving(scene: THREE.Scene) {
  const mesh = scene.getObjectByName('PLAZA/zone_c/41') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined
  if (!mesh) return
  const material = mesh.material.clone()
  material.name = 'plaza:radial-brick'
  material.customProgramCacheKey = () => 'plaza:radial-brick-v1'
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPlazaXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlazaXZ = position.xz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPlazaXZ;
        float plazaNoise(vec2 p) { return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }`)
      .replace('#include <map_fragment>', paving)
  }
  mesh.material = material
}
