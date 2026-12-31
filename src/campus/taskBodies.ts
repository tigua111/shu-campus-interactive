import { firstCircleHit, resolveCircleMotion, type CirclePoint } from './crowdCollision'
import { lowerShop, SHOP_Y } from './shopWalk'
import { floorAt, inWest } from './westWalk'
import { dist, bearing, deltaAngle, type Pavement } from './crowdNav'
import type { Witness, Walker } from './crowdSim'

interface Point3 extends CirclePoint { y: number }
export interface TaskHooks {
  yield?: (from: Point3, goal: Point3) => void
  hit?: (from: Point3, kind: 'item'|'punch') => void
  height?: () => number
  radius?: number
}
interface TaskBody extends TaskHooks {
  id: number
  pos: CirclePoint
  y: number
  radius: number
  sample: () => Point3 | undefined
}
const PLAYER = .235
const nearFloor = (floor: number) => (b: TaskBody) => Math.abs(b.y-floor) < .88

// These actors have their own schedules and carts. Sample the authoritative position; never
// create a duplicate Walker, change a route, or key collisions to which way the camera faces.
export class TaskBodies {
  private readonly registry: TaskBody[] = []
  readonly active: TaskBody[] = []
  constructor(private readonly pavement: Pavement, private readonly people: Walker[]) {}
  register(sample: TaskBody['sample'], hooks: TaskHooks = {}) {
    const id = -200 - this.registry.length
    this.registry.push({ id, pos: {x:0,z:0}, y:0, sample, ...hooks, radius: hooks.radius ?? .265 })
    return id
  }
  private sample(body: TaskBody) {
    const p = body.sample()
    if (!p) return false
    body.pos.x=p.x; body.pos.z=p.z; body.y=p.y
    return true
  }
  sync(viewer: Point3) {
    this.active.length = 0
    for (const body of this.registry) {
      if (this.sample(body) && Math.abs(viewer.y-body.y)<2 && dist(viewer,body.pos)<20) this.active.push(body)
    }
  }
  private visible(a: CirclePoint, b: CirclePoint, y: number) {
    const n = Math.ceil(dist(a,b)/.09)
    if (Math.abs(y-SHOP_Y)<1.2) {
      for(let i=1; i<n; i++) {
        const x=a.x+(b.x-a.x)*i/n, z=a.z+(b.z-a.z)*i/n
        if (lowerShop(x,z)===null) return false
      }
    }
    return this.pavement.reachable(a,b,y)
  }
  constrain(from: CirclePoint, to: CirclePoint, y: number) {
    const same = nearFloor(y)
    const contact = firstCircleHit(from,to,this.active,PLAYER,same)
    if (!contact) return to
    const {body, nx, nz, t} = contact
    const dx=to.x-from.x, dz=to.z-from.z
    if (body.yield && this.visible(from,body.pos,y)) {
      body.yield({...from,y},{...to,y})
      this.sample(body)
    }
    const valid = (p:CirclePoint) => {
      if (firstCircleHit(from,p,this.active,PLAYER,same)) return false
      if (firstCircleHit(from,p,this.people,.37,w=>Math.abs(w.y-y)<.92)) return false
      if (inWest(p.x,p.z,y) && Math.abs((floorAt(p.x,p.z,y)??Infinity)-y)>.58) return false
      return this.pavement.canStep(p,y) && this.pavement.reachable(from,p,y)
    }
    const next = resolveCircleMotion(from,to,this.active,PLAYER,same,4)
    const length = Math.hypot(dx,dz)
    if (dist(next,from) < length*.48 && length < .45) {
      // At a head-on contact the projected tangent is zero. Choose a side but never
      // grant a free teleport through a shelf, a railing, another shopper or a pedestrian.
      const slide = length*.8 * (nx*dz-nz*dx<0 ? -1 : 1)
      for (const s of [slide,-slide]) {
        const q = {x:from.x-nz*s,z:from.z+nx*s}
        if (valid(q)) return q
      }
    }
    if (valid(next)) return next
    return {x:from.x+dx*t,z:from.z+dz*t}
  }
  strike(v: Witness) {
    let target: TaskBody | undefined, best=Infinity
    for (const b of this.active) {
      if (!b.hit || Math.abs(v.y-b.y)>.88) continue
      const d=dist(v,b.pos), angle=Math.abs(deltaAngle(bearing(v,b.pos)-v.yaw))
      const score=d+angle*1.6
      if (d>1.72 || angle>.62 || score>=best || !this.visible(v,b.pos,v.y)) continue
      best=score; target=b
    }
    if (target) target.hit!(v,'punch')
    return target
  }
  hitItem(from: Point3, to: Point3) {
    const dx=to.x-from.x, dz=to.z-from.z, len2=dx*dx+dz*dz
    let best=Infinity, target: TaskBody | undefined
    for(const b of this.active) {
      if(!b.hit) continue
      const t=len2<1e-8 ? 0 : Math.max(0,Math.min(1,((b.pos.x-from.x)*dx+(b.pos.z-from.z)*dz)/len2))
      if (t>=best || Math.hypot(b.pos.x-from.x-t*dx,b.pos.z-from.z-t*dz)>b.radius+.095) continue
      const h=from.y+(to.y-from.y)*t-b.y
      if(h<.05 || h>(b.height?.()??1.84) || !this.visible(from,b.pos,b.y)) continue
      best=t;target=b
    }
    if(target) target.hit!(from,'item')
    return target
  }
}
