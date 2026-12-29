import { TUNNEL_AXIS, walkHeight, type Vec2 } from './data'
import { Walker } from './crowdSim'
import { shopPoint } from './shopWalk'

// Use world metres rather than the simulation clock: a seek, a slow frame or switching
// from video cannot advance a conversation or teleport a walker across the shot.
type Path = { from: Vec2; to: Vec2; level?: number }
const path = (x: number, z: number, u: number, v: number, level?: number): Path => ({ from: {x,z}, to: {x:u,z:v}, level })
const lane = (start: number, end: number, side: number) => {
  const { o, n, u } = TUNNEL_AXIS
  const at = (d: number) => ({x: o.x+n.x*d+u.x*side,z: o.z+n.z*d+u.z*side})
  return {from:at(start),to:at(end)}
}
const shop = (a: number, b: number, offset: number) => ({ from: shopPoint(a,offset), to: shopPoint(b,offset), level:26 })
export const scenes: [number,number,Path[]][] = [
  // Keep the same walkers and stride phase across the cut from the gate into the tunnel.
  [31.5,47,[lane(-7.5,12.1,1.42),lane(-8.1,11.5,.72),lane(4.8,-14.2,-1.15),lane(9,28.2,1.12),
    lane(36.9,16.5,-1.16),lane(26.3,46.2,1.18),lane(64.4,44.8,-1.15),lane(46.7,66.5,.98)]],
  [54,59.5,[shop(-3.3,3.85,6.6),shop(-3.65,3.5,7.45),shop(6.45,-.85,8.96),shop(8.2,15.16,7.57)]],
  [80,84.5,[path(-86.3,-23.9,-81,-27.1,23.4),path(-85.95,-23.14,-80.65,-26.34,23.4)]],
  [105,111,[path(80,-10.8,87.3,-10.8),path(79.7,-9.85,87,-9.85),path(90,-6,82.1,-6),path(84.3,-3.6,91.85,-3.6)]],
  [111,116.5,[path(86.3,-12.8,93.1,-12.8),path(86.65,-11.8,93.45,-11.8),path(91.3,-9.73,84.1,-9.73),path(92,-15.35,85.3,-15.35)]],
  [148,154,[path(174.5,201,182.2,201),path(174.1,201.94,181.8,201.94),path(185.2,199.65,177.6,199.65)]],
]

export class TourCast {
  private readonly cast = Array.from({ length: Math.max(...scenes.map(([, , paths]) => paths.length)) }, (_, i) => new Walker(112+i,'student',[],1.3,{x:0,z:0}))
  sample(t: number) {
    const scene = scenes.find(([a,b]) => a <= t && t < b)
    if (!scene) return []
    const [a,b,paths] = scene, progress = (t-a)/(b-a)
    return paths.map(({from,to,level},i) => {
      const w = this.cast[(i + Math.floor(a)) % this.cast.length]
      const dx=to.x-from.x, dz=to.z-from.z
      w.pos.x=from.x+dx*progress
      w.pos.z=from.z+dz*progress
      w.y=walkHeight(w.pos.x,w.pos.z,level)
      w.speed=Math.hypot(dx,dz)/(b-a)
      w.distance=w.speed*(t-a)+i*.27
      w.yaw=Math.atan2(dx,dz)
      w.pose='walk'
      w.gaze=i<2 ? (i===0 ? .3 : -.3)*Math.sin((t-a)*1.37) : 0
      w.snapshot()
      return w
    })
  }
}
