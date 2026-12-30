import * as THREE from 'three'
import { GATE_UF, W_FACE, PATHS, frameToWorld, groundHeight, type StairFrame, type Vec2 } from './data'
import { distToPolyline } from './geometry'
import { SHOP_Y, shopPoint, COS, SIN } from './shopWalk'

export interface CampusSeat extends Vec2 {
  y: number
  yaw: number
  label: string
}

const ground = (p: Vec2) => groundHeight(p.x, p.z)
const direction = (f: StairFrame) => Math.atan2(f.n.x, f.n.z)
const gate = (u: number, d: number) => frameToWorld(GATE_UF, u, d)

// gateFront.ts 的騎樓平台高 .36，椅面再高 .48。和坐著的同學共用定位。
export function arcadeSeat(u: number): CampusSeat {
  return { ...frameToWorld(W_FACE, u, -1.025), y: ground(frameToWorld(W_FACE, u, -1.2)) + 0.84,
    yaw: direction(W_FACE), label: '世界大樓騎樓長凳' }
}

function entranceSeats(seats: CampusSeat[]) {
  for (const u of [3.6, 11.2, 14.8, 22.6]) seats.push(arcadeSeat(u))
  const yaw = direction(GATE_UF)
  const north = ground(gate(21.5, -8.4)) + 0.61
  for (const u of [18.7, 19.6, 20.5, 22.5, 23.4, 24.3])
    seats.push({ ...gate(u, -8.03), y: north, yaw, label: '世界大樓前候車椅' })
  // 南側候車廊隨道路邊緣彎曲，使用與候車亭建模相同的 10cm 採樣。
  const road = PATHS.find(p => p.id === 'muzha-w')
  const curb = (u: number) => {
    if (road) for (let d = -34; d < -4; d += 0.1)
      if (distToPolyline(gate(u, d), road.pts) <= road.w / 2) return d - 0.1
    return -20.7
  }
  for (const u of [-10.2, -5.2, -0.2]) {
    const edge = curb(u), y = ground(gate(u, edge - 2.3)) + 0.61
    for (const t of [-0.9, 0, 0.9]) seats.push({ ...gate(u + t, edge - 3.25), y, yaw: yaw + Math.PI, label: '校門對面候車椅' })
  }
  const d = curb(-17.6) - 2.9, y = ground(gate(-17.6, d)) + 0.6
  for (let k = 0; k < 5; k++) {
    const a = Math.PI * (1.25 + k * 0.125)
    seats.push({ ...gate(-17.6 + Math.cos(a)*1.55, d + Math.sin(a)*1.55), y, yaw: yaw + Math.PI, label: '圓頂候車亭' })
  }
}

function managementSeats(seats: CampusSeat[]) {
  // 沿石椅的長軸分配座位，面向噴水池。座面高度以整張椅子的原點為準。
  function bench(th: number, radius: number, spacing: number, label: string) {
    const c = Math.cos(th), s = Math.sin(th), x = 176 + radius*c, z = 210.5 + radius*s
    const y = groundHeight(x, z) + 0.58
    for (const t of [-spacing, 0, spacing]) seats.push({ x: x-s*t, z: z+c*t, y, yaw: Math.PI/2-th, label })
  }
  for (const deg of [20, -20, 235]) bench(deg*Math.PI/180, 12.6, 1.6, '管院廣場石椅')
  for (let i = 0; i < 8; i++) bench((i + 0.5)*Math.PI/4, 7, 1.12, '管院噴水池石椅')
}

function shopSeats(seats: CampusSeat[]) {
  // STUDIO/i_food/22 的水平椅面，不使用倒影網格或已隱藏的商標層。
  const yaw = Math.atan2(SIN, COS)
  for (const [u, v] of [[11.3,1.62],[12.025,1.68],[12.75,1.62],[14.95,1.62],[15.5,1.68],[16.05,1.62],[16.6,1.68]])
    seats.push({ ...shopPoint(u,v), y: SHOP_Y + 0.478, yaw: yaw + Math.PI, label: '便利商店窗邊圓凳' })
  for (const [u, v] of [[6,-3.9],[6.75,-3.6],[7.3,-4],[9.15,-2.05],[9.4,-2.6],[9.75,-2.15]])
    seats.push({ ...shopPoint(u,v), y: SHOP_Y + 0.461, yaw: yaw + (u < 8 ? Math.PI : Math.PI/2), label: '摩斯福爾等候椅' })
}

export function campusSeats(scene: THREE.Scene): CampusSeat[] {
  const seats: CampusSeat[] = []
  entranceSeats(seats)
  managementSeats(seats)
  if (scene.getObjectByName('survey:west')) shopSeats(seats)
  // 僅登記樓層裁切後仍在場的椅子。局部 +Z 為椅子正面，相機則看 -Z。
  const mesh = scene.getObjectByName('L/i_library2/15')
  if (mesh instanceof THREE.InstancedMesh) {
    // 桌機載入器直接寫入靜態 matrix，需在首次 render 前套用，否則量到模型原點。
    mesh.matrixWorldNeedsUpdate = true
    mesh.updateWorldMatrix(true, false)
    const matrix = new THREE.Matrix4()
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      const m = matrix.premultiply(mesh.matrixWorld).elements
      if (Math.abs(m[13] - 54.4) > 0.1) continue
      seats.push({ x: m[12], y: m[13] + 0.48, z: m[14], yaw: Math.atan2(-m[8], -m[10]), label: '圖書館六樓閱覽椅' })
    }
  }
  return seats
}
