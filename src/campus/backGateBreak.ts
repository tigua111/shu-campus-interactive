import { BACK_GATE, type Vec2 } from './data'
import { local } from './storeCart'

export type RailSpot = Vec2 & { yaw: number; variation: number }
// world.addFences 的第一段 fence-backgate-e，從東門柱到大禮堂樓梯。
const length = Math.hypot(BACK_GATE.dir.x, BACK_GATE.dir.z)
export const eastPost = {
  x: BACK_GATE.x - BACK_GATE.dir.z * 3.9 / length,
  z: BACK_GATE.z + BACK_GATE.dir.x * 3.9 / length,
}
export const railEnd = { x: 100, z: -55.3 }
const normal = Math.atan2(eastPost.z - railEnd.z, railEnd.x - eastPost.x)
const nx = Math.sin(normal), nz = Math.cos(normal)
// 欄杆含牆帽及身體的碰撞距離為 .46 m；沿原欄杆切向分組，站在牆外、面向試院路。
function spot(along: number, turn: number, gap = .49, variation = 0): RailSpot {
  return { x: eastPost.x + nz * along - nx * gap, z: eastPost.z - nx * along - nz * gap, yaw: normal - Math.PI - turn, variation }
}
export const RAIL_SPOTS = [
  spot(1.88, .32, .49, 3), spot(3.37, -.14, .48), spot(4.75, -.32),
  spot(6.82, .31, .49, 2), spot(8.12, .06, .48), spot(9.79, -.32),
]
const {x, z} = spot(3.48, 0, 2.34)
export const railStart = { pos: {x, z}, look: RAIL_SPOTS[1] }
export const cutLabel = local('剪斷香菸', '剪断香烟', 'Snip cigarette', 'タバコを切る')
export const cutLines = [
  local('欸！我才剛點耶！', '哎！我才刚点啊！', 'Hey! I just lit that!', '今つけたばかりだぞ！'),
  local('叫你剪片，沒叫你剪我的菸！', '叫你剪片，没叫你剪我的烟！', 'Cut the film, not my cigarette!', '切るのは映像のほうだろ！'),
  local('你拿剪刀來上體育課喔？', '你拿剪刀来上体育课啊？', 'You bring scissors to PE?', '体育にハサミ持ってきたのか？'),
]
