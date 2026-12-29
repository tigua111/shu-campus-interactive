import { lowerShop, shopLocal } from './shopWalk'
import { plazaFloor } from './plazaWalk'
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import grid from './westLevels.json'
import type { Vec2 } from './data'

// 20 cm samples in the same coordinate system as west.bin. 0 means a wall or a void.
// Second plane: the upper walk over the storefronts. Never snap between levels by XZ alone.
export const westEnabled = typeof location === 'undefined' || new URLSearchParams(location.search).get('campus') !== 'original'
const bytes = gunzipSync(Uint8Array.from(atob(grid.cm), c => c.charCodeAt(0)))
const plane = grid.nx * grid.nz
const levels = new Int16Array(bytes.buffer, bytes.byteOffset, plane * 2)
export const fromWest = (x: number, z: number) => ({x: x-172, z: z+40})
const line = (nodes:number[][]) => nodes.map(([x,z]) => fromWest(x,z))
export const shopWalk = line([[-6.31,-1.35],[-1,-6],[5,-11],[16,-17],[28,-23.5],[37,-28.5],[44.6,-32.3],[54,-37],[65,-41.5],[72,-46],[80,-53.4],[88,-57.5],[96,-60],[105,-61.1],[116,-64.6],[125,-65.6],[130,-65.6],[134.6,-65.4],[134.6,-62],[137,-58],[138,-55.2]])
export const libraryWalk = line([[5,-11],[7,-16],[14,-23],[24,-32.5],[34,-35.9],[43,-40.7],[49,-43.95],[52,-46.5],[54.6,-50.3],[55.7,-53.2],[59.6,-57.1],[61.1,-57.4],[64.7,-61],[64.7,-62.8],[64,-64.9],[62.8,-66.7],[59.3,-70.3],[59.3,-71.5],[60.3,-72.7],[61,-75],[62.2,-79.9],[60.3,-83.6],[59.7,-84.7],[58.4,-84.04],[57.16,-83.38],[55.9,-82.8],[54.9,-85.2],[56,-85.68],[59.73,-87.71],[60.6,-88.22],[59.4,-90.5],[58.48,-90],[54.72,-87.96],[53.8,-87.46],[52.56,-90.65],[53.47,-91.15],[56.55,-92.82],[57.4,-94.1]])
export const studioWalk = line([[96,-60],[95.7,-61.7],[93,-66.5],[90.84,-70.66]])
export const oldWalks = new Set(['ramp-1','ramp-2','lib-steps-1','lib-steps-2','lib-steps-3','lib-path','plaza-link','dorm-walk','to-broadcast','statue-back'])
export function inWest(x:number,z:number) {
  if (!westEnabled || x < -182 || x > -30.6 || z < -59.9 || z > 44.9) return false
  const a=x+172, b=z-40
  if ((a+6.7)*.75-(b+1.4)*.66 < 0 || a < -9 || b > 4) return false
  if (a > 126 && b < -69) return false
  if (a > 128 && b > -50) return false
  return b < 2 && (a < 10 || b < Math.max(-42,-.56*a-2) || (a>84 && b<-40))
}
// zone_c/24: the narrow outside stair between the zone_c/59 handrails was
// masked as a void by the 20 cm grid. Follow its treads, not the deck above.
function librarySideFloor(x: number, z: number, feet?: number) {
  if (x < -111 || x > -102 || z < -35 || z > -28) return undefined
  if (feet !== undefined && (feet < 29.15 || feet > 32.65)) return undefined
  const dx = x + 109.55, dz = z + 30.98
  const u = dx * .852 - dz * .523, v = dx * .523 + dz * .852
  if (u >= -.13 && u <= 4.44 && Math.abs(v) <= .72) {
    const step = Math.max(0, Math.min(13, Math.floor((u - .01) / .316)))
    return 31.95 - step * (2.16 / 14)
  }
  // The lower landing is tapered and turns away from the end of the flight.
  if (u >= 4.44 && u <= 5.36 && v >= .24 + .27 * (u - 4.44) && v <= Math.min(4.8, 2.07 + (5.5 - u) * 2.38)) return 29.79
  return undefined
}
export function floorAt(x:number,z:number,feet?:number):number|undefined {
  if (!inWest(x,z)) return undefined
  const side = librarySideFloor(x,z,feet)
  if (side !== undefined) return side
  const plaza = plazaFloor(x,z,feet)
  if (plaza !== undefined) return plaza ?? undefined
  const i = Math.round((x+182)*5) + Math.round((z+60)*5)*grid.nx
  const first = levels[i], second = levels[i+plane]
  // 入口與商店內部低於行政樓平台約 5.5 m。無指定樓層的既有地標仍優先停在原平台。
  if (feet !== undefined ? feet < 29 : (!first && !second || first > 0 && first < 2100)) {
    const shop = lowerShop(x, z)
    if (shop !== undefined) return shop ?? undefined
  }
  if (!first && !second) return undefined
  const y = (feet ?? 0) - 7.85
  const cm = !first || (second && Math.abs(second - y*100) < Math.abs(first - y*100)) ? second : first
  return cm/100 + 7.85
}
// Match the existing straight tunnel floor to the exit plaza; no horizontal rotation.
export function frontDatum(x:number,z:number) {
  if (!westEnabled) return 0
  const w = Math.max(0,Math.min(1,(-x-68)/103))
  return 12.82*w*w*(3-2*w)*Math.max(0,Math.min(1,(230-z)/92))
}
export function inReplacement(x:number,z:number) {
  return westEnabled && x>-181 && x<-36 && z>-110 && z<69 && (x>-163||z<41) && (x<-47||z>-28)
}
export function underlay(x:number,z:number,base:number) {
  if (!inReplacement(x,z)) return base
  const a=x+172, b=z-40
  if ((a+6.7)*.75-(b+1.4)*.66<-.2 && a<2) return base
  // 舊網格每個三角形橫跨數公尺，不能用圖書館梯面或商店屋頂作為底土高度。
  const {u,v} = shopLocal(x,z)
  if (u > -6 && u < 24 && v > -15 && v < 4.8) return Math.min(base, 21.5)
  if (a>22 && a<76 && b < -0.52*a-6 && b > -0.52*a-31) return Math.min(base, 21.5)
  if (a>43 && a<78 && b < -69) return Math.min(base, 29)
  if (a>76 && a<105 && b < -55 && b > -88) return Math.min(base, 21.3)
  const h = floorAt(x,z)
  if (h !== undefined) return h - (a>127 && b>-62 ? .12 : .52)
  if (a>124 && b < -63) return base
  if (a>125 && b>-64 && b<-50) return Math.min(base,22.05)
  if (a>-8 && a<135 && b<27 && b>-151) return Math.min(base, b>-5?26:20.6)
  return base
}
export function westStep(from:Vec2,to:Vec2,y:number) {
  const valid=(p:Vec2) => !inWest(p.x,p.z) || Math.abs((floorAt(p.x,p.z,y)??-1)-y)<.62
  if (valid(to)) return to
  const a={x:to.x,z:from.z}, b={x:from.x,z:to.z}
  return valid(a)?a:valid(b)?b:from
}
