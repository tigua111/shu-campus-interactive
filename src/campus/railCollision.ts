import type { Vec2 } from './data'
import type { Obstacle } from './geometry'

// World-space upper rail at each end, including the slope. A tall fence uses its
// waist rail, not the roof of the fence. The last value excludes the body radius.
export type Rail = [x: number, y: number, z: number, endX: number, endY: number, endZ: number, halfWidth: number]
export const worldRails = new WeakMap<Obstacle[], RailIndex>()
const cell = (n: number) => Math.floor(n / 4)
const key = (x: number, z: number) => x * 4096 + z
const BODY = 0.25
const EPS = 1e-7
interface Span {
  x: number; z: number; y: number; ux: number; uz: number; length: number; slope: number; radius: number
}
interface Hit { time: number; nx: number; nz: number }
function sameLevel(s: Span, along: number, floor: number) {
  const h = s.y + s.slope * Math.max(0, Math.min(along, s.length)) - floor
  return h >= -0.12 && h <= 2.32
}

// Sweep the complete frame in rail-local coordinates. The straight section and
// both round end caps share the same first-contact time, even at low FPS.
function sweep(s: Span, p: Vec2, dx: number, dz: number, floor: number, hit: Hit) {
  const {ux, uz, length, radius: r} = s
  const x = p.x - s.x, z = p.z - s.z
  const a = x * ux + z * uz, b = z * ux - x * uz
  const u = dx * ux + dz * uz, v = dz * ux - dx * uz
  if (Math.min(a,a+u) > length+r || Math.max(a,a+u) < -r || Math.min(b,b+v) > r || Math.max(b,b+v) < -r) return
  if (Math.abs(v) > EPS && b*v < 0) {
    const sign = b < 0 ? -1 : 1
    const t = Math.max(0, (sign*r - b) / v)
    const along = a + u*t
    if (t < hit.time && along >= 0 && along <= length && sameLevel(s,along,floor)) {
      hit.time = t; hit.nx = -uz*sign; hit.nz = ux*sign
    }
  }
  for (let end=0; end<=1; end++) {
    const f = a - end*length, dot = f*u + b*v
    if (dot >= -EPS || !sameLevel(s,end*length,floor)) continue
    const speed2 = u*u + v*v, disc = dot*dot - speed2*(f*f+b*b-r*r)
    if (disc <= 0) continue
    const t = Math.max(0, (-dot - Math.sqrt(disc))/speed2)
    if (t >= hit.time) continue
    const da = f + u*t, db = b + v*t
    if (end ? da < 0 : da > 0) continue
    const norm = Math.hypot(da,db)
    if (norm < EPS) continue
    hit.time = t; hit.nx = (da*ux-db*uz)/norm; hit.nz = (da*uz+db*ux)/norm
  }
}

export class RailIndex {
  private readonly cells = new Map<number, Span[]>()
  constructor(readonly rails: Rail[]) {
    for (const [x,y,z,X,Y,Z,w] of rails) {
      const length = Math.hypot(X-x,Z-z), radius = w+BODY
      if (length < EPS) continue
      const span = {x,y,z,ux:(X-x)/length,uz:(Z-z)/length,length,slope:(Y-y)/length,radius}
      for (let i=cell(Math.min(x,X)-radius); i<=cell(Math.max(x,X)+radius); i++) {
        for (let j=cell(Math.min(z,Z)-radius); j<=cell(Math.max(z,Z)+radius); j++) {
          const k = key(i,j), spans = this.cells.get(k)
          if (spans) spans.push(span)
          else this.cells.set(k,[span])
        }
      }
    }
  }
  contains(p: Vec2, floor: number) {
    const spans = this.cells.get(key(cell(p.x),cell(p.z)))
    if (!spans) return false
    for (const s of spans) {
      const x = p.x-s.x, z = p.z-s.z
      const a = Math.max(0, Math.min(s.length,x*s.ux+z*s.uz))
      if ((x-a*s.ux)**2 + (z-a*s.uz)**2 < s.radius**2 && sameLevel(s,a,floor)) return true
    }
    return false
  }
  move(from: Vec2, to: Vec2, floor: number, slide = true): Vec2 {
    let p = from, goal = to
    for (let pass=0; pass<3; pass++) {
      const dx = goal.x-p.x, dz = goal.z-p.z
      if (dx*dx + dz*dz < EPS*EPS) return p
      const hit = {time:1, nx:0, nz:0}
      for (let i=cell(Math.min(p.x,goal.x)); i<=cell(Math.max(p.x,goal.x)); i++) {
        for (let j=cell(Math.min(p.z,goal.z)); j<=cell(Math.max(p.z,goal.z)); j++) {
          const spans = this.cells.get(key(i,j))
          if (spans) for (const s of spans) sweep(s,p,dx,dz,floor,hit)
        }
      }
      if (hit.time === 1) return goal
      const t = Math.max(0,hit.time-1e-5)
      p = {x:p.x+dx*t,z:p.z+dz*t}
      if (!slide) return p
      const normal = dx*hit.nx + dz*hit.nz
      goal = {x:p.x+(dx-normal*hit.nx)*(1-t),z:p.z+(dz-normal*hit.nz)*(1-t)}
    }
    return p
  }
}
