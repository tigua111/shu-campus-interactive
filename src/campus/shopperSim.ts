import { SHOP_Y, lowerShop, shopPoint, atTeaBar, SIN, COS } from './shopWalk'
import { floorAt } from './westWalk'
import { ClerkRoute, crossedExit, dist, atTill, type Spot } from './storeRoute'
import { isDrink, type StoreCart } from './storeCart'
import type { StoreSlot } from './storeGoods'
import type { ShopperFrame } from './shopperActor'

type Point = readonly [number, number]
type Phase = 'arrive' | 'browse' | 'look' | 'pick' | 'queue' | 'pay' | 'leave' | 'bolt' | 'fall' | 'rise' | 'snack' | 'stroll' | 'phone' | 'order'
type Aisle = 'west' | 'east' | 'tea' | 'rear'
const spot = (u: number, v: number): Spot => ({ u, v, y: SHOP_Y })
const heading = (a: Spot, b: Spot) => Math.atan2(b.u-a.u, b.v-a.v)
const turn = (yaw: number, target: number, dt: number) => {
  const diff = target-yaw
  return yaw + Math.atan2(Math.sin(diff),Math.cos(diff)) * Math.min(1,dt*12)
}
// Inbound shoppers take the inside arcade. Outbound traffic uses the dogleg
// by the glass, so there is no head-on traffic at its single-width bend.
const entry: Point[] = [[-.61,4.1],[-.61,1.67],[9.12,1.67],[10.56,1.52],[10.71,1.03],[11.66,.93]]
const exit: Point[] = [[11.32,.05],[10.54,.88],[9.15,.88],[1.18,.88],[1.18,3.18],[.04,3.18],[-1.19,3.84],[-1.38,5.28]]
const inbound: Point[] = [[12.32,-.8],[12.32,-4.64],[11.84,-5.19]]
const rearIn: Point[] = [...inbound,[11.84,-10.56]]
const rearOut: Point[] = [[11.55,-10.56],[11.55,-1.53]]
const westIn: Point[] = [...inbound,[11.84,-6.95]]
const eastIn: Point[] = [[16.66,.8],[16.82,-1.62],[16.82,-4.25]]
const westOut: Point[] = [[11.55,-6.95],[11.55,-1.53]]
const eastOut: Point[] = [[17.43,-4.25],[17.43,-2.15]]
// Pass behind the line rather than cutting through the paying customers.
const passLine: Point[] = [...eastOut,[15.18,-2.15],[15.18,.12]]
const teaIn: Point[] = [[-3.92,3.98],[-3.91,1.08]]
const teaInSide: Point[] = [[-2.95,3.98],[-2.95,1.08]]
// A window shopper follows actual shelf faces but never reserves an item.
// Each stop has a clear approach, a viewing direction and its own pause.
type LookStop = { path: Point[]; yaw: number }
type Tour = { pause: number; enter: Point[]; stops: LookStop[]; out: Point[] }
const tours: Tour[] = [
  { pause:3.1, enter:eastIn, stops:[
    {path:[[15.87,-4.53]], yaw:Math.PI},
    {path:[[14.43,-4.61]], yaw:Math.PI},
    {path:[[15.54,-4.54]], yaw:Math.PI},
  ], out:passLine },
  { pause:6.2, enter:[...eastIn,[16.82,-6.61]], stops:[
    {path:[[17.75,-6.61]], yaw:0},
    {path:[[19.37,-6.61]], yaw:Math.PI},
    {path:[[20.58,-6.61],[20.59,-7.51]], yaw:Math.PI/2},
    {path:[[20.58,-6.61],[20.59,-5.55]], yaw:Math.PI/2},
  ], out:[[20.55,-4.46],...passLine] },
  { pause:7.7, enter:[...rearIn,[20.58,-10.57]], stops:[
    {path:[[20.59,-9.41]], yaw:Math.PI/2},
    {path:[[20.59,-8.51],[19.45,-8.51]], yaw:0},
    {path:[[17.83,-8.51]], yaw:Math.PI},
    {path:[[19.24,-8.51]], yaw:Math.PI},
    {path:[[17.55,-8.51]], yaw:0},
  ], out:[[16.8,-8.51],[16.8,-4.54],...passLine] },
  { pause:4.6, enter:[...inbound,[11.63,-8.99]], stops:[
    {path:[[12.96,-9.04]], yaw:0},
    {path:[[11.48,-9.04],[11.48,-10.67]], yaw:Math.PI},
    {path:[[12.89,-10.65]], yaw:Math.PI},
    {path:[[11.76,-10.73]], yaw:Math.PI},
  ], out:[...rearOut,[11.55,.12]] },
]
const front = spot(18.76,-1.6)
export const SECOND_TILL = spot(20.76,-1.62)
const BODY_GAP = .51
const wayOut = (a:Customer) => a.aisle==='rear' ? rearOut : a.aisle==='east' ? eastOut : westOut
const restStops: Point[] = [[2.1,6.14],[-5.3,6.9],[.15,6.95],[-7,6],[-2.9,6.8],[-3.75,5.45],[3.75,6.68],
  [-5.1,5.42],[1.27,7.38],[-2.2,7.66],[4.99,6.38]]

export class Customer implements ShopperFrame {
  phase: Phase = 'arrive'
  pos: Spot
  yaw = 0
  speed = 0
  distance = 0
  time = 0
  action: ShopperFrame['action'] = 'idle'
  progress = 0
  age = 0
  duration = 0
  indexAfterCatch = 0
  shelfHeight?:number
  slot = -1
  path: Point[] = []
  index = 0
  focus = 0
  visits = 0
  stop = 0
  leftEmpty = false
  detour?: Spot
  blocked = 0
  best = Infinity
  reaction = 0
  arrivalDelay = 0
  yielded = false
  constructor(readonly id: number, readonly cart: StoreCart, readonly aisle: Aisle, u: number, v: number, readonly tour?:Tour) {
    this.pos = spot(u,v)
  }
  get sku() { return this.cart.held }
  start(phase: Phase, path: Point[] = [], seconds = 0) {
    this.phase = phase
    this.age = this.progress = this.index = 0
    this.duration = seconds
    this.blocked = 0; this.best = Infinity; this.detour=undefined
    this.path = path
    this.focus = this.yaw
  }
}

/** NPC purchases use the same shelf IDs, price list and payment rules as the
 * player. The second register owns its own pursuit; it has no Explorer, clock,
 * leaderboard or player controls to modify. Time advances only when nearby. */
export class ShopperSim {
  readonly people: Customer[]
  readonly route = new ClerkRoute(SECOND_TILL)
  readonly line: Customer[] = []
  readonly totals = { purchases: 0, drinks: 0, snacks: 0, browsed: 0, escapes: 0, caught: 0 }
  private readonly refills: {id: number; at: number}[] = []
  runner?: Customer
  time = 0
  private untilRun: number
  private readonly stock: number[][] = [[],[],[]]
  constructor(private readonly slots: readonly StoreSlot[], private readonly store: StoreCart,
  private readonly random: () => number = Math.random) {
    this.untilRun = 1 + Math.floor(this.random()*2)
    slots.forEach((s,id) => {
      // Only the reachable faces of these islands, at an adult's arm height.
      if (s.y < .62 || s.y > 1.56 || s.sku === 5) return
      if ((s.rack === 0 && s.side === 1 || s.rack === 1 && s.side === -1) && s.u > 12.55 && s.u < 15.8) this.stock[0].push(id)
      if (s.rack === 4 && s.side === 1 && s.u > 17.55 && s.u < 19.7) this.stock[1].push(id)
      if (s.rack === 2 && s.side === -1) this.stock[2].push(id)
    })
    const buyer = (id:number, aisle:Aisle, u:number,v:number,tour?:Tour) => new Customer(id,store.newCustomer(),aisle,u,v,tour)
    // Join a shop already open, rather than spawning a group at the same door.
    // Keep the original four identities and their starting routes. The added
    // shoppers use separate shelf faces and the second tea-window position;
    // small release delays prevent a new wave from forming at one doorway.
    this.people = [
      buyer(0,'east',17.33,-4.28), buyer(1,'west',11.6,-6.95),
      buyer(2,'west',6.8,1.63), buyer(3,'tea',-3.97,3.96),
      buyer(4,'tea',-2.95,4.54), buyer(5,'east',20.45,-4.28),
      buyer(6,'rear',13.2,-10.56),
      buyer(7,'west',15.26,-4.55,tours[0]), buyer(8,'east',18.96,-6.61,tours[1]),
      buyer(9,'rear',20.59,-8.98,tours[2]), buyer(10,'rear',12.33,-9.04,tours[3]),
    ]
    this.people.forEach((a,i) => this.arrive(a,
      i===2 ? entry.slice(2) : i===3 ? teaIn : i===4 ? teaInSide : [], i<4 || a.tour ? 0 : .55 + (i-4)*.32))
  }
  private choose(a: Customer) {
    const stock = this.stock[a.aisle==='rear'?2:a.aisle==='east'?1:0]
    const start = Math.floor(this.random()*stock.length)
    for (let i=0;i<stock.length;i++) {
      const id = stock[(start+i)%stock.length]
      if (this.store.absent.has(id)) continue
      if (this.people.some(b=>b!==a && b.aisle===a.aisle && b.slot>=0 &&
          Math.abs(this.slots[b.slot].u-this.slots[id].u)<.97)) continue
      if (a.aisle==='east' && (a.id===5 ? this.slots[id].u<18.94 : this.slots[id].u>18.2)) continue
      return id
    }
    return -1
  }
  private arrive(a: Customer, approach: Point[], delay=0) {
    if (a.aisle==='tea') { a.start('arrive',approach);a.arrivalDelay=delay;return }
    if (a.tour) {
      a.stop=0; a.leftEmpty=false
      const enter=approach.length ? [...approach,...a.tour.enter] : []
      a.start('arrive',[...enter,...a.tour.stops[0].path])
      return
    }
    a.slot = this.choose(a)
    const aisle = a.aisle==='rear' ? rearIn : a.aisle==='east' ? eastIn : westIn
    const path = approach.length ? [...approach,...aisle] : []
    const s = this.slots[a.slot]
    a.shelfHeight = s?.y
    if (s) path.push([s.u, a.aisle==='rear' ? -10.56 : a.aisle==='east' ? -4.38 : -6.95])
    a.start('arrive',path);a.arrivalDelay=delay
  }
  private nextDisplay(a:Customer,tour:Tour) {
    // On later visits a comparison stop can be skipped, never a corner.
    if(a.visits && a.stop===1 && tour.stops.length>3 && this.random()<.45 &&
      this.clearSegment(a,...tour.stops[3].path[0],a.pos,true)) a.stop++
    const next=tour.stops[++a.stop]
    if(next) a.start('arrive',next.path)
    else a.start('leave',[...tour.out,...exit,restStops[a.id]])
  }
  private checkout(a:Customer) {
    // Only one unpaid basket may own the clerk at a time, even before the
    // runner reaches the door. Never allocate a pursuit on a mere pickup.
    const way = wayOut(a)
    if (this.untilRun<=0 && !this.runner && this.route.phase==='till' && this.line[0]?.phase!=='pay') {
      this.runner = a
      this.untilRun = 2+Math.floor(this.random()*3)
      const escape:Point[]=a.aisle==='east' ? passLine : [...way,[way[1][0],.12]]
      a.start('bolt',[...escape,...exit,restStops[a.id]])
    } else {
      this.untilRun--
      a.start('queue',[...way,[16.86,-1.6]])
    }
  }
  private leave(a:Customer) {
    a.start('leave',[[18.65,.09],[16.88,.12],...exit,restStops[a.id]])
  }
  private stroll(a:Customer) {
    const left = a.id%2===1
    a.start('stroll',left ? [[-6,7.25],[-8.2-a.id*.83,7.6]] : [[3.4,7.5],[6.6+a.id*.93,7.8]])
  }
  private standable(u:number,v:number,y:number) {
    const q=shopPoint(u,v)
    if (lowerShop(q.x,q.z)===null) return false
    return floorAt(q.x,q.z,y) !== undefined
  }
  private clearSegment(a:Customer,u:number,v:number,viewer:Spot,terrainOnly=false,from=a.pos) {
    const du=u-from.u,dv=v-from.v,n=Math.max(1,Math.ceil(Math.hypot(du,dv)/.09))
    const clearance=Math.min(.5,dist(a.pos,viewer))
    for(let i=1;i<=n;i++) {
      const x=from.u+du*i/n,z=from.v+dv*i/n
      if(!this.standable(x,z,a.pos.y))return false
      if(terrainOnly)continue
      if(Math.hypot(x-viewer.u,z-viewer.v)<clearance-1e-6)return false
      for(const b of this.people) if(b!==a && Math.hypot(x-b.pos.u,z-b.pos.v)<BODY_GAP)return false
    }
    return true
  }
  // If a stationary player blocks the only approach to an item, browse the
  // near end instead. Reserve a real reachable SKU or leave empty-handed.
  private reshop(a:Customer,viewer:Spot,v:number) {
    const stock=this.stock[a.aisle==='rear'?2:a.aisle==='east'?1:0]
    let best=Infinity, slot=-1
    for(const id of stock) {
      const u=this.slots[id].u, d=Math.hypot(u-a.pos.u,v-a.pos.v)
      if(d>=best || this.store.absent.has(id) || this.people.some(b=>b.slot===id))continue
      if(!this.clearSegment(a,u,v,viewer))continue
      best=d;slot=id
    }
    a.slot=slot
    if(slot<0) {
      const way=wayOut(a)
      a.start('leave',[...way,[way[1][0],.12],...exit,restStops[a.id]])
    } else {
      a.shelfHeight=this.slots[slot].y
      a.start('arrive',[[this.slots[slot].u,v]])
    }
  }
  // Probe a short two-leg bypass only after a sustained stall. A turn may
  // require a step backwards before passing a person against a shelf end.
  private bypass(a:Customer,goal:Spot,viewer:Spot) {
    const angle=heading(a.pos,goal), reach=Math.min(1.65,dist(a.pos,goal))
    const u=a.pos.u+reach*Math.sin(angle),v=a.pos.v+reach*Math.cos(angle)
    for(const radius of [.46,.81,1.22]) for(const offset of [.7,-.7,1.18,-1.18,1.65,-1.65,2.1,-2.1]) {
      const p=spot(a.pos.u+radius*Math.sin(angle+offset),a.pos.v+radius*Math.cos(angle+offset))
      if(this.clearSegment(a,p.u,p.v,viewer) && this.clearSegment(a,u,v,viewer,false,p))return p
    }
  }
  private walk(a: Customer, goal: Spot, dt:number, viewer:Spot) {
    if(a.detour && dist(a.pos,a.detour)<.04) {a.detour=undefined;a.best=Infinity;a.blocked=0}
    const d = dist(a.pos,goal)
    const next = a.path[a.index+1]
    // A corner isn't a destination. Do not fight for the same centimetre if
    // the next leg is already in sight; still test the entire cut for walls.
    if (d<.001 || (next && (d<.78 || a.blocked>.45 && d<1.45) && this.clearSegment(a,...next,viewer,true))) return true
    if (d<a.best-.055) { a.best=d; a.blocked=0 } else a.blocked+=dt
    const running = a.phase==='bolt'
    const speed = running ? 4.15 : a.tour ? 1.24 + .09*(a.id%4) : 1.46 + .09*a.id
    if (a.blocked>.32 && d<.61 && !next) {
      if(a.phase==='queue' && (this.line[0]!==a || atTill(a.pos)))return true
      if(a.phase==='leave'||a.phase==='stroll')return true
      if(a.phase==='arrive' && (a.aisle==='tea' ? atTeaBar(a.pos.u,a.pos.v,a.pos.y,Math.atan2(SIN,COS)) : d<.54))return true
    }
    if(a.blocked>1.05 && a.phase==='arrive' && !next && a.tour) {
      // A display is optional. Never push through someone to see a price tag.
      this.nextDisplay(a,a.tour)
      return false
    }
    if(a.blocked>1.05 && a.phase==='arrive' && !next && a.slot>=0) {
      this.reshop(a,viewer,goal.v)
      return false
    }
    if(a.blocked>.64 && (next || a.phase!=='arrive')) {
      a.detour=this.bypass(a,goal,viewer)
      // Give the departing shopper room to clear a one-person gap first.
      if(!a.detour && a.phase==='arrive' && next && this.people.some(b=>b!==a && dist(a.pos,b.pos)<.87)) {
        const back=heading(goal,a.pos)
        for(const side of [0,.72,-.72,1.25,-1.25]) {
          const p=spot(a.pos.u+Math.sin(back+side),a.pos.v+Math.cos(back+side))
          if(this.clearSegment(a,p.u,p.v,viewer)) { a.detour=p; break }
        }
      }
      a.blocked=0
    }
    const target=a.detour ?? goal
    const angle=heading(a.pos,target), step=Math.min(dist(a.pos,target),speed*dt)
    // Try the forward arc first. Bias each pass consistently so that two
    // oncoming shoppers move to their own right, not both to the same wall.
    for(const offset of [0,.48,-.48,.95,-.95,1.48,-1.48]) {
      const u=a.pos.u+Math.sin(angle+offset)*step,v=a.pos.v+Math.cos(angle+offset)*step
      if(!this.clearSegment(a,u,v,viewer))continue
      const prev = { ...a.pos }
      a.pos.u=u; a.pos.v=v
      const q=shopPoint(u,v)
      a.pos.y=floorAt(q.x,q.z,a.pos.y) ?? a.pos.y
      a.yaw=turn(a.yaw,angle+offset,dt)
      a.speed=speed; a.distance+=step
      a.action=running?'run':'walk'
      if (a.tour && a.phase==='leave' && !a.leftEmpty && crossedExit(prev,a.pos)) {
        a.leftEmpty=true; this.totals.browsed++
      }
      if (running && this.runner===a && this.route.phase==='till' && crossedExit(prev,a.pos)) {
        this.route.trigger(a.pos); this.totals.escapes++
      }
      return dist(a.pos,goal)<.001
    }
    return false
  }
  /** Let the game layer resolve a player/NPC contact without teleporting the
   * shopper. The route target and path index stay intact, so the next normal
   * update can return to the original destination. */
  yieldToPlayer(a:Customer,viewer:Spot,goal:Spot) {
    const amount=.10
    if(!this.people.includes(a)||a.reaction>0||a.phase==='fall'||a.phase==='rise')return
    // goal is the player's next position, not the NPC's destination. Using
    // goal-a.pos here makes a close contact look like a backwards NPC goal;
    // the player advance vector gives the single-lane pass a useful forward
    // escape direction instead.
    let fu=goal.u-viewer.u,fv=goal.v-viewer.v
    let d=Math.hypot(fu,fv)
    if(d<.001){fu=a.pos.u-viewer.u;fv=a.pos.v-viewer.v;d=Math.hypot(fu,fv)}
    if(d<.001)return
    fu/=d;fv/=d
    const su=-fv,sv=fu
    const awayU=a.pos.u-viewer.u,awayV=a.pos.v-viewer.v
    const sideSign=awayU*su+awayV*sv>=0?1:-1
    const dirs=[
      [su*sideSign,sv*sideSign],[-su*sideSign,-sv*sideSign],
      [fu*.78+su*sideSign*.63,fv*.78+sv*sideSign*.63],
      [fu*.78-su*sideSign*.63,fv*.78-sv*sideSign*.63],[fu,fv],
    ]
    const before=dist(a.pos,viewer)
    for(const [du,dv] of dirs){
      const length=Math.hypot(du,dv)||1
      const u=a.pos.u+du/length*amount,v=a.pos.v+dv/length*amount
      if(!this.standable(u,v,a.pos.y))continue
      if(dist({u,v,y:a.pos.y},viewer)<before-.001)continue
      let clear=true
      for(const b of this.people)if(b!==a&&dist({u,v,y:a.pos.y},b.pos)<BODY_GAP){clear=false;break}
      if(!clear)continue
      a.pos.u=u;a.pos.v=v
      const q=shopPoint(u,v);a.pos.y=floorAt(q.x,q.z,a.pos.y) ?? a.pos.y
      a.detour=undefined;a.blocked=0;a.best=Infinity;a.speed=0;a.action='walk';a.yielded=true
      return
    }
  }
  private updateOne(a:Customer,dt:number,viewer:Spot) {
    a.speed=0; a.time=this.time; a.action='idle'
    if(a.reaction>0){a.reaction=Math.max(0,a.reaction-dt);return}
    if(a.yielded){a.yielded=false;return}
    if(a.arrivalDelay>0){a.arrivalDelay=Math.max(0,a.arrivalDelay-dt);return}
    if (a.index<a.path.length) {
      const [u,v]=a.path[a.index]
      if (this.walk(a,spot(u,v),dt,viewer)) {a.index++;a.best=Infinity;a.blocked=0;a.detour=undefined}
      return
    }
    a.age+=dt
    a.progress=a.duration ? Math.min(1,a.age/a.duration) : 0
    a.yaw=turn(a.yaw,a.focus,dt)
    switch (a.phase) {
      case 'arrive': {
        if (a.aisle==='tea') { a.start('order',[],2.75);a.focus=Math.PI;break }
        if(a.tour) {
          a.start('look',[],a.tour.pause+this.random()*2.6)
          a.focus=a.tour.stops[a.stop].yaw
          break
        }
        const s=this.slots[a.slot]
        if (!s) {
          const way=wayOut(a)
          a.start('leave',[...way,[way[1][0],.12],...exit,restStops[a.id]]);break
        }
        a.start('browse',[],1.1+this.random()*1.25)
        a.focus=s.side===1?Math.PI:0
        break
      }
      case 'look':
        a.action='look'
        if(a.progress>=1 && a.tour) this.nextDisplay(a,a.tour)
        break
      case 'browse':
        if (a.progress>=1) { a.start('pick',[],1.05);a.focus=this.slots[a.slot].side===1?Math.PI:0 }
        break
      case 'pick':
        a.action='pick'
        if (a.progress>=.49 && a.sku===null && !a.cart.take(a.slot)) {
          // Player got there first. Reach for an available slot instead.
          this.arrive(a,[]);break
        }
        if (a.progress>=1) this.checkout(a)
        break
      case 'queue': {
        if (!this.line.includes(a)) this.line.push(a)
        const rank=this.line.indexOf(a)
        const target=spot(front.u-.91*rank,front.v)
        a.focus=Math.PI/2
        if (this.walk(a,target,dt,viewer) && rank===0 && !this.runner && this.route.phase==='till') {
          a.start('pay',[],2.35);a.focus=Math.PI/2
        }
        break
      }
      case 'pay':
        a.action='pay'
        if (a.progress>=.6 && a.cart.pending.length && a.cart.pay()) {
          this.totals.purchases++
          this.refills.push({id:a.slot,at:this.time+24});a.slot=-1
        }
        if (a.progress>=1) { this.line.shift();this.leave(a) }
        break
      case 'order':
        a.action=a.progress<.57?'talk':'pay'
        if (a.progress>.74 && a.sku===null && a.cart.buyDrink(8+Math.floor(this.random()*3))) this.totals.drinks++
        if (a.progress>=1) a.start('leave',[[a.id===3?-3.91:-2.95,3.7],restStops[a.id]])
        break
      case 'leave':
        if (a.sku!==null) a.start('snack',[],2.65)
        else if(a.tour) a.start('phone',[],2.5+this.random()*6)
        else this.stroll(a)
        break
      case 'snack':
        a.action=isDrink(a.sku!)?'drink':'eat'
        if (a.progress>=1) { a.cart.useHeld(); this.totals.snacks++;this.stroll(a) }
        break
      case 'bolt': break // The pursuing clerk controls arrival and recovery.
      case 'fall':
        a.action='fall';a.progress=Math.min(1,a.age/.52)
        if (a.age>=1.65) a.start('rise',[],1.05)
        break
      case 'rise':
        a.action='rise'
        if (a.progress>=1) {
          this.runner=undefined
          a.start('leave',[...exit,restStops[a.id]].slice(a.indexAfterCatch))
        }
        break
      case 'stroll':
        a.start('phone',[],2.2+this.random()*5.5); break
      case 'phone':
        a.action='phone'
        if (a.progress>=1) {
          a.visits++
          if (a.cart.cash<60) a.cart.cash=500
          this.arrive(a,a.aisle==='tea'?(a.id===3?teaIn:teaInSide):[[-.93,6.45],...entry])
        }
        break
    }
  }
  update(dt:number,viewer:Spot) {
    if (!(dt>0)) return
    dt=Math.min(.1,dt);this.time+=dt
    while (this.refills.length && this.refills[0].at<=this.time) this.store.restock(this.refills.shift()!.id)
    for(const a of this.people) this.updateOne(a,dt,viewer)
    const old=this.route.phase, target=this.runner
    this.route.update(dt,old==='till' ? this.line[0]?.pos ?? viewer : target?.pos ?? viewer)
    if (target && old!==this.route.phase) {
      if (this.route.phase==='punch') {
        target.indexAfterCatch=Math.max(0,target.index-(target.path.length-exit.length-1))
        target.start('bolt');target.focus=heading(target.pos,this.route.pos)
      } else if (this.route.phase==='down') {
        target.cart.reclaim();target.slot=-1
        target.start('fall');this.totals.caught++
      }
    }
  }
  get registerTotal() { return this.line[0]?.phase==='pay' ? this.line[0].cart.total : 0 }
  get teaOrder() { return this.people.some(a=>a.aisle==='tea'&&a.phase==='order') }
}
