import { GATE_OPEN_HALF, GATE_UF, frameToWorld, groundHeight } from './data'

// 與 gateFront.ts 的警衛窗同側（負 U）。讓位後肩膀仍留在門洞內，且不橫越玩家動線。
export function guardPoint(progress: number) {
  const u = -0.94 - (GATE_OPEN_HALF - 0.53 - 0.94) * progress
  const p = frameToWorld(GATE_UF, u, 0.65 + 1.12 * progress)
  return { ...p, y: groundHeight(p.x, p.z) + 0.05 } // tunnel.ts 門洞地磚
}

// 將整段讓位動線預留給警衛。路網使用靜態空間索引，不能只登記會移動的碰撞點。
export const guardLane = [0, 0.5, 1].map(t => ({ ...guardPoint(t), r: 0.48 }))
