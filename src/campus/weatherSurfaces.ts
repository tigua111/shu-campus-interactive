import * as T from 'three'
import type { RoofMap } from './roofMap'

const floors=new Set(['terrain','PLAZA/zone_c/41','PLAZA/zone_c/40','PLAZA/zone_c/7','EXIT/zone_b/13',
  'B/p_broadcast/4','C/p_comm/6','SE/zone_d/34','FIELD/p_track/0','FIELD/p_track/1','A/p_hall/6',
  'plaza:tile-gap','communication:apron','hall:north-apron'])
const windowNames=new Set(['SHOPS/p_shops2/9','L/p_library/11','BRIDGE/p_tower/4','STUDIO/i_food/17','SHOPS/i_food2/8','L/i_library2/5'])

// Reuse the brick and stone shaders, including their previous custom UV hooks.
// Shade ONLY exposed upward faces; a roof over the sample keeps the floor dry.
const finish=`
if(wxAmount.x+wxAmount.y>.002 && wxPos.w>.6){
  vec2 coord=wxPos.xz*wxGrid.xy+wxGrid.zw;
  float roof=texture2D(wxRoofs,coord).r*127.5;
  if(roof<wxPos.y+.85){
    vec2 tex=wxPos.xz;
    float v=.66*texture2D(wxNoise,tex*.005).r+.34*texture2D(wxNoise,tex*.019).r;
    float pool=smoothstep(.40,.73,v);
    float glance=1.-abs(normalize(cameraPosition-wxPos.xyz).y);
    float wet=sqrt(wxAmount.x);
    vec2 cell=tex*1.35;
    float seed=texture2D(wxNoise,(floor(cell)+.5)/128.).r;
    float r=length(fract(cell)-vec2(.27+.46*seed,.71-.4*seed));
    float t=fract(wxAmount.z*1.7+seed*7.);
    float ring=(1.-smoothstep(.005,.029,abs(r-.28*t)))*(1.-t)*step(.58,seed);
    vec3 water=outgoingLight*(1.-wet*(.29+.22*pool));
    water+=wxSky*wet*(.021+.26*pool*glance*glance+.22*ring*(1.-smoothstep(5.,15.,distance(wxPos.xyz,cameraPosition))));
    float frost=smoothstep(.10,.61,v+.16*texture2D(wxNoise,tex*.17).r);
    vec3 white=vec3(.76,.855,.94)*(.12+.88*wxAmount.w)*(.70+.35*v)+outgoingLight*.28;
    outgoingLight=mix(water,white,wxAmount.y*(.29+.60*frost));
  }
}`

type Surface=T.MeshLambertMaterial|T.MeshStandardMaterial|T.MeshPhongMaterial
export class WeatherSurfaces {
  private readonly amount=new T.Vector4()
  private readonly sky=new T.Color()
  private readonly lit: {mat:Surface;gain:number}[]=[]
  private readonly glow:T.Points<T.BufferGeometry,T.ShaderMaterial>
  private readonly bulbs:T.Vector3[]=[]
  private readonly pool=new T.PointLight(0xffcb87,0,10,1.6)
  constructor(scene:T.Scene,roof:RoofMap,noise:T.Texture,coarse:boolean){
    const touched=new Set<T.Material>()
    const v=new T.Vector3(),m=new T.Matrix4()
    scene.traverseVisible(mesh=>{
      if(!(mesh instanceof T.Mesh)||Array.isArray(mesh.material))return
      if(mesh.name==='campus:lamp-heads' && mesh instanceof T.InstancedMesh){
        for(let i=0;i<mesh.count;i++){
          mesh.getMatrixAt(i,m);this.bulbs.push(new T.Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.matrixWorld))
        }
      }
      const mat=mesh.material as Surface
      if(!mat.emissive)return
      const lamp=mesh.name==='LAMPS/p_lamps/1'
      if(lamp||windowNames.has(mesh.name)){
        const copy=mat.clone();copy.emissive.setHex(lamp?0xffcf75:0xffcc87);copy.emissiveIntensity=0
        this.lit.push({mat:copy,gain:lamp?2.5:1.32});mesh.material=copy
        if(lamp){
          const pos=mesh.geometry.attributes.position
          for(let i=0;i<pos.count;i++){
            v.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)
            if(!this.bulbs.some(p=>v.distanceToSquared(p)<.65))this.bulbs.push(v.clone())
          }
        }
        return
      }
      if(mesh instanceof T.InstancedMesh || touched.has(mat))return
      if(!floors.has(mesh.name)&& !/\/pavers-[^/]+\.webp/.test((mat.map?.image as HTMLImageElement|undefined)?.src??''))return
      touched.add(mat)
      const before=mat.onBeforeCompile,key=mat.customProgramCacheKey()
      mat.customProgramCacheKey=()=>key+'|shu-weather-paving-1'
      mat.onBeforeCompile=(shader,r)=>{
        before.call(mat,shader,r)
        Object.assign(shader.uniforms,{wxNoise:{value:noise},wxGrid:{value:roof.uv},wxRoofs:{value:roof.texture},wxAmount:{value:this.amount},wxSky:{value:this.sky}})
        shader.vertexShader='varying vec4 wxPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
          wxPos=vec4((modelMatrix*vec4(position,1.)).xyz,abs(normalize(mat3(modelMatrix)*normal).y));`)
        shader.fragmentShader=`varying vec4 wxPos;uniform sampler2D wxNoise,wxRoofs;uniform vec4 wxGrid,wxAmount;uniform vec3 wxSky;\n`+shader.fragmentShader.replace('#include <opaque_fragment>',finish+'\n#include <opaque_fragment>')
      }
      mat.needsUpdate=true
    })
    const geo=new T.BufferGeometry().setFromPoints(this.bulbs)
    const halo=new T.ShaderMaterial({uniforms:{brightness:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`#include <common>
      #include <logdepthbuf_pars_vertex>
      varying float fade;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);fade=1.-smoothstep(48.,105.,-p.z);
      gl_PointSize=clamp(910./max(1.,-p.z),4.,120.);p.xyz-=normalize(p.xyz)*.35;
      gl_Position=projectionMatrix*p;
      #include <logdepthbuf_vertex>
      }`,
      fragmentShader:`#include <logdepthbuf_pars_fragment>
      varying float fade;uniform float brightness;
      void main(){float a=max(0.,1.-2.*length(gl_PointCoord-.5));gl_FragColor=vec4(1.,.61,.22,brightness*fade*(.37*pow(a,3.)+.58*pow(a,13.)));
      #include <logdepthbuf_fragment>
      }`})
    this.glow=new T.Points(geo,halo);this.glow.name='campus:lamp-halos';this.glow.raycast=()=>{};scene.add(this.glow)
    if(!coarse)scene.add(this.pool)
  }
  update(dt:number,day:number,night:number,rain:number,snow:number,horizon:T.Color,eye:T.Vector3){
    this.amount.set(rain,snow,this.amount.z+dt,day);this.sky.copy(horizon)
    this.glow.visible=night>.015;this.glow.material.uniforms.brightness.value=night
    for(const {mat,gain} of this.lit)mat.emissiveIntensity=gain*night
    if(!this.pool.parent)return
    let d=144
    if(night>.01)for(const p of this.bulbs){const q=p.distanceToSquared(eye);if(q<d){d=q;this.pool.position.copy(p)}}
    this.pool.intensity=night*14*(1-T.MathUtils.smoothstep(d,32,144))
  }
}
