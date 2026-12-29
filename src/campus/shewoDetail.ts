import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Building } from './data'

type DetailKind = 'brick' | 'trim' | 'glass' | 'concrete' | 'metal' | 'dark'
type Part = { kind: DetailKind; geometry: THREE.BufferGeometry }

/**
 * 舍我樓既有量體之外的可見結構補強。
 *
 * 座標刻意沿用 data.ts 的世界平面（x 東、z 南）；makeBuilding 目前把該組
 * 再以 -b.c 平移到 building pivot，因此這裡不再以 b.c 做第二次平移。
 * 只加入外觀，不寫入碰撞、不建立 NPC／電梯／穿堂內容。
 */
const MATERIALS: Record<DetailKind, THREE.MeshLambertMaterial> = {
  brick: new THREE.MeshLambertMaterial({ color: 0x956957 }),
  trim: new THREE.MeshLambertMaterial({ color: 0xd5c8be }),
  glass: new THREE.MeshLambertMaterial({
    color: 0x5599a0,
    emissive: 0x153537,
    emissiveIntensity: 0.35,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  concrete: new THREE.MeshLambertMaterial({ color: 0xa7a098 }),
  metal: new THREE.MeshLambertMaterial({ color: 0xbfc3c3 }),
  dark: new THREE.MeshLambertMaterial({ color: 0x4b3a35 }),
}

function box(parts: Part[], kind: DetailKind, w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0): void {
  const geometry = new THREE.BoxGeometry(w, h, d)
  if (yaw) geometry.rotateY(yaw)
  geometry.translate(x, y, z)
  parts.push({ kind, geometry })
}

function cylinder(
  parts: Part[],
  kind: DetailKind,
  radius: number,
  height: number,
  x: number,
  y: number,
  z: number,
  radial = 12,
): void {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, radial)
  geometry.translate(x, y, z)
  parts.push({ kind, geometry })
}

function horizontalRing(parts: Part[], kind: DetailKind, radius: number, tube: number, x: number, y: number, z: number): void {
  const geometry = new THREE.TorusGeometry(radius, tube, 6, 24)
  geometry.rotateX(Math.PI / 2)
  geometry.translate(x, y, z)
  parts.push({ kind, geometry })
}

/** 半圓拱圈，預設位於 x-y 立面，開口朝下。 */
function archRing(parts: Part[], kind: DetailKind, radius: number, x: number, y: number, z: number): void {
  const geometry = new THREE.TorusGeometry(radius, 0.11, 5, 12, Math.PI)
  geometry.translate(x, y, z)
  parts.push({ kind, geometry })
}

/** 半圓裙樓外緣的曲線腰帶；TorusGeometry 的半圈旋到西側弧線。 */
function westArcBand(parts: Part[], kind: DetailKind, radius: number, tube: number, x: number, y: number, z: number): void {
  const geometry = new THREE.TorusGeometry(radius, tube, 5, 24, Math.PI)
  geometry.rotateX(Math.PI / 2)
  geometry.rotateY(-Math.PI / 2)
  geometry.translate(x, y, z)
  parts.push({ kind, geometry })
}

function addMerged(g: THREE.Group, parts: Part[], name: string): void {
  const byKind = new Map<DetailKind, THREE.BufferGeometry[]>()
  for (const part of parts) {
    const list = byKind.get(part.kind)
    if (list) list.push(part.geometry)
    else byKind.set(part.kind, [part.geometry])
  }
  for (const [kind, geometries] of byKind) {
    const merged = mergeGeometries(geometries, false)
    for (const geometry of geometries) geometry.dispose()
    if (!merged) continue
    const mesh = new THREE.Mesh(merged, MATERIALS[kind])
    mesh.name = `${name}-${kind}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.userData.shewoDetail = true
    g.add(mesh)
  }
}

function addRoundTowerBands(parts: Part[], x: number, z: number, base: number, top: number, first = 4.8, step = 8.7): void {
  // 既有圓塔已有面磚白線；這裡只加薄的外凸環，避免再造一座塔。
  for (let y = base + first; y < top - 0.8; y += step) horizontalRing(parts, 'trim', 3.48, 0.13, x, y, z)
}

function addRDetail(parts: Part[], b: Building, base: number, top: number): void {
  // 南面臨 she-south 步道，補出照片中可讀的水平樓板邊；不碰北面的既有拱廊陽台。
  const southX0 = Math.max(b.box.x0 + 1.2, -29.4)
  const southX1 = Math.min(b.box.x1 - 0.8, 4.8)
  const southW = southX1 - southX0
  if (southW > 4) {
    for (const y of [base + 8.8, base + 17.6, base + 26.4]) {
      if (y >= top - 0.7) continue
      const x = (southX0 + southX1) / 2
      // 0.7 m 外挑平台與薄深色陰影縫，立面不再是平板。
      box(parts, 'trim', southW, 0.18, 0.7, x, y, -17.72)
      box(parts, 'dark', southW - 0.8, 0.08, 0.08, x, y - 0.13, -18.08)
    }
  }

  // 圓塔北側的層疊露台由下而上內縮，首層保持通透。
  const start = base + (b.groundH ?? 4.4)
  const step = (top - start) / Math.round((top - start) / 3.85)
  for (let level = 0; level < 7; level++) {
    const y = start + step * level
    const depth = 2.6 - level * 0.18
    const edge = b.box.x0 - depth
    box(parts, 'concrete', depth + 0.08, 0.26, 4.78, edge + depth / 2, y, -32.48)
    box(parts, 'brick', 0.19, 0.53, 4.71, edge, y + 0.32, -32.48)
    for (const h of [0.81, 1.07]) box(parts, 'metal', 0.06, 0.05, 4.67, edge, y + h, -32.48)
    for (const z of [-34.77, -33.25, -31.72, -30.18]) box(parts, 'metal', 0.06, 0.62, 0.055, edge, y + 0.79, z)
    for (const z of [-34.78, -30.18]) {
      box(parts, 'brick', depth, 0.54, 0.15, edge + depth / 2, y + 0.32, z)
      box(parts, 'metal', depth, 0.06, 0.05, edge + depth / 2, y + 1.07, z)
    }
  }
  // R 西端既有圓塔只補環帶；環帶貼在已存在的塔身，不延伸到校外。
  const towerX = b.box.x0 - 2.5
  const towerZ = (b.box.z0 + b.box.z1) / 2
  addRoundTowerBands(parts, towerX, towerZ, base, top, 5.0, 8.9)

  // addSheWoHall 已有拱廊實體牆，這裡只在其北側外皮增加薄拱圈與拱腳石，
  // 讓開間從中庭步行視角有陰影層次，讓拱圈內緣嵌回磚牆。
  const xa = -29
  const xb = 2.5
  const count = 8
  const bay = (xb - xa) / count
  const pier = 0.9
  const spring = base + 2.55
  for (let i = 0; i < count; i++) {
    const left = xa + i * bay + (i === 0 ? pier : pier / 2)
    const right = xa + (i + 1) * bay - (i === count - 1 ? 0.35 : pier / 2)
    const radius = (right - left) / 2
    if (radius <= 0.35) continue
    archRing(parts, 'trim', radius, (left + right) / 2, spring, -35.055)
    box(parts, 'brick', 0.3, 2.55, 0.22, left, base + 1.275, -35.055)
    box(parts, 'brick', 0.3, 2.55, 0.22, right, base + 1.275, -35.055)
    box(parts, 'trim', 0.42, 0.28, 0.22, left, base + 2.53, -35.055)
    box(parts, 'trim', 0.42, 0.28, 0.22, right, base + 2.53, -35.055)
  }
}

function addSDetail(parts: Part[], b: Building, base: number, top: number): void {
  const shaftBase = base + 4.8
  const shaftTop = Math.min(top - 1.2, base + 42.2)
  const shaftH = shaftTop - shaftBase
  if (shaftH <= 2) return

  // S 北西轉角的窄玻璃階梯窗：一片朝中庭，一片沿西牆回折，形成可辨識的轉角豎帶。
  const shaftY = shaftBase + shaftH / 2
  box(parts, 'glass', 1.85, shaftH, 0.16, 4.65, shaftY, -47.4)
  box(parts, 'glass', 0.16, shaftH, 1.78, 3.02, shaftY, -48.48)
  for (const x of [3.6, 5.7]) box(parts, 'trim', 0.16, shaftH + 0.18, 0.26, x, shaftY, -47.62)
  for (const z of [-49.35, -47.62]) box(parts, 'trim', 0.26, shaftH + 0.18, 0.16, 2.98, shaftY, z)
  box(parts, 'trim', 2.2, 0.22, 0.34, 4.65, shaftBase - 0.08, -47.62)
  box(parts, 'trim', 2.2, 0.22, 0.34, 4.65, shaftTop + 0.08, -47.62)

  // 中庭能看到的水平退縮平台；避開西側圓塔與既有三角磚柱。
  const platformX0 = 8.8
  const platformX1 = Math.min(b.box.x1 - 0.7, 35.2)
  const platformW = platformX1 - platformX0
  if (platformW > 5) {
    for (const y of [base + 8.7, base + 17.5, base + 26.3, base + 35.1]) {
      if (y >= top - 0.6) continue
      const x = (platformX0 + platformX1) / 2
      box(parts, 'trim', platformW, 0.18, 0.72, x, y, -47.19)
      box(parts, 'metal', platformW, 0.12, 0.12, x, y + 0.68, -46.9)
      // 低矮分段立柱，讓退台不是一條漂浮的細線。
      for (const px of [platformX0 + 0.2, x, platformX1 - 0.2]) box(parts, 'metal', 0.1, 0.68, 0.14, px, y + 0.34, -46.9)
    }
  }

  // S 西側既有圓柱樓梯塔（addCampusDetails）只補四道環帶，位置與塔身同心。
  addRoundTowerBands(parts, b.box.x0 - 0.8, -43, base, top, 4.8, 8.9)
}

function addSEDetail(parts: Part[], b: Building, base: number, top: number): void {
  // 穿堂／門廊本身已由 addSheWoHall 建立；玻璃窗從挑高門楣以上開始，完全不佔門洞。
  const y0 = base + (b.groundH ?? 10.4) + 0.65
  const y1 = Math.min(top - 1.0, base + 35.1)
  const h = y1 - y0
  if (h <= 2) return
  const y = (y0 + y1) / 2
  const east = Math.min(b.box.x1, 16.5)
  const z = -39.75
  box(parts, 'glass', 0.16, h, 1.42, east + 0.1, y, z)
  box(parts, 'brick', 0.3, h + 0.18, 0.24, east + 0.18, y, z - 0.86)
  box(parts, 'brick', 0.3, h + 0.18, 0.24, east + 0.18, y, z + 0.86)
  box(parts, 'trim', 0.46, 0.22, 1.92, east + 0.18, y0 - 0.1, z)
  box(parts, 'trim', 0.46, 0.22, 1.92, east + 0.18, y1 + 0.1, z)

  // 東面三道短平台，對應照片中的樓板退縮與窗間陰影；低處門廊保持原樣。
  for (const py of [base + 15.1, base + 23.5, base + 31.9]) {
    if (py >= top - 0.7) continue
    box(parts, 'trim', 0.86, 0.18, 10.7, east + 0.48, py, z)
    box(parts, 'metal', 0.11, 0.62, 10.7, east + 0.89, py + 0.34, z)
    for (const pz of [z - 5.2, z, z + 5.2]) box(parts, 'metal', 0.14, 0.72, 0.12, east + 0.89, py + 0.34, pz)
  }
}

function addSWDetail(parts: Part[], base: number): void {
  const cx = 3
  const cz = -55
  const outer = 7.62

  // 西側半圓裙樓的低矮曲線腰帶與五根立柱；上方既有植栽環留出完整視覺間隙。
  for (const y of [base + 1.25, base + 3.45]) westArcBand(parts, 'trim', outer, 0.16, cx, y, cz)
  for (let i = 1; i < 6; i++) {
    const a = Math.PI / 2 + (Math.PI * i) / 6
    const x = cx + outer * Math.cos(a)
    const z = cz + outer * Math.sin(a)
    cylinder(parts, 'brick', 0.2, 3.9, x, base + 1.95, z, 10)
  }
}

export function addShewoDetail(g: THREE.Group, b: Building, base: number, top: number): void {
  const parts: Part[] = []
  switch (b.id) {
    case 'R':
      addRDetail(parts, b, base, top)
      break
    case 'S':
      addSDetail(parts, b, base, top)
      break
    case 'SE':
      addSEDetail(parts, b, base, top)
      break
    case 'SW':
      addSWDetail(parts, base)
      break
    default:
      return
  }
  addMerged(g, parts, `shewo-${b.id}`)
}
