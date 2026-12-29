import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { groundHeight as ground, streets, type Vec2 } from './data'
import { insideSolid, type Obstacle } from './geometry'
import { landing, sections, offset, kerbHeight, type Section } from './managementWay'
import net from './streets/box.json'
import asphalt from './streets/asphalt.webp'
import pavers from './streets/pavers.webp'
import brick from './streets/brick.webp'
import aggregate from './streets/aggregate.webp'

// zone_e #10 柏油、#6 人行磚、#0 校園磚、p_mgmt #4 洗石子。
// UV 以沿路里程和橫向距離計算，轉彎處也不會把整片貼圖拉長。
function surface(color:number, url?:string) {
  const map=url ? new T.TextureLoader().load(url) : null
  if(map){
    map.colorSpace=T.SRGBColorSpace
    map.wrapS=map.wrapT=T.RepeatWrapping
    map.anisotropy=4
  }
  return new T.MeshStandardMaterial({map,color,roughness:.92,side:T.DoubleSide})
}
class Batch {
  xyz:number[]=[]
  uv:number[]=[]
  indices:number[]=[]
  constructor(readonly material:T.Material,readonly scale=1){}
  vertex(p:Vec2,y:number,u:number,v:number){
    this.xyz.push(p.x,ground(p.x,p.z)+y,p.z)
    this.uv.push(u/this.scale,v/this.scale)
  }
  band(a:Section,b:Section,d0:number,d1:number,h:number,side=0,h1=h,n=1,rise=0){
    const base=this.xyz.length/3
    for(const p of [a,b]) for(let k=0;k<=n;k++) {
      const u=k/n,d=d0+(d1-d0)*u
      this.vertex(offset(p,side*p.half+d),h+(h1-h)*u+(p===b?rise:0),p.s,d)
    }
    for(let i=base;i<base+n;i++) this.indices.push(i,i+1,i+n+1,i+1,i+n+2,i+n+1)
  }
  build(scene:T.Scene,name:string){
    if(!this.xyz.length) return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    g.setIndex(this.indices);g.computeVertexNormals()
    const mesh=new T.Mesh(g,this.material)
    mesh.receiveShadow=true;mesh.name='M-WAY/'+name;scene.add(mesh)
  }
}
function near(p:Vec2,x:number,z:number,r:number){return Math.hypot(p.x-x,p.z-z)<r}
function shift(p:Section,s:number):Section{return {...p,x:p.x+p.nz*s,z:p.z-p.nx*s,s:p.s+s}}

export function addManagementStreet(scene:T.Scene,obstacles:Obstacle[]) {
  const batches={
    asphalt:new Batch(surface(0xd6d4ce,asphalt),7.5),
    paving:new Batch(surface(0xffffff,pavers),1.85),
    apron:new Batch(surface(0xffffff,brick),2.25),
    cement:new Batch(surface(0xffffff,aggregate),2.8),
    kerb:new Batch(surface(0xc9c6b9)),gutter:new Batch(surface(0x898983)),steel:new Batch(surface(0x45484a)),
    yellow:new Batch(surface(0xf0bd47)),white:new Batch(surface(0xf6f3e4)),red:new Batch(surface(0xc44136)),
  }
  const {asphalt:road,paving,apron,cement,kerb,gutter,steel,yellow,white,red}=batches
  const hardware:T.BufferGeometry[]=[]
  const pole=(x:number,y:number,z:number,h:number,r:number)=>{
    hardware.push(new T.CylinderGeometry(r*.84,r,h,9).translate(x,y+h*.5,z))
    hardware.push(new T.CylinderGeometry(r*1.35,r*1.6,.32,9).translate(x,y+.12,z))
    obstacles.push({x,z,r:r*1.55})
  }
  const bulbs:T.BufferGeometry[]=[]
  function light(p:Section,side:number){
    const q=offset(p,side),{x,z}=q,y=ground(x,z)
    if(insideSolid(q,.65)) return
    pole(x,y,z,5.46,.085)
    const sign=Math.sign(side),yaw=Math.atan2(p.nx,p.nz)
    const part=(a:T.BufferGeometry[],w:number,h:number,l:number,d:number,dy:number)=>a.push(new T.BoxGeometry(w,h,l).translate(0,dy,-sign*d).rotateY(yaw).translate(x,y,z))
    part(hardware,.095,.1,1.37,.64,5.4)
    part(hardware,.36,.105,.89,1.46,5.38)
    part(bulbs,.3,.045,.81,1.46,5.31)
  }
  for(const lane of streets){
    const line=sections(lane), h=lane.level
    const main=lane.id==='shiyuan', big=lane.id==='muzha',entry=lane.walk===0,inner=lane.id==='inner'
    let lamp=main?28:16,drain=6
    for(let i=1;i<line.length;i++){
      const a=line[i-1],b=line[i],s=(a.s+b.s)/2
      const gate=main && a.x<92 && a.x>81
      const turn=main && a.x>138 && a.x<172
      const exit=main && near(a,300,6,6)
      const junction=(big && (near(a,365,219,6)||near(a,220,253,5))) || (inner && (near(a,217,54,5)||near(a,240,116,4)))
      const open=gate||exit||junction
      const finish=entry || (inner && a.z>170 && a.x<192)
      const surf=finish?cement:road
      // 兩半從中線延伸至路肩。迴車區額外展寬，不把原本直線道路蓋在上面。
      for(const side of [-1,1]){
        const n=big?10:6,base=surf.xyz.length/3
        for(const p of [a,b])for(let j=0;j<=n;j++){
          const d=side*p.half*j/n
          surf.vertex(offset(p,d),h,p.s,d)
        }
        for(let j=base;j<base+n;j++){
          const k=j+n+1
          if(side>0)surf.indices.push(j,j+1,k,j+1,k+1,k)
          else surf.indices.push(j,k,j+1,j+1,k,k+1)
        }
      }
      if(!open&&!finish){
        if(main||big) {
          if(big || (s%6<3.25 && !turn)) yellow.band(a,b,-.065,.065,h+.013)
          if(big)for(const side of [-1,1])if(s%7<3)white.band(a,b,3.2*side-.065,3.2*side+.065,h+.014)
        }
        for(const side of [-1,1]){
          const paint=(side<0 || turn) ? red : white
          paint.band(a,b,-side*.36,-side*.24,h+.012,side)
        }
      }
      if(entry){
        for(const side of [-1,1]) gutter.band(a,b,-.17*side,0,h+.014,side)
        continue
      }
      // 內側連續步道、外側混凝土排水帶，路口降成平緩的出入口。
      const width=lane.walk
      const top=h+.003+kerbHeight(lane.id,a),rise=kerbHeight(lane.id,b)-kerbHeight(lane.id,a)
      const foot=inner||lane.id==='court'||gate ? apron:paving
      foot.band(a,b,.18,width,top,1,top,3,rise)
      kerb.band(a,b,0,.18,top+.002,1,top+.002,1,rise)
      kerb.band(a,b,0,0,h-.072,1,top,1,rise)
      kerb.band(a,b,width,width,top,1,-.12,1,rise)
      gutter.band(a,b,-.21,0,h+.002,1)
      gutter.band(a,b,-.49,0,h+.002,-1)
      if(!open && s>=drain){
        drain=s+12
        const q=shift(a,.02)
        steel.band(q,shift(q,.64),-.207,0,h+.009,1)
        for(let j=0;j<9;j++)gutter.band(shift(q,j*.072),shift(q,j*.072+.022),-.2,-.01,h+.014,1)
      }
      if(!open && s>lamp && !finish && !turn && i<line.length-10){
        light(a,main||big ? a.half+width+.28 : -a.half-.65)
        lamp=s+(big?28:31)
      }
    }
    // 直接使用授權 zone_e #11 的網狀線三角面（局部座標為毫米），貼合現有路寬與縱坡。
    const local=(x:number,z:number)=>line.reduce((a,b)=>Math.hypot(b.x-x,b.z-z)<Math.hypot(a.x-x,a.z-z)?b:a)
    if(main)for(const p of [local(86.9,-61.4),local(300,5.3)]){
      for(const triangle of net){
        const start=yellow.xyz.length/3
        for(const [u,v] of triangle)yellow.vertex(offset(shift(p,u*.001),v*.00071),h+.024,0,0)
        yellow.indices.push(start,start+1,start+2)
      }
    }
    const crossings=main?[local(94,-63),local(302,12),local(362,204)]:inner?[local(222,60),local(243,125)]:[]
    for(const p of crossings)for(let d=-p.half+.5;d<p.half-.42;d+=.76)white.band(shift(p,-1.32),shift(p,1.32),d,d+.39,h+.025,0,h+.025,2)
  }
  for(const [key,b] of Object.entries(batches)) b.build(scene,key)

  // 在球場旁另做落地斜坡，不更動既有的大禮堂雙扶手。
  const {x,half,start,end,top,bottom}=landing
  const l=Math.hypot(end-start,top-bottom), angle=Math.atan2(top-bottom,end-start)
  const metal=new T.MeshStandardMaterial({color:0xa5afb4,roughness:.38,metalness:.7})
  const slab=new T.BoxGeometry(half*2,.92,l)
  const uv=slab.getAttribute('uv')
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*1.82,uv.getY(i)*4.1)
  slab.translate(0,-.46,0);slab.rotateX(angle);slab.translate(x,(top+bottom)/2,(start+end)/2)
  const surfaceMesh=new T.Mesh(slab,paving.material)
  surfaceMesh.receiveShadow=true;surfaceMesh.name='M-WAY/landing';scene.add(surfaceMesh)
  const bars:T.BufferGeometry[]=[]
  for(const side of [-1,1]){
    const sx=x+side*(half-.045)
    for(const h of [.48,1])bars.push(new T.CylinderGeometry(.034,.034,l,10).rotateX(Math.PI/2+angle).translate(sx,(top+bottom)/2+h,(start+end)/2))
    for(let j=0;j<=6;j++){
      const t=j/6
      bars.push(new T.CylinderGeometry(.04,.04,1.04,8).translate(sx,top+(bottom-top)*t+.48,start+t*(end-start)))
    }
  }
  const rail=new T.Mesh(mergeGeometries(bars),metal);rail.castShadow=true;rail.name='M-WAY/handrail';scene.add(rail)

  // 校方導引牌只立在行人動線外。看牌者位於 (fx, fz)，以免彎道標牌反向。
  function guide(x:number,z:number,fx:number,fz:number,title:string,sub:string,street=false){
    const y=ground(x,z),yaw=Math.atan2(fx-x,fz-z)
    pole(x,y,z,3.09,.08)
    const cv=document.createElement('canvas');cv.width=768;cv.height=244
    const ctx=cv.getContext('2d')!
    ctx.fillStyle=street?'#176247':'#153b52';ctx.fillRect(0,0,768,244)
    ctx.strokeStyle='#e8eee3';ctx.lineWidth=5;ctx.strokeRect(10,10,748,224)
    ctx.textAlign='center';ctx.fillStyle='#fffff5';ctx.font='bold 100px "Noto Sans TC", sans-serif';ctx.fillText(title,384,132,695)
    ctx.font='bold 40px sans-serif';ctx.fillText(sub,384,201,690)
    const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
    const plank=new T.Mesh(new T.PlaneGeometry(2.5,.795),new T.MeshBasicMaterial({map:tex,toneMapped:false}))
    plank.rotation.y=yaw;plank.position.set(x+.08*Math.sin(yaw),y+2.81,z+.08*Math.cos(yaw));scene.add(plank)
    hardware.push(new T.BoxGeometry(2.53,.82,.12).rotateY(yaw).translate(x,y+2.81,z))
  }
  guide(87.3,-65.05,84,-54,'管院　→','試院路   /   SHIYUAN RD.',true)
  guide(293.7,11.3,290,-1,'管院　→','M    /    管理學院')
  guide(220.8,33.1,243,23,'管院　↑','M    /    COLLEGE OF MANAGEMENT')
  guide(245.2,113,239,95,'管院　↑','M    /    管理學院')
  guide(255.9,169,252,150,'管院　→','M    /    管理學院')
  guide(176.3,177.5,193,168,'管院　←','M    /    噴水池廣場')
  guide(351,136.5,329,123,'木柵路　↑','MUZHA RD.',true)
  guide(356.5,208.8,359,194,'管院　→','木柵路一段　/　MUZHA RD.',true)
  guide(217.9,242.9,239,242,'管院　→','M    /    管理學院')
  guide(205.9,216.4,205,231,'管院　↖','M    /    噴水池廣場')
  for(const [list,mat] of [[hardware,new T.MeshStandardMaterial({color:0x566369,metalness:.47,roughness:.54})],[bulbs,new T.MeshStandardMaterial({color:0xfff3da,emissive:0x796c51})]] as const){
    const mesh=new T.Mesh(mergeGeometries(list),mat)
    mesh.name='M-WAY/hardware';mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh)
  }
}
