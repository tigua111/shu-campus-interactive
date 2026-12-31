import { lowerShop, SHOP_Y, shopPoint } from './shopWalk'
import type { StoreSlot } from './storeGoods'

export interface Spot { u:number; v:number; y:number }
const spot = (u:number,v:number,y=SHOP_Y):Spot=>({u,v,y})
export const TILL = spot(20.76,-.34)
const exitRoute = [TILL,spot(20.76,-3.98),spot(18.93,-3.98),spot(18.93,-1.9),spot(17.3,.1),spot(12,.36),spot(10.65,1.03),spot(10.07,1.15)]
export const dist = (a:Spot,b:Spot)=>Math.hypot(a.u-b.u,a.v-b.v)
export const onShopFloor = (p:Spot)=>Math.abs(p.y-SHOP_Y)<.85
export const inside = (p:Spot)=>onShopFloor(p)&&p.u>=10.1&&p.u<22.04&&p.v>=-12.1&&p.v<2.39
export const atTill = (p:Spot)=>inside(p)&&p.u>=17.45&&p.u<19.34&&p.v>-2.55&&p.v<1.52
export function crossedExit(before:Spot,after:Spot) {
  if(!inside(before)||!onShopFloor(after)||after.u>=10.1)return false
  const v=before.v+(after.v-before.v)*(before.u-10.1)/(before.u-after.u)
  return v>.53&&v<2.15
}

/** Filter behind-rack slots first. Only check the best candidates against the actual shop walls. */
export function selectStock(slots:readonly StoreSlot[],missing:ReadonlySet<number>,p:Spot,eye:number,angle:number,pitch:number) {
  const x=-Math.sin(angle),z=-Math.cos(angle), horizontal=Math.cos(pitch),vertical=Math.sin(pitch)
  let best=-1, score=-Infinity
  for(let i=0;i<slots.length;i++) {
    const s=slots[i],du=s.u-p.u,dv=s.v-p.v
    if(Math.abs(du)>1.85||Math.abs(dv)>1.85||missing.has(i))continue
    const depth=s.rack===6?du:-dv*s.side
    if(depth<.19)continue
    const range=Math.hypot(du,dv),dy=s.y-eye,forward=x*du+z*dv
    if(range>1.85||forward<.6*range)continue
    const dot=(horizontal*forward+vertical*dy)/Math.hypot(range,dy)
    if(dot<.78)continue
    const rank=dot-.014*range
    if(rank<=score)continue
    let blocked=false
    // Last 45 cm are the rack's own player-radius bounds, not an intervening fixture.
    for(let d=.1;d<range-.45;d+=.10){
      const q=shopPoint(p.u+du*d/range,p.v+dv*d/range)
      if(lowerShop(q.x,q.z)===null){blocked=true;break}
    }
    if(!blocked){score=rank;best=i}
  }
  return best
}

export type ChasePhase = 'till'|'chase'|'punch'|'down'|'return'
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
/** The clerk leaves via the staff opening, then follows the actual walkable trail. Reversing
 * this chain on the way back avoids pathfinding through glass or across the floor overhead. */
export class ClerkRoute {
  phase:ChasePhase='till'
  pos:Spot
  constructor(private readonly home = TILL) { this.pos = { ...home } }
  yaw=-Math.PI/2
  timer=0
  distance=0
  speed=0
  private trail:Spot[]=[]
  private next=0
  trigger(p:Spot) {
    if(this.phase!=='till')return
    this.phase='chase';this.timer=0;this.next=1;this.trail=[this.home,...exitRoute.slice(1),{...p}]
  }
  reset() {
    this.pos={...this.home};this.phase='till';this.speed=0;this.timer=0;this.trail=[];this.yaw=-Math.PI/2
  }
  private turn(angle:number,dt:number) { this.yaw+=wrap(angle-this.yaw)*Math.min(1,dt*16) }
  private step(dt:number,reverse:boolean) {
    let travel=this.speed*dt
    let heading=this.yaw
    const tolerance=reverse?0:.91
    while(travel>0 && this.next>=0 && this.next<this.trail.length) {
      const goal=this.trail[this.next],d=dist(this.pos,goal)
      if(!reverse && this.next===this.trail.length-1 && d<=tolerance)break
      const step=Math.min(travel,Math.max(0,d-(this.next===this.trail.length-1?tolerance:0)))
      if(d>.0001) {
        heading=Math.atan2(goal.u-this.pos.u,goal.v-this.pos.v)
        this.pos.u+=(goal.u-this.pos.u)*step/d;this.pos.v+=(goal.v-this.pos.v)*step/d
        this.pos.y+=(goal.y-this.pos.y)*step/d
        this.distance+=step;travel-=step
      }
      if(step<d-.0001)break
      this.next+=reverse?-1:1
    }
    this.turn(heading,dt)
  }
  update(dt:number,p:Spot) {
    this.timer+=dt
    const direction=Math.atan2(p.u-this.pos.u,p.v-this.pos.v)
    switch(this.phase) {
      case 'till':
        this.turn(-Math.PI/2+Math.max(-.62,Math.min(.62,wrap(direction+Math.PI/2))),dt)
        break
      case 'chase': {
        const last=this.trail[this.trail.length-1]
        if(dist(last,p)>.14)this.trail.push({...p})
        this.speed=Math.min(12.8,7.8+this.timer*1.65)
        this.step(dt,false)
        if(this.next>=exitRoute.length-1&&dist(this.pos,p)<1.13&&Math.abs(this.pos.y-p.y)<.69) {
          let clear=true
          for(let i=1;i<9;i++) {
            const q=shopPoint(this.pos.u+(p.u-this.pos.u)*i/9,this.pos.v+(p.v-this.pos.v)*i/9)
            if(lowerShop(q.x,q.z)===null)clear=false
          }
          if(clear){this.phase='punch';this.speed=0;this.timer=0;this.trail.length=this.next}
        }
        break
      }
      case 'punch':
        this.turn(direction,dt)
        if(this.timer>=.43){this.phase='down';this.timer=0}
        break
      case 'down':
        if(this.timer>=2.35){this.phase='return';this.timer=0;this.next=this.trail.length-1}
        break
      case 'return':
        this.speed=5.4;this.step(dt,true)
        if(this.next<0)this.reset()
        break
    }
  }
}
