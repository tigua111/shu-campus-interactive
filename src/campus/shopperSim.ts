import { SHOP_Y, shopPoint } from './shopWalk'
import { floorAt } from './westWalk'
import { ClerkRoute, crossedExit, dist, type Spot } from './storeRoute'
import { isDrink, type StoreCart } from './storeCart'
import type { StoreSlot } from './storeGoods'
import type { ShopperFrame } from './shopperActor'

type Point = readonly [number, number]
type Phase = 'arrive' | 'browse' | 'pick' | 'queue' | 'pay' | 'leave' | 'bolt' | 'fall' | 'rise' | 'snack' | 'stroll' | 'phone' | 'order'
type Aisle = 'west' | 'east' | 'tea'
const spot = (u: number, v: number): Spot => ({ u, v, y: SHOP_Y })
const heading = (a: Spot, b: Spot) => Math.atan2(b.u-a.u, b.v-a.v)
const turn = (yaw: number, target: number, dt: number) => {
  const diff = target-yaw
  return yaw + Math.atan2(Math.sin(diff),Math.cos(diff)) * Math.min(1,dt*12)
}
// Enter the actual dogleg, not the display glass. Opposing flows use opposite
// sides of the door and of the narrow passage in front of the registers.
const entry: Point[] = [[-.65,4.1],[-.18,3.22],[3.34,3.18],[4.32,3.13],[4.27,2.1],[5.35,1.63],[9.85,1.63],[10.52,1.15],[11.48,.86]]
const exit: Point[] = [[11.65,.12],[10.65,.92],[9.88,1],[6.24,1.05],[5.72,1.6],[5.72,2.97],[5.6,3.19],[4,3.2],[.04,3.35],[-.58,3.79],[-.85,5.1],[-1.5,6.65]]
const westIn: Point[] = [[11.56,.06],[11.56,-6.95]]
const eastIn: Point[] = [[16.66,.8],[16.82,-1.62],[16.82,-4.25]]
const westOut: Point[] = [[11.55,-6.95],[11.55,-1.53]]
const eastOut: Point[] = [[16.86,-4.25],[16.86,-1.65]]
const teaIn: Point[] = [[-3.92,3.98],[-3.91,1.08]]
const front = spot(18.76,-1.6)
export const SECOND_TILL = spot(20.76,-1.62)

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
  nap = 0
  constructor(readonly id: number, readonly cart: StoreCart, readonly aisle: Aisle, u: number, v: number) {
    this.pos = spot(u,v)
  }
  get sku() { return this.cart.held }
  start(phase: Phase, path: Point[] = [], seconds = 0) {
    this.phase = phase
    this.age = this.progress = this.index = 0
    this.duration = seconds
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
  readonly totals = { purchases: 0, drinks: 0, snacks: 0, escapes: 0, caught: 0 }
  private readonly refills: {id: number; at: number}[] = []
  runner?: Customer
  time = 0
  private untilRun: number
  private readonly stock: number[][] = [[],[]]
  constructor(private readonly slots: readonly StoreSlot[], private readonly store: StoreCart,
    private readonly random: () => number = Math.random) {
    this.untilRun = 1 + Math.floor(this.random()*2)
    slots.forEach((s,id) => {
      // Only the reachable faces of these islands, at an adult's arm height.
      if (s.y < .62 || s.y > 1.56 || s.sku === 5) return
      if ((s.rack === 0 && s.side === 1 || s.rack === 1 && s.side === -1) && s.u > 12.55 && s.u < 15.8) this.stock[0].push(id)
      if (s.rack === 4 && s.side === 1 && s.u > 17.55 && s.u < 19.7) this.stock[1].push(id)
    })
    const buyer = (id:number, aisle:Aisle, u:number,v:number) => new Customer(id,store.newCustomer(),aisle,u,v)
    // Join a shop already open, rather than spawning a group at the same door.
    this.people = [buyer(0,'east',17.33,-4.28),buyer(1,'west',11.6,-6.95),buyer(2,'west',6.8,1.63),buyer(3,'tea',-3.97,3.96)]
    this.people.forEach((a,i) => this.arrive(a,i<2 ? [] : i===2 ? entry.slice(6) : teaIn))
  }
  private choose(a: Customer) {
    const stock = this.stock[a.aisle==='east'?1:0]
    const start = Math.floor(this.random()*stock.length)
    for (let i=0;i<stock.length;i++) {
      const id = stock[(start+i)%stock.length]
      if (!this.store.absent.has(id) && !this.people.some(b => b!==a && b.slot===id)) return id
    }
    return -1
  }
  private arrive(a: Customer, approach: Point[]) {
    if (a.aisle==='tea') { a.start('arrive',approach);return }
    a.slot = this.choose(a)
    const aisle = a.aisle==='east' ? eastIn : westIn
    const path = approach.length ? [...approach,...aisle] : []
    const s = this.slots[a.slot]
    a.shelfHeight = s?.y
    if (s) path.push([s.u, a.aisle==='east' ? -4.38 : -6.95])
    a.start('arrive',path)
  }
  private checkout(a:Customer) {
    // Only one unpaid basket may own the clerk at a time, even before the
    // runner reaches the door. Never allocate a pursuit on a mere pickup.
    const way = a.aisle==='east'?eastOut:westOut
    if (this.untilRun<=0 && !this.runner && this.route.phase==='till' && this.line[0]?.phase!=='pay') {
      this.runner = a
      this.untilRun = 2+Math.floor(this.random()*3)
      a.start('bolt',[...way,[way[1][0],.12],...exit])
    } else {
      this.untilRun--
      a.start('queue',[...way,[16.86,-1.6]])
    }
  }
  private leave(a:Customer) {
    a.start('leave',[[18.65,.09],[16.88,.12],...exit])
  }
  private stroll(a:Customer) {
    const left = a.id%2===1
    a.start('stroll',left ? [[-4.8,7.2],[-9.6,7.6]] : [[3.4,7.5],[9.2,7.8]])
  }
  private walk(a:Customer, goal:Spot, dt:number, viewer:Spot) {
    const d = dist(a.pos,goal)
    if (d<.001) return true
    const running = a.phase==='bolt'
    const angle = heading(a.pos,goal)
    a.yaw = turn(a.yaw,angle,dt)
    let speed = running ? 4.15 : 1.46 + .09*a.id
    // Give an approaching person room without making the aisle impassable.
    const du = (goal.u-a.pos.u)/d, dv = (goal.v-a.pos.v)/d
    const ahead = (p:Spot) => dist(a.pos,p)<.82 && (p.u-a.pos.u)*du+(p.v-a.pos.v)*dv>.04
    if (!running && (ahead(viewer) || this.people.some(b => b!==a && ahead(b.pos)))) {
      a.nap += dt
      if (a.nap < .45) return false
      speed *= .67
    } else a.nap = 0
    const step = Math.min(d,speed*dt)
    const prev = { ...a.pos }
    a.pos.u += du*step; a.pos.v += dv*step
    const q=shopPoint(a.pos.u,a.pos.v)
    a.pos.y=floorAt(q.x,q.z,a.pos.y) ?? a.pos.y
    a.speed=speed; a.distance+=step
    a.action=running?'run':'walk'
    if (running && this.runner===a && this.route.phase==='till' && crossedExit(prev,a.pos)) {
      this.route.trigger(a.pos); this.totals.escapes++
    }
    return d-step<.001
  }
  private updateOne(a:Customer,dt:number,viewer:Spot) {
    a.speed=0; a.time=this.time; a.action='idle'
    if (a.index<a.path.length) {
      const [u,v]=a.path[a.index]
      if (this.walk(a,spot(u,v),dt,viewer)) a.index++
      return
    }
    a.age+=dt
    a.progress=a.duration ? Math.min(1,a.age/a.duration) : 0
    a.yaw=turn(a.yaw,a.focus,dt)
    switch (a.phase) {
      case 'arrive': {
        if (a.aisle==='tea') { a.start('order',[],2.75);a.focus=Math.PI;break }
        const s=this.slots[a.slot]
        if (!s) {
          const way=a.aisle==='east'?eastOut:westOut
          a.start('leave',[...way,[way[1][0],.12],...exit]);break
        }
        a.start('browse',[],1.1+this.random()*1.25)
        a.focus=s.side===1?Math.PI:0
        break
      }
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
        if (a.progress>=1) a.start('leave',[[-3.88,3.45],[-3.42,5.24],[-3.8,6.55]])
        break
      case 'leave':
        if (a.sku!==null) a.start('snack',[],2.65)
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
          a.start('leave',exit.slice(a.indexAfterCatch))
        }
        break
      case 'stroll':
        a.start('phone',[],2.2+this.random()*5.5); break
      case 'phone':
        a.action='phone'
        if (a.progress>=1) {
          a.visits++
          if (a.cart.cash<60) a.cart.cash=500
          this.arrive(a,a.aisle==='tea'?teaIn:[[-.93,6.45],...entry])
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
        target.indexAfterCatch=Math.max(0,target.index-(target.path.length-exit.length))
        target.start('bolt');target.focus=heading(target.pos,this.route.pos)
      } else if (this.route.phase==='down') {
        target.cart.reclaim();target.slot=-1
        target.start('fall');this.totals.caught++
      }
    }
  }
  get registerTotal() { return this.line[0]?.phase==='pay' ? this.line[0].cart.total : 0 }
  get teaOrder() { return this.people[3].phase==='order' }
}
