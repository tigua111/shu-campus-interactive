import type { Vec2, PathLine } from './data'

// 教師 zone_e：校門黃網、操場西北迴車彎、傳院東彎；p_city 12/10：
// 校內側街南下再向西折，接 p_mgmt 東北口。按遊戲街廓逐段對位，非整區平移。
const points = (...v: [number, number][]): Vec2[] => v.map(([x,z]) => ({x,z}))
const length = (a: Vec2,b: Vec2) => Math.hypot(a.x-b.x,a.z-b.z)
const mix = (a: Vec2,b: Vec2,t: number) => ({x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z)})
function curve(nodes: Vec2[], round: number) {
  const line = [nodes[0]]
  for (let i=1;i<nodes.length-1;i++) {
    const a=nodes[i-1], b=nodes[i], c=nodes[i+1]
    const r=Math.min(round,length(a,b)*.47,length(b,c)*.47)
    const p=mix(b,a,r/length(a,b)), q=mix(b,c,r/length(b,c))
    for(let j=0;j<=6;j++) {
      const t=j/6
      line.push(mix(mix(p,b,t),mix(b,q,t),t))
    }
  }
  line.push(nodes[nodes.length-1])
  return line
}
export type Street = {id:string; pts:Vec2[]; width:number; walk:number; level:number}
export function layout(paths: PathLine[]) {
  const path=(id:string)=>paths.find(p=>p.id===id)!.pts
  const main=path('shiyuan-main').slice().reverse()
  const muzha=path('muzha-e').filter(p=>p.x>=202 && p.x<398).reverse()
  const local=path('shiyuan-s2')
  const service=path('c-service')
  const streets: Street[]=[]
  const add=(id:string, nodes:Vec2[],width:number,walk:number,level:number,r:number)=>{
    const pts=curve(nodes,r)
    streets.push({id,pts,width,walk,level})
    return pts
  }
  // 在北側低樓 N10 前內縮，路緣不經過屋角。木柵路口收在北側停止線。
  add('shiyuan',[...path('shiyuan-w1'),...points([121,-65.8],[132,-63.9]),...main.filter(p=>p.z<213),...points([364.45,213.4])],3.32,2.12,.085,7)
  add('muzha',muzha,7,2.35,.095,8)
  add('inner',[...points([296.35,5.12]),...service.slice(0,-1).reverse(),...points([228,30],[220,43]),...local.slice(2),
    ...points([244,133],[251.6,154],[252,168],[247,175.4],[231,176.5],[223,174],[215,167],[206,165],[189,170],[180,175],[181,181],[190.7,195.1],[192.2,198.4],[189.4,200.6],[186,200])],2.05,1.46,.098,6)
  add('entry',points([215.6,245.4],[212,240],[204.6,228],[203.6,220],[201.6,216.4]),2.02,0,.112,3)
  add('service',points([192,197],[198,205],[203.6,214],[203.8,220]),1.63,0,.083,3)
  add('court',points([147,27.5],[147,31],[149,38.2],[156,38.19],[177.03,45.19],[183.78,60.51],[211.24,53.43],[218.2,55.85]),1.94,1.34,.091,4)
  return streets
}

// Centre line plus signed cross-section. Interpolate the normals across each
// corner; using a new perpendicular per segment leaves tiny triangular holes.
export type Section = Vec2 & {s:number; nx:number; nz:number; half:number}
export function sections(road:Street):Section[] {
  const line:Vec2[]=[]
  for(let i=1;i<road.pts.length;i++) {
    const a=road.pts[i-1],b=road.pts[i],n=Math.ceil(length(a,b)/.85)
    for(let j=0;j<n;j++) line.push(mix(a,b,j/n))
  }
  line.push(road.pts.at(-1)!)
  let s=0
  return line.map((p,i)=>{
    const a=line[Math.max(i-1,0)], b=line[Math.min(line.length-1,i+1)], l=length(a,b)
    if(i) s+=length(a,p)
    const bulb=road.id==='shiyuan' ? Math.max(0,1-((p.x-155)/14)**2)**2*3.95 : 0
    return {...p,s,nx:(a.z-b.z)/l,nz:(b.x-a.x)/l,half:road.width+bulb}
  })
}
export function kerbHeight(id:string,p:Vec2) {
  const fade=(x:number,z:number,r:number)=>Math.max(0,Math.min(1,(Math.hypot(p.x-x,p.z-z)-r)/1.6))
  if(id==='shiyuan') return .062*Math.min(fade(86,-61.5,4),fade(300,6,5),fade(364,213,4))
  if(id==='muzha') return .062*Math.min(fade(365,219,5),fade(220,253,4))
  if(id==='inner') return .062*Math.min(fade(217,54,4),fade(240,116,4),fade(190,200,5))
  return .062
}
export const offset=(p:Section,d:number)=>({x:p.x+p.nx*d,z:p.z+p.nz*d})
export const replaced = new Set(['shiyuan-w1','shiyuan-w2','shiyuan-main','shiyuan-s2','m-lane','c-service','backgate-walk'])
export function streetsForMap(streets:Street[]): PathLine[] {
  const paths:PathLine[]=[{id:'mg-landing',kind:'footway',w:3.55,pts:points([147,15.3],[147,28])}]
  for(const road of streets) {
    const center=sections(road).filter((_,i)=>i%3===0)
    paths.push({id:'mg-'+road.id,kind:road.id==='entry'?'concrete':'road',w:2*road.width,pts:road.pts})
    if(road.walk) paths.push({id:'mg-side-'+road.id,kind:'footway',w:road.walk+.55,pts:center.map(p=>offset(p,p.half+road.walk/2))})
  }
  return paths
}

// 地面、街樹淨空與鋪面使用相同剖面。8 m 索引避免每一步掃過整段試院路。
export function streetIndex(streets:Street[]) {
  type Segment={a:Section;b:Section;road:Street}
  const cells=new Map<number,Segment[]>()
  for(const road of streets){
    const line=sections(road)
    for(let i=1;i<line.length;i++){
      const a=line[i-1], b=line[i], r=Math.max(a.half,b.half)+road.walk+3.5
      for(let x=Math.floor((a.x-r)/8);x<=Math.floor((a.x+r)/8);x++)
        for(let z=Math.floor((a.z-r)/8);z<=Math.floor((a.z+r)/8);z++) {
          const key=x*512+z
          if(!cells.has(key)) cells.set(key,[])
          cells.get(key)!.push({a,b,road})
        }
    }
  }
  return (x:number,z:number,pad=0)=>{
    const candidates=cells.get(Math.floor(x/8)*512+Math.floor(z/8))
    if(!candidates) return 0
    let lift=0
    if (x>188 && x<204 && z>199 && z<218) {
      const u=x-201.6,v=z-216.4,L=Math.hypot(11.4,15.8)
      const s=-(11.4*u+15.8*v)/L
      if(s>=0 && s<=L && Math.abs(15.8*u-11.4*v)<L*1.3)lift=.12
    }
    for(const {a,b,road} of candidates) {
      const ux=x-a.x,uz=z-a.z
      // Use the rendered end planes rather than perpendicular projections onto
      // straight segments. The latter leave wedge-shaped holes outside a bend.
      const from=ux*a.nz-uz*a.nx, to=(b.x-x)*b.nz-(b.z-z)*b.nx
      if(from<0 || to<0 || from+to<1e-7) continue
      const t=from/(from+to)
      const d=(ux*a.nx+uz*a.nz)*(1-t)+(ux*b.nx+uz*b.nz)*t
      const w=a.half+t*(b.half-a.half)
      if(d< -w-.6-pad || d>w+road.walk+pad) continue
      lift=Math.max(lift,road.level+(road.walk && d>w ? kerbHeight(road.id,{x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t}) : 0))
    }
    return lift
  }
}

// 導引線只取人行側，支線從傳院東側的磚道匯入。南口沿扶手之間上坡，不切穿側牆。
export function routes(streets:Street[]) {
  const line=(id:string)=>sections(streets.find(r=>r.id===id)!)
  const outside=line('shiyuan').filter(p=>p.x>88 && p.z<209).map(p=>offset(p,p.half+1.04))
  const south=line('muzha').filter(p=>p.x<360 && p.x>219).map(p=>offset(p,p.half+1.12))
  const via=outside.findIndex(p=>p.z>4)
  const gate=points([83,-44],[82.5,-51.4],[84.2,-55.4],[85.9,-57.2])
  const arrival=points([186,200],[177,200])
  const inner=line('inner').map(p=>offset(p,(p.half+.58)*Math.max(0,Math.min(1,(p.z-24)/12,(158-p.z)/14))))
  const ramp=points([216.2,245.4],[212,240],[204.6,228],[203.6,220],[201.6,216.4],[190.2,200.6])
  return {outer:[...gate,...outside,...points([359,210.8]),...south,...ramp,...arrival],
    shortcut:[...gate,...outside.slice(0,via),...inner,arrival[1]],side:[...points([286,11.3]),...inner.slice(inner.findIndex(p=>p.x<285)),arrival[1]]}
}

// 東側方磚平台實測 y=18.845，沿 z=19.745 的板邊接下層道路。
export const landing = { x:147, half:1.73, start:19.72, end:27.62, top:18.86, bottom:18.26 }
export function landingHeight(x:number,z:number) {
  const {half,start,end,top,bottom}=landing
  if (Math.abs(x-landing.x)>half || z<start || z>end) return undefined
  return top + (bottom-top)*(z-start)/(end-start)
}
