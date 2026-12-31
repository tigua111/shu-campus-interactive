import { terraceFloor } from './terraceFix'
import { entryFloor } from './eastRepairs'
import { northFloor } from './audSteps'
import { landingHeight, layout, routes, streetIndex, streetsForMap } from './managementWay'
import { audBase as audWayBase, audFloor, audOutline, audSolids } from './audWay'
import { floorAt, frontDatum, shopWalk, westEnabled } from './westWalk'
/**
 * 世新大學校園配置資料（真實座標版）。
 * 座標單位公尺：x 向東、z 向南（三維場景 -z 為北），原點約在舍我樓東南角。
 * 建築輪廓與步道取自 OpenStreetMap（© OpenStreetMap 貢獻者，ODbL），並以國土測繪中心正射影像核對；
 * 樓層數取自世新大學官網「大樓樓層資訊」。高程為依電子地圖等高線估計的近似值。
 */
import { SITE } from './site'
import type { AreaKind, BuildingStyle, P2, PathKind, SiteBuilding } from './siteTypes'
import { APPEARANCE, type RoofKind } from './appearance'
import { SURVEY_HOUSES } from './plazaSurvey'

export type { BuildingStyle, PathKind, AreaKind, RoofKind }
export type Vec2 = { x: number; z: number }

const v = (p: P2): Vec2 => ({ x: p[0], z: p[1] })

// ─── 校門區整體右轉（2026-11-03 使用者）──────────────────────────────
/**
 * 使用者 2026-11-03：「整個校門跟馬路都是歪的，山洞口的隧道應該是比較直的沒有轉彎，大門跟馬路應該全部向右轉 30 度左右」。
 * OSM 隧道本為校門→出口一直線（SITE.frontGate.dir 亦同向），但門面原本平行最近的木柵路段，與隧道斜交 36.18°，
 * 門洞直段後只好轉一個彎。改為：臨街一整區（校門廣場、新聞大樓 J、世界大樓 W、生活之窗、校門前木柵路與對面民宅、
 * 坡地高程點、林地邊界、樹冠）繞校門中心順時針（地圖上右轉）旋轉 GATE_TURN，讓門面正對直線隧道；
 * 隧道出口、宿舍、行政大樓與校區內部不動，中間山坡與較遠的木柵路以平順過渡銜接。
 * 極座標寫法 θ → θ + φ(r, α)，r 不變；φ = GATE_TURN·w，w 在 Rin(α) 內為 1、Rout(α) 外為 0（smoothstep）。
 * 只要 1 + ∂φ/∂θ > 0 就不會摺疊（數值檢查最小 0.31，見 research-notes-geo.md）。
 */
const RAW_TUNNEL = SITE.paths.find(p => p.kind === 'tunnel')!
const TURN_C: Vec2 = v(RAW_TUNNEL.pts[0])
const TURN_B: Vec2 = v(RAW_TUNNEL.pts[RAW_TUNNEL.pts.length - 1])
/** 隧道方向角（x 東、z 南的數學角） */
const TURN_TH = Math.atan2(TURN_B.z - TURN_C.z, TURN_B.x - TURN_C.x)
/** 右轉角（弧度）：原門面法線（最近 OSM 木柵路段的法向）轉到隧道方向所需角度，約 36.18° */
export const GATE_TURN = (() => {
  let best = Infinity
  let tan = { x: 1, z: 0 }
  for (const p of SITE.paths) {
    if (p.kind !== 'road') continue
    for (let i = 1; i < p.pts.length; i++) {
      const q = v(p.pts[i - 1])
      const r = v(p.pts[i])
      const vx = r.x - q.x
      const vz = r.z - q.z
      const l2 = vx * vx + vz * vz || 1
      const t = Math.max(0, Math.min(1, ((TURN_C.x - q.x) * vx + (TURN_C.z - q.z) * vz) / l2))
      const d = Math.hypot(TURN_C.x - q.x - t * vx, TURN_C.z - q.z - t * vz)
      if (d < best) {
        best = d
        const l = Math.sqrt(l2)
        tan = { x: vx / l, z: vz / l }
      }
    }
  }
  let n = { x: -tan.z, z: tan.x }
  if (n.x * Math.cos(TURN_TH) + n.z * Math.sin(TURN_TH) < 0) n = { x: -n.x, z: -n.z }
  let a = TURN_TH - Math.atan2(n.z, n.x)
  while (a > Math.PI) a -= 2 * Math.PI
  while (a < -Math.PI) a += 2 * Math.PI
  return a
})()
/** [α（度，相對隧道方向，正＝順時針往世界大樓側）, Rin, Rout]，週期分段線性 */
const TURN_KN: [number, number, number][] = [
  [-180, 78, 155],
  [-150, 78, 155], // 木柵路西段：r 78 m 內全轉，155 m 外回到原線
  [-120, 76, 135], // 新聞大樓西端（apron-J 最遠 r 72）
  [-10, 30, 70], // 隧道出口（r 72.6）與校地角點（r 74）不動；壓縮側拉長到 110° 以免摺疊
  [15, 47, 70], // 世界大樓北角（apron-W r 45、α 16）
  [28, 49, 74], // 翠谷餐廳 D1（r ≥ 76）不動
  [40, 50, 74],
  [48, 78, 155], // 世界大樓東端（r 73–76）與木柵路東段
  [180, 78, 155],
]
const TURN_MAX_R = 156
function turnProfile(al: number): [number, number] {
  let a = al
  while (a > 180) a -= 360
  while (a < -180) a += 360
  for (let i = 1; i < TURN_KN.length; i++) {
    const [a0, i0, o0] = TURN_KN[i - 1]
    const [a1, i1, o1] = TURN_KN[i]
    if (a >= a0 && a <= a1) {
      const t = (a - a0) / (a1 - a0)
      return [i0 + (i1 - i0) * t, o0 + (o1 - o0) * t]
    }
  }
  return [TURN_KN[0][1], TURN_KN[0][2]]
}
/** 極座標 (r, θ) 處的旋轉角 φ */
function turnPhi(r: number, th: number): number {
  if (r >= TURN_MAX_R) return 0
  const [ri, ro] = turnProfile(((th - TURN_TH) * 180) / Math.PI)
  const t = Math.max(0, Math.min(1, (ro - r) / (ro - ri)))
  return GATE_TURN * t * t * (3 - 2 * t)
}
/** 該點的旋轉角（弧度） */
export function gateTurnAt(p: Vec2): number {
  const dx = p.x - TURN_C.x
  const dz = p.z - TURN_C.z
  return turnPhi(Math.hypot(dx, dz), Math.atan2(dz, dx))
}
function rotAbout(p: Vec2, f: number): Vec2 {
  if (f === 0) return { x: p.x, z: p.z }
  const c = Math.cos(f)
  const s = Math.sin(f)
  const dx = p.x - TURN_C.x
  const dz = p.z - TURN_C.z
  return { x: TURN_C.x + dx * c - dz * s, z: TURN_C.z + dx * s + dz * c }
}
/** 原始座標 → 右轉後座標 */
export function gateWarp(p: Vec2): Vec2 {
  return rotAbout(p, gateTurnAt(p))
}
/** 右轉後座標 → 原始座標（θ + φ(r, θ) 對 θ 嚴格遞增，二分搜尋） */
export function gateUnwarp(p: Vec2): Vec2 {
  const dx = p.x - TURN_C.x
  const dz = p.z - TURN_C.z
  const r = Math.hypot(dx, dz)
  if (r >= TURN_MAX_R) return { x: p.x, z: p.z }
  const target = Math.atan2(dz, dx)
  let lo = target - Math.abs(GATE_TURN) - 0.01
  let hi = target + 0.01
  for (let k = 0; k < 32; k++) {
    const mid = (lo + hi) / 2
    if (mid + turnPhi(r, mid) < target) lo = mid
    else hi = mid
  }
  const th = (lo + hi) / 2
  return { x: TURN_C.x + r * Math.cos(th), z: TURN_C.z + r * Math.sin(th) }
}
/** 剛體右轉：整個輪廓依質心處的旋轉角一起轉（建物、民宅不變形） */
function rigidTurn(pts: Vec2[]): (p: Vec2) => Vec2 {
  const c = pts.reduce((s, p) => ({ x: s.x + p.x / pts.length, z: s.z + p.z / pts.length }), { x: 0, z: 0 })
  const f = gateTurnAt(c)
  return p => rotAbout(p, f)
}
/** 折線／多邊形逐點右轉；落在變形範圍內的邊先加密到 ≤ 4 m，彎曲處才會平順 */
function warpLine(pts: Vec2[], closed: boolean): Vec2[] {
  const near = (p: Vec2) => Math.hypot(p.x - TURN_C.x, p.z - TURN_C.z) < TURN_MAX_R + 10
  const out: Vec2[] = []
  const m = closed ? pts.length : pts.length - 1
  for (let i = 0; i < m; i++) {
    const a = pts[i]
    const b = pts[(i + 1) % pts.length]
    const L = Math.hypot(b.x - a.x, b.z - a.z)
    // 線段到樞紐的最近距離
    const t = Math.max(0, Math.min(1, ((TURN_C.x - a.x) * (b.x - a.x) + (TURN_C.z - a.z) * (b.z - a.z)) / (L * L || 1)))
    const k = near({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }) ? Math.max(1, Math.ceil(L / 4)) : 1
    for (let j = 0; j < k; j++) out.push(gateWarp({ x: a.x + ((b.x - a.x) * j) / k, z: a.z + ((b.z - a.z) * j) / k }))
  }
  if (!closed && pts.length) out.push(gateWarp(pts[pts.length - 1]))
  return out
}
/** OSM 折線（隧道維持校門→出口兩點直線，不加密） */
const sitePath = (p: (typeof SITE.paths)[number]): Vec2[] => (p.kind === 'tunnel' ? p.pts.map(v) : warpLine(p.pts.map(v), false))

export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
}
export interface Building extends Omit<SiteBuilding, 'poly' | 'ground'> {
  pts: Vec2[]
  /** 地面層碰撞用多邊形（無穿越通道時等於 pts） */
  ground: Vec2[][]
  c: Vec2
  box: Box
  roof: RoofKind
}
export interface Neighbor {
  /** 可移動物件 id（nb:o<osm> 或 nb:s<實測編號>） */
  id: string
  osm: number
  /** 實測補上的民宅編號（OSM 鄰房為空） */
  sid?: string
  roof?: number
  h: number
  pts: Vec2[]
  box: Box
}
export interface PathLine {
  id: string
  kind: PathKind
  w: number
  pts: Vec2[]
}
export interface Area {
  id: string
  kind: AreaKind
  pts: Vec2[]
  /** 僅供著色／樹木避讓，不列入可步行範圍（例如坡頂平台上的宿舍空地） */
  noWalk?: boolean
}

export function polyBox(pts: Vec2[]): Box {
  let x0 = Infinity
  let x1 = -Infinity
  let z0 = Infinity
  let z1 = -Infinity
  for (const p of pts) {
    x0 = Math.min(x0, p.x)
    x1 = Math.max(x1, p.x)
    z0 = Math.min(z0, p.z)
    z1 = Math.max(z1, p.z)
  }
  return { x0, x1, z0, z1 }
}

/** 多邊形面積加權質心 */
export function centroid(pts: Vec2[]): Vec2 {
  let a = 0
  let cx = 0
  let cz = 0
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j].x * pts[i].z - pts[i].x * pts[j].z
    a += f
    cx += (pts[j].x + pts[i].x) * f
    cz += (pts[j].z + pts[i].z) * f
  }
  if (Math.abs(a) < 1e-6) return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, z: pts.reduce((s, p) => s + p.z, 0) / pts.length }
  return { x: cx / (3 * a), z: cz / (3 * a) }
}

/**
 * 原始輪廓的局部修正：女一舍 OSM 輪廓北角朝坡道的凸出處即面向步道的電梯塔
 * （另以 obj:D2-lift 建模、立於下層紅磚高程），自宿舍量體移除，宿舍本體留在坡頂平台。
 */
const D2_LIFT = { x: -133.8, z: 20.2 }
/**
 * 隧道口谷道加寬（使用者 2026-10-10「進入山洞口的路太窄，把宿舍往旁邊移動一點」）：
 * 翠谷餐廳 D1、女一舍 D2（含其電梯塔、綠色頂棚鋼梯、坡頂空地）沿分界線法向往南東整體平移 7.5 m（第二次放寬：隧道口段紅磚由約 8 m 再加寬到約 10.5 m）。
 */
export const DORM_SHIFT: Vec2 = { x: 0.573 * 7.5, z: 0.821 * 7.5 }
const DORM_IDS = new Set(['D1', 'D2', 'apron-D1', 'apron-D2'])
export const shiftDorm = (p: Vec2): Vec2 => ({ x: p.x + DORM_SHIFT.x, z: p.z + DORM_SHIFT.z })
/** 建物的校門區右轉（依原始質心，整棟剛體旋轉；輪廓與地面層共用） */
const buildingTurn = (b: (typeof SITE.buildings)[number]) => rigidTurn(b.poly.map(v))
function rawPoly(b: (typeof SITE.buildings)[number]): Vec2[] {
  let raw = b.poly.map(v).map(buildingTurn(b))
  if (b.id === 'D2') raw = raw.filter(p => Math.hypot(p.x - D2_LIFT.x, p.z - D2_LIFT.z) > 3)
  if (DORM_IDS.has(b.id)) raw = raw.map(shiftDorm)
  // 2026-10-10 地面影片＋w059 空拍：大禮堂西牆其實是一直線；OSM 輪廓在 x 98–105、z −26…−4 的外凸
  // 是 2F 高的入口平台（門廊、雨遮，見 AUD_TERRACE），主體量改沿 x = 105 西牆
  if (b.id === 'A') {
    const i = raw.findIndex(p => p.x < 100)
    if (i > 0) {
      raw = raw.filter(p => p.x >= 100)
      raw.splice(i, 0, { x: 104.5, z: -4.0 })
    }
  }
  return raw
}
export const BUILDINGS: Building[] = SITE.buildings.map(b => {
  const pts = rawPoly(b)
  const ap = APPEARANCE[b.id]
  return {
    ...b,
    style: ap?.style ?? b.style,
    h: ap?.h ?? b.h,
    roof: ap?.roof ?? 'flat',
    pts,
    ground: b.ground
      ? b.ground.map(g => {
          const turn = buildingTurn(b)
          return g.map(v).map(turn).map(p => (DORM_IDS.has(b.id) ? shiftDorm(p) : p))
        })
      : [pts],
    c: centroid(pts),
    box: polyBox(pts),
  }
})
const inPoly = (p: Vec2, poly: Vec2[]): boolean => {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) c = !c
  }
  return c
}
const RAW_PATHS = SITE.paths.map(p => ({ w: p.w, pts: sitePath(p) }))
/** 離道路／步道中心線小於半寬＋0.8 m 視為壓到路面 */
const onRoad = (p: Vec2): boolean =>
  RAW_PATHS.some(pa => {
    for (let i = 1; i < pa.pts.length; i++) {
      const q = pa.pts[i - 1]
      const r = pa.pts[i]
      const vx = r.x - q.x
      const vz = r.z - q.z
      const l2 = vx * vx + vz * vz || 1
      const t = Math.max(0, Math.min(1, ((p.x - q.x) * vx + (p.z - q.z) * vz) / l2))
      if (Math.hypot(p.x - q.x - t * vx, p.z - q.z - t * vz) < pa.w / 2 + 0.8) return true
    }
    return false
  })
/**
 * 學校廣場周邊依 0052 空拍描出的民宅（plazaSurvey.ts）。
 * 空拍屋頂有透視位移，壓到 OSM 道路的角點往質心內收；仍有六成以上落在路面的房子略過。
 */
/** Sutherland–Hodgman：保留 n·(p − o) ≥ 0 的一側 */
export function clipHalf(poly: Vec2[], o: Vec2, n: Vec2): Vec2[] {
  const f = (p: Vec2) => n.x * (p.x - o.x) + n.z * (p.z - o.z)
  const out: Vec2[] = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const fa = f(a)
    const fb = f(b)
    if (fa >= 0) out.push(a)
    if (fa >= 0 !== fb >= 0) {
      const t = fa / (fa - fb)
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
    }
  }
  return out
}
/** 八風舞台淨空：OSM shelter 中心，民宅輪廓離中心至少 STAGE_CLEAR m（舞台橢圓頂半長軸 6.3 m＋簷外 0.7 m） */
const STAGE_C = v(SITE.stage.center)
const STAGE_CLEAR = 7
const SURVEYED: Neighbor[] = SURVEY_HOUSES.flatMap(h => {
  let pts = h.poly.map(v)
  {
    // 實測民宅為無人機透視對位，相對 OSM 舞台偏約 (−3.5, −6.5) m，SE2 北緣因此切進舞台：沿舞台→民宅方向切掉淨空內的部分
    const c = centroid(pts)
    const l = Math.hypot(c.x - STAGE_C.x, c.z - STAGE_C.z) || 1
    const n = { x: (c.x - STAGE_C.x) / l, z: (c.z - STAGE_C.z) / l }
    if (pts.some(p => (p.x - STAGE_C.x) * n.x + (p.z - STAGE_C.z) * n.z < STAGE_CLEAR) && l < 30)
      pts = clipHalf(pts, { x: STAGE_C.x + n.x * STAGE_CLEAR, z: STAGE_C.z + n.z * STAGE_CLEAR }, n)
  }
  // 與道路相交者，沿路緣切開，保留原質心那一側
  for (const pa of RAW_PATHS) {
    for (let i = 1; i < pa.pts.length; i++) {
      if (pts.length < 3) break
      const q = pa.pts[i - 1]
      const r = pa.pts[i]
      const l = Math.hypot(r.x - q.x, r.z - q.z) || 1
      const d = { x: (r.x - q.x) / l, z: (r.z - q.z) / l }
      let n = { x: -d.z, z: d.x }
      const half = pa.w / 2 + 0.8
      // 只處理在此路段範圍內有交疊的情形
      const along = pts.map(p => (p.x - q.x) * d.x + (p.z - q.z) * d.z)
      if (Math.max(...along) < -half || Math.min(...along) > l + half) continue
      const side = pts.map(p => (p.x - q.x) * n.x + (p.z - q.z) * n.z)
      if (Math.min(...side) > half || Math.max(...side) < -half) continue
      const c = centroid(pts)
      if ((c.x - q.x) * n.x + (c.z - q.z) * n.z < 0) n = { x: -n.x, z: -n.z }
      pts = clipHalf(pts, { x: q.x + n.x * half, z: q.z + n.z * half }, n)
    }
  }
  if (pts.length < 3) return []
  const box = polyBox(pts)
  let tot = 0
  let bad = 0
  for (let x = box.x0; x <= box.x1; x += 1)
    for (let z = box.z0; z <= box.z1; z += 1) {
      const q = { x, z }
      if (!inPoly(q, pts)) continue
      tot++
      if (onRoad(q)) bad++
    }
  if (!tot || bad / tot > 0.6) return []
  return [{ id: `nb:s${h.id}`, osm: 0, sid: h.id, roof: h.roof, h: h.h, pts, box }]
})
export const NEIGHBORS: Neighbor[] = [
  // OSM 鄰房中與實測民宅重疊者以實測為準
  ...SITE.neighbors
    .map((n, i) => {
      const raw = n.poly.map(v)
      const pts = raw.map(rigidTurn(raw))
      return { id: `nb:o${n.osm || 'i' + i}`, osm: n.osm, h: n.h, pts, box: polyBox(pts) }
    })
    .filter(n => !SURVEYED.some(s => inPoly(centroid(n.pts), s.pts) || n.pts.some(p => inPoly(p, s.pts)) || s.pts.some(p => inPoly(p, n.pts))))
    // 國土測繪電子地圖把八風舞台本身登記成建物（−113，6.4 m 方塊），會與舞台模型重疊：剔除舞台淨空內的鄰房
    .filter(n => Math.hypot(centroid(n.pts).x - STAGE_C.x, centroid(n.pts).z - STAGE_C.z) > STAGE_CLEAR)
    // 國土測繪把校門正對面的公車候車亭（圓頂亭＋候車廊）登記成建物（−76，被擠成 9.6 m 米色樓）：改由 gateFront.ts 程序模型呈現（14535–14562、14735–14740）
    .filter(n => n.osm !== -76),
  ...SURVEYED,
]
export const PATHS: PathLine[] = SITE.paths.map(p => ({ id: p.id, kind: p.kind, w: p.w, pts: sitePath(p) }))
export const streets = layout(PATHS)
export const managementRoutes = routes(streets)
export const streetLift = streetIndex(westEnabled ? streets : [])
if (westEnabled) PATHS.push(...streetsForMap(streets))
export const AREAS: Area[] = SITE.areas.map(a => ({ id: a.id, kind: a.kind, pts: DORM_IDS.has(a.id) ? a.poly.map(v).map(shiftDorm) : warpLine(a.poly.map(v), true) }))
if (westEnabled) {
  AREAS.push({ id: 'aud-way', kind: 'plaza', pts: audOutline.map(([x,z]) => ({x,z})) })
  const hall = BUILDINGS.find(b => b.id === 'A')!
  for (const [x,z,x1,z1] of audSolids) hall.ground.push([{x,z},{x:x1,z},{x:x1,z:z1},{x,z:z1}])
}
// 大禮堂西牆前（截水溝以東）：花台、SHU 字、樓梯腳與廣場通道的紅灰磚鋪面
AREAS.push({ id: 'aud-front', kind: 'plaza', pts: [{ x: 96.6, z: -50 }, { x: 104.6, z: -50 }, { x: 104.6, z: -4 }, { x: 96.6, z: -4 }] })
// 大禮堂北側步道與 aud-apron 缺角之間有約 4 cm 細縫（隧道拉直後主動線取樣點恰落在縫上）：步道加寬 0.4 m 補平
for (const p of PATHS) if (p.id === 'aud-north') p.w = Math.max(p.w, 4.4)
/** OSM 世新大學校地範圍（relation 4054406，多塊：主谷地、前校門 J/W、管院 M/OM） */
export const CAMPUS: Vec2[][] = (SITE.campus ?? []).map(c => warpLine(c.map(v), true))
export const FOREST: Vec2[][] = SITE.forest.map(f => warpLine(f.map(v), true))
export const BOUNDS = SITE.bounds
export const ORIGIN = SITE.origin

export const TUNNEL = PATHS.find(p => p.kind === 'tunnel')!
/**
 * 前校門立面法線（指向門內）：門面仍平行木柵路與 J、W 臨街面（14536–14570 街景），
 * 2026-11-03 起整個臨街區右轉 GATE_TURN 後，門面正對直線隧道 → 法線＝隧道方向。
 */
export const GATE_NORMAL: Vec2 = { x: Math.cos(TURN_TH), z: Math.sin(TURN_TH) }
/**
 * 隧道（2026-11-03 使用者街景 192836／192842／192846／193424）：洞內筆直、出口與隧道垂直；
 * 由校門外看進去消失點偏右、左牆一路可見 → 隧道與門面斜交（OSM 隧道線與門面法線約 39°）。
 * 故改為：門體內直段（深 TUNNEL_GATE_D，垂直門面）→ 門體背面起一條直線到原出口。
 * 斷面依洞內照片：淨寬 4.6 m、直牆 3.0 m、半圓拱頂（頂高 5.3 m）；步行寬度扣掉身體半徑。
 */
export const TUNNEL_GATE_D = 5.5
/** 校門拱洞半寬（gateFront.ts FRONT_GATE.ho 同值） */
export const GATE_OPEN_HALF = 2.2
export const TUNNEL_HALF = 2.3
export const TUNNEL_SPRING = 3.0
/** 隧道本體座標框：o＝門體背面上的軸線起點、n＝沿隧道往出口、u＝往右（東側）；len＝到出口長度；
 * skew＝與門面法線夾角；左牆在門體背面與拱洞西側牆面齊平（街景 192836 左牆連續），右側由門體背牆收邊 */
export const TUNNEL_AXIS: StairFrame & { len: number; skew: number; uc: number } = (() => {
  const a = TUNNEL.pts[0]
  const b = TUNNEL.pts[TUNNEL.pts.length - 1]
  const n = GATE_NORMAL
  const gu = { x: -n.z, z: n.x }
  let uc = 0.75
  let t = n
  let len = 1
  for (let k = 0; k < 4; k++) {
    const o = { x: a.x + n.x * TUNNEL_GATE_D + gu.x * uc, z: a.z + n.z * TUNNEL_GATE_D + gu.z * uc }
    len = Math.hypot(b.x - o.x, b.z - o.z)
    t = { x: (b.x - o.x) / len, z: (b.z - o.z) / len }
    const cos = t.x * n.x + t.z * n.z
    uc = TUNNEL_HALF / cos - GATE_OPEN_HALF
  }
  const o = { x: a.x + n.x * TUNNEL_GATE_D + gu.x * uc, z: a.z + n.z * TUNNEL_GATE_D + gu.z * uc }
  const skew = Math.atan2(t.x * gu.x + t.z * gu.z, t.x * n.x + t.z * n.z)
  return { o, u: { x: -t.z, z: t.x }, n: t, len, skew, uc }
})()
{
  const a = TUNNEL.pts[0]
  const b = TUNNEL.pts[TUNNEL.pts.length - 1]
  TUNNEL.pts.splice(0, TUNNEL.pts.length, { ...a }, { ...TUNNEL_AXIS.o }, { ...b })
  TUNNEL.w = 2 * (TUNNEL_HALF - 0.35)
}
export const TRACK = { x: SITE.track.center[0], z: SITE.track.center[1], rot: SITE.track.rot, len: SITE.track.len, w: SITE.track.w, lane: SITE.track.lane }
export const STAGE = { x: SITE.stage.center[0], z: SITE.stage.center[1], r: SITE.stage.r }
export const BACK_GATE = { x: SITE.backGate.center[0], z: SITE.backGate.center[1], dir: v(SITE.backGate.dir) }
export const FRONT_GATE = { x: SITE.frontGate.center[0], z: SITE.frontGate.center[1], dir: v(SITE.frontGate.dir) }

/** 主動線：前校門 → 隧道 → 八方廣場 → 舍我樓 → 學校廣場 → 大禮堂北側 → 操場 → 傳播大廈 C 棟 */
export const ROUTE: Vec2[] = (() => {
  const raw = SITE.route.map(v).map(gateWarp)
  const a = TUNNEL.pts[0]
  const b = TUNNEL.pts[TUNNEL.pts.length - 1]
  // 原路線：街口 → 斜向進門 → 隧道直線 → 出口；改為在木柵路上正對校門，沿隧道折線前進
  const iExit = raw.findIndex(p => Math.hypot(p.x - b.x, p.z - b.z) < 1)
  const n = GATE_NORMAL
  const head = [
    { x: a.x - n.x * 13, z: a.z - n.z * 13 },
    { x: a.x - n.x * 6, z: a.z - n.z * 6 },
  ]
  const out = [...head, ...TUNNEL.pts.map(p => ({ ...p })), ...raw.slice(iExit + 1)]
  // 沿用廣場白色箭頭的路線，從西牆轉至北側通道。
  const iAud = out.findIndex(p => Math.abs(p.x - 103) < 1.5 && Math.abs(p.z + 51.5) < 1.5)
  if (iAud > 0) out.splice(iAud, 0, { x: 96.5, z: -40.6 }, { x: 102.3, z: -40.6 }, { x: 102.3, z: -48.6 })
  if (westEnabled) {
    // The hall's restored stair plinth occupies the previous -51.5 m line.
    for (const p of out) if (p.x>=103 && p.x<=138 && Math.abs(p.z+51.5)<.1) {
      p.z=-49
      if (p.x===138) p.x=141
    }
    const east = out.findIndex(p => p.x > shopWalk[shopWalk.length - 1].x && p.z < 0)
    out.splice(4, east - 4, ...shopWalk)
  }
  return out
})()
/** 起點：木柵路上正對校門；look 是門洞中心（校門面向偏東約 12.6°，不能假設正北） */
export const START: { pos: Vec2; yaw: number; look: Vec2 } = (() => {
  const p = ROUTE[0]
  const q = ROUTE[2]
  return { pos: { ...p }, yaw: Math.atan2(-(q.x - p.x), -(q.z - p.z)), look: { ...q } }
})()
/** 傳播大廈東側入口（終點判定） */
export const DESTINATION: Vec2 = { ...ROUTE[ROUTE.length - 1] }

export function buildingById(id: string): Building {
  const b = BUILDINGS.find(x => x.id === id)
  if (!b) throw new Error(`unknown building ${id}`)
  return b
}

// ─── 地面高程 ─────────────────────────────────────────
/** 高程控制點跟著校門區一起右轉（街面、J／W 基地與山坡高差不變） */
const ELEV: [number, number, number][] = SITE.elev.map(e => {
  const q = gateWarp({ x: e[0], z: e[1] })
  return [q.x, q.z, e[2]]
})
/** 依控制點反距離加權插值的原始高程 */
function rawHeight(x: number, z: number): number {
  let ws = 0
  let hs = 0
  for (let i = 0; i < ELEV.length; i++) {
    const e = ELEV[i]
    const dx = x - e[0]
    const dz = z - e[1]
    const d2 = dx * dx + dz * dz
    if (d2 < 0.01) return e[2]
    const w = 1 / Math.pow(d2 + 4, 1.4)
    ws += w
    hs += w * e[2]
  }
  return hs / ws
}

/** 點到多邊形邊界的距離（內部回傳 0） */
function polyDist(x: number, z: number, pts: Vec2[]): number {
  let inside = false
  let best = Infinity
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j]
    const b = pts[i]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    best = Math.min(best, Math.hypot(x - a.x - dx * t, z - a.z - dz * t))
  }
  return inside ? 0 : best
}

/** 操場（跑道＋網球場）為平整場地：範圍內固定高程，外圍 10 公尺平順銜接 */
const SPORTS = AREAS.find(a => a.kind === 'sports')
const SPORTS_BOX = SPORTS ? polyBox(SPORTS.pts) : null
const SPORTS_Y = rawHeight(SITE.track.center[0], SITE.track.center[1])
const FLAT_MARGIN = 10

// ─── 隧道出口 → 行政大樓：上下兩層（Google 街景 2026-10-05 使用者截圖）─────────
// 下層：沿 ramp-1 的粉紅磚步道，北側為行政大樓下層的商店街（店面牆即分界線）；
// 上層：分界線以北、行政大樓東南面前的灰色格紋磚坡道（ramp-2），由隧道口較陡地升上行政大樓入口。
// 以 ramp-1 中心線為基準：s＝沿線距離，o＝往北（行政大樓側）的偏移。
const SPLIT_LINE: Vec2[] = (SITE.paths.find(p => p.id === 'ramp-1')?.pts ?? []).map(v)
export const SPLIT_EDGE = 2.8
const SPLIT_SEG = SPLIT_LINE.slice(1).map((b, i) => {
  const a = SPLIT_LINE[i]
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { a, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len }
})
export const SPLIT_LEN = SPLIT_SEG.reduce((t, g) => t + g.len, 0)
const SPLIT_BOX = SPLIT_LINE.length
  ? {
      x0: Math.min(...SPLIT_LINE.map(p => p.x)) - 26,
      x1: Math.max(...SPLIT_LINE.map(p => p.x)) + 26,
      z0: Math.min(...SPLIT_LINE.map(p => p.z)) - 26,
      z1: Math.max(...SPLIT_LINE.map(p => p.z)) + 26,
    }
  : null
const LOWER_PROFILE: [number, number][] = [
  [0, 16],
  [45, 18.2],
  [SPLIT_LEN, 22.3],
]
/** 二樓平台高程（海拔）：使用者 2026-10-09 指正「斜坡上去後會到二樓」 */
export const DECK_H = 25.9
const UPPER_PROFILE: [number, number][] = [
  [0, 16],
  [10, 16.6],
  [30, 21.0],
  [45, 22.6],
  [60, 24.4],
  [SPLIT_LEN, DECK_H],
]
function profileAt(pr: [number, number][], s: number): number {
  if (s <= pr[0][0]) return pr[0][1]
  for (let i = 1; i < pr.length; i++)
    if (s <= pr[i][0]) {
      const t = (s - pr[i - 1][0]) / (pr[i][0] - pr[i - 1][0] || 1)
      return pr[i - 1][1] + (pr[i][1] - pr[i - 1][1]) * t
    }
  return pr[pr.length - 1][1]
}
/** 上下兩層高差（公尺）：分界線上的擋土牆／店面高度 */
export function splitDelta(s: number): number {
  return profileAt(UPPER_PROFILE, s) - profileAt(LOWER_PROFILE, s)
}
/** 把點投影到 ramp-1 中心線：s 沿線距離、o 往北（左側）偏移 */
export function splitProject(x: number, z: number): { s: number; o: number; d: number } {
  let best = { s: 0, o: 0, d: Infinity }
  let acc = 0
  for (const g of SPLIT_SEG) {
    const rx = x - g.a.x
    const rz = z - g.a.z
    const t = Math.max(0, Math.min(g.len, rx * g.dx + rz * g.dz))
    const px = g.a.x + g.dx * t
    const pz = g.a.z + g.dz * t
    const d = Math.hypot(x - px, z - pz)
    if (d < best.d) {
      // 行進方向（dx,dz）的左側為北（z 向南、x 向東時，左法向 = (dz, -dx)）
      const o = rx * g.dz - rz * g.dx
      best = { s: acc + rx * g.dx + rz * g.dz, o, d }
    }
    acc += g.len
  }
  return best
}
/** 分界線上一點（s, 偏移 o）的平面座標 */
export function splitPoint(s: number, o: number): Vec2 {
  let acc = 0
  for (const g of SPLIT_SEG) {
    if (s <= acc + g.len || g === SPLIT_SEG[SPLIT_SEG.length - 1]) {
      const t = s - acc
      return { x: g.a.x + g.dx * t + g.dz * o, z: g.a.z + g.dz * t - g.dx * o }
    }
    acc += g.len
  }
  return { x: 0, z: 0 }
}
function lerpTable(tb: [number, number][], s: number): number {
  return profileAt(tb, s)
}
/**
 * 下層紅磚坡道南緣（o，負值＝往女一舍側）。DJI_0043 俯拍（2026-10-09）：隧道口端紅磚鋪滿谷底約 9–10 m、
 * 中段約 7.5 m、女一舍電梯塔處讓出塔位約 6 m，往言論廣場端呈扇形放寬。
 */
const LOWER_SOUTH: [number, number][] = [
  // 2026-10-10 加寬：宿舍南移 5 m 後，隧道口段由 4.6–5.6 m 放寬到 6.5–8 m、電梯塔處（塔北面 o≈-8.3）由 3.3 m 放寬到 8.3 m
  // 2026-10-10 第二次加寬（宿舍南移 7.5 m）：隧道口段 10.5 m、電梯塔北面 o≈-10.8
  [0, -8.0],
  [4, -10.5],
  [24, -10.5],
  [30, -11.7], // 女一舍綠色鋼梯梯腳（s≈29、o≈-13）落在紅磚邊
  [40, -10.9],
  [52, -10.8],
  [64, -10.5],
  [SPLIT_LEN, -10.5],
]
export function lowerSouth(s: number): number {
  return lerpTable(LOWER_SOUTH, s)
}
/** 上層灰磚平台起點（s）：之前紅磚鋪滿至分界牆以北 */
export const UPPER_START = 9
/** 上層平台未開始處，下層紅磚往北延伸到的偏移 */
export const LOWER_NORTH_OPEN = SPLIT_EDGE + 3.5
/** 上層灰磚平台北緣（o）：約 6 m → 電梯塔對面最窄約 5 m → 行政大樓段放寬至大樓東南面 */
const UPPER_NORTH: [number, number][] = [
  [UPPER_START, SPLIT_EDGE + 5.5],
  [30, SPLIT_EDGE + 5.5],
  [40, SPLIT_EDGE + 5.0],
  [50, SPLIT_EDGE + 9.5],
  [56, SPLIT_EDGE + 12.7],
  [SPLIT_LEN, SPLIT_EDGE + 12.7],
]
export function upperNorth(s: number): number {
  return lerpTable(UPPER_NORTH, s)
}
function splitHeight(x: number, z: number, h: number): number {
  if (!SPLIT_BOX || x < SPLIT_BOX.x0 || x > SPLIT_BOX.x1 || z < SPLIT_BOX.z0 || z > SPLIT_BOX.z1) return h
  const { s, o } = splitProject(x, z)
  if (s < -4 || s > SPLIT_LEN + 12) return h
  // 沿線兩端淡出：隧道口前 4 m、廣場端後 12 m
  const ws = s < 0 ? 1 + s / 4 : s > SPLIT_LEN ? 1 - (s - SPLIT_LEN) / 12 : 1
  let target: number
  let wo: number
  if (o >= SPLIT_EDGE) {
    if (s > SPLIT_LEN) {
      // 上層坡道終點以外：二樓平台另由 DECK_2F 覆寫，平台前方即一樓廣場（與下層終點同高）
      target = profileAt(LOWER_PROFILE, SPLIT_LEN)
    } else target = profileAt(UPPER_PROFILE, s)
    wo = o <= SPLIT_EDGE + 13 ? 1 : 1 - smoothstep(SPLIT_EDGE + 13, SPLIT_EDGE + 22, o)
  } else {
    target = profileAt(LOWER_PROFILE, s)
    const so = Math.min(-7, lowerSouth(Math.max(0, Math.min(SPLIT_LEN, s))) - 1.5)
    wo = o >= so ? 1 : 1 - smoothstep(-so, -so + 8, -o)
  }
  const w = Math.max(0, Math.min(1, ws * wo))
  return h * (1 - w) + target * w
}

// 上層坡道（ramp-2）南緣不可跨過分界線，否則鋪面會垂掛到下層
for (const p of PATHS) {
  if (p.id !== 'ramp-2') continue
  const need = SPLIT_EDGE + p.w / 2 + 0.3
  // DJI_0043：隧道口前全為紅磚，灰磚平台自 UPPER_START 才開始 → 坡道起點之前的頂點捨去
  const kept = p.pts.filter(q => splitProject(q.x, q.z).s >= UPPER_START + 1)
  p.pts = [splitPoint(UPPER_START + 0.4, need), ...kept].map(q => {
    const { s, o } = splitProject(q.x, q.z)
    if (s > SPLIT_LEN || o >= need) return q
    return splitPoint(s, need)
  })
}

// 上下兩層整片鋪面：列入可步行區域（也讓樹木避開、小地圖顯示）
if (SPLIT_LINE.length) {
  const lower: Vec2[] = []
  const back: Vec2[] = []
  for (let s = 0.3; s <= SPLIT_LEN + 1e-6; s += 1) {
    lower.push(splitPoint(s, lowerSouth(s)))
    back.push(splitPoint(s, s < UPPER_START ? LOWER_NORTH_OPEN : SPLIT_EDGE - 0.05))
  }
  lower.push(splitPoint(SPLIT_LEN, lowerSouth(SPLIT_LEN)))
  back.push(splitPoint(SPLIT_LEN, SPLIT_EDGE - 0.05))
  // 上層起點的轉角
  const k = back.findIndex((_, i) => 0.3 + i >= UPPER_START)
  if (k > 0) back.splice(k, 0, splitPoint(UPPER_START, LOWER_NORTH_OPEN), splitPoint(UPPER_START, SPLIT_EDGE - 0.05))
  AREAS.push({ id: 'tx-lower', kind: 'plaza', pts: [...lower, ...back.reverse()] })
  const up: Vec2[] = []
  const upBack: Vec2[] = []
  for (let s = UPPER_START; s <= SPLIT_LEN + 1e-6; s += 1) {
    up.push(splitPoint(s, SPLIT_EDGE + 0.05))
    upBack.push(splitPoint(s, upperNorth(s)))
  }
  up.push(splitPoint(SPLIT_LEN, SPLIT_EDGE + 0.05))
  upBack.push(splitPoint(SPLIT_LEN, upperNorth(SPLIT_LEN)))
  AREAS.push({ id: 'tx-upper', kind: 'plaza', pts: [...up, ...upBack.reverse()] })
}

// ─── 二樓平台（使用者 2026-10-09 藍框 DJI_0037_108＋NLSC 正射 deck_raw.jpg）─────────
// 行政大樓前灰磚坡道（上層）爬上去是二樓平台：行政大樓東段前 → 橘褐色電梯塔 → 粉紅磚一層小樓（屋頂即平台）
// → 通識大樓前 → 圓環。平台前緣下方為商店／小樓店面，一樓紅磚言論廣場在其前方；圓環南側扇形階梯下到一樓。
/** 行政大樓東南面（A0 → 東端 A1）座標系：t 沿牆、off 往東南 */
const ADM_A0: Vec2 = { x: -138.7, z: 4.1 }
const ADM_A1: Vec2 = { x: -106.2, z: -18.7 }
const ADM_LEN = Math.hypot(ADM_A1.x - ADM_A0.x, ADM_A1.z - ADM_A0.z)
export const ADM_DIR: Vec2 = { x: (ADM_A1.x - ADM_A0.x) / ADM_LEN, z: (ADM_A1.z - ADM_A0.z) / ADM_LEN }
export function admFace(t: number, off: number): Vec2 {
  return { x: ADM_A0.x + ADM_DIR.x * t - ADM_DIR.z * off, z: ADM_A0.z + ADM_DIR.z * t + ADM_DIR.x * off }
}
/** 圓環：圓心（正射灰色半環雨棚），lx 沿通識大樓東南面、lz 朝東南；r0 平台半徑、r1 扇形階梯外緣 */
export const ROTUNDA = { x: -84, z: -32, yaw: Math.atan2(0.492, 0.87), r0: 7.2, r1: 13.2 }
export function rotundaWorld(lx: number, lz: number): Vec2 {
  const c = Math.cos(ROTUNDA.yaw)
  const s = Math.sin(ROTUNDA.yaw)
  return { x: ROTUNDA.x + lx * c + lz * s, z: ROTUNDA.z - lx * s + lz * c }
}
export function rotundaLocal(x: number, z: number): { lx: number; lz: number } {
  const c = Math.cos(ROTUNDA.yaw)
  const s = Math.sin(ROTUNDA.yaw)
  const dx = x - ROTUNDA.x
  const dz = z - ROTUNDA.z
  return { lx: dx * c - dz * s, lz: dx * s + dz * c }
}
/** 電梯塔（紅色角錐屋頂、四層）：塔身一半在平台前緣內，一樓門朝廣場、二樓門朝平台 */
export const DECK_LIFT = { ...admFace(40.4, 8.05), w: 4 }
/** 平台前緣（由上層坡道終點往東）：商店街 → 電梯塔 → 粉紅磚小樓 → 圓環西端 */
export const DECK_FRONT: Vec2[] = SPLIT_LINE.length
  ? [
      splitPoint(SPLIT_LEN, SPLIT_EDGE),
      admFace(38.4, 10.05),
      admFace(42.4, 10.05),
      admFace(42.4, 8.6),
      admFace(50.2, 8.6),
      admFace(50.2, 0.35),
      rotundaWorld(-ROTUNDA.r1, 0),
    ]
  : []
/** 圓環東端到通識大樓外牆的擋土牆 */
export const DECK_EAST: Vec2[] = [rotundaWorld(ROTUNDA.r1, 0), rotundaWorld(ROTUNDA.r1, -7.7)]
const G_SW: Vec2 = { x: -103.2, z: -28.9 }
const ADM_TIP: Vec2 = { x: -106.3, z: -18.7 }
export const DECK_2F: Vec2[] = SPLIT_LINE.length
  ? [...DECK_FRONT, ...DECK_EAST, G_SW, ADM_TIP, splitPoint(SPLIT_LEN, upperNorth(SPLIT_LEN))]
  : []
const DECK_BOX = boxOfPts(DECK_2F)
function boxOfPts(pts: Vec2[]) {
  return pts.length
    ? { x0: Math.min(...pts.map(p => p.x)), x1: Math.max(...pts.map(p => p.x)), z0: Math.min(...pts.map(p => p.z)), z1: Math.max(...pts.map(p => p.z)) }
    : { x0: 0, x1: -1, z0: 0, z1: -1 }
}
function inPolyXZ(x: number, z: number, pts: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j]
    const b = pts[i]
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}
export function insideDeck(x: number, z: number): boolean {
  if (x < DECK_BOX.x0 || x > DECK_BOX.x1 || z < DECK_BOX.z0 || z > DECK_BOX.z1) return false
  return inPolyXZ(x, z, DECK_2F)
}
/** 二樓平台／圓環覆寫後的步行高程（b＝一樓地形高程） */
function deckHeight(x: number, z: number, b: number): number {
  if (insideDeck(x, z)) return DECK_H
  const { lx, lz } = rotundaLocal(x, z)
  if (lz < 0 || Math.abs(lx) > ROTUNDA.r1 || lz > ROTUNDA.r1) return b
  const r = Math.hypot(lx, lz)
  if (r <= ROTUNDA.r0) return DECK_H
  if (r >= ROTUNDA.r1 || b >= DECK_H) return b
  // 扇形階梯：步行以斜面近似（畫面上為 17 階）
  return DECK_H + (b - DECK_H) * ((r - ROTUNDA.r0) / (ROTUNDA.r1 - ROTUNDA.r0))
}
/** 平台後方：行政大樓東北面與通識大樓西面之間往圖書館的樓梯（自平台高程起，不低於平台） */
const DECK_REAR: Vec2[] = [ADM_TIP, { x: -117.7, z: -34.6 }, { x: -109.3, z: -39.6 }, G_SW]
function deckRearHeight(x: number, z: number, h: number): number {
  if (h >= DECK_H || x < -119 || x > -102 || z < -41 || z > -17) return h
  if (!inPolyXZ(x, z, DECK_REAR)) return h
  const dx = G_SW.x - ADM_TIP.x
  const dz = G_SW.z - ADM_TIP.z
  const L2 = dx * dx + dz * dz
  const u = Math.max(0, Math.min(1, ((x - ADM_TIP.x) * dx + (z - ADM_TIP.z) * dz) / L2))
  const d = Math.hypot(x - ADM_TIP.x - dx * u, z - ADM_TIP.z - dz * u)
  const w = 1 - smoothstep(8, 13, d)
  return h + (DECK_H - h) * w
}
if (DECK_2F.length) {
  AREAS.push({ id: 'deck-2f', kind: 'plaza', pts: DECK_2F })
  const fan: Vec2[] = []
  for (let i = 0; i <= 24; i++) {
    const a = (Math.PI * i) / 24
    fan.push(rotundaWorld(-ROTUNDA.r1 * Math.cos(a), ROTUNDA.r1 * Math.sin(a)))
  }
  AREAS.push({ id: 'rotunda-fan', kind: 'plaza', pts: fan })
}

// ─── 宿舍山坡（使用者 2026-10-09「宿舍往後走那片山沒做好」；DJI_0043_000–012 空拍）──────
// 紅磚坡道南緣外即是陡峭林坡：坡腳灰色矮牆＋綠籬，往南數公尺內陡升約 10 m 到坡頂平台；
// 女一舍 D2、男二舍 D3 與玻璃頂走廊蓋在平台上。坡腳過坡道終點後沿八方廣場南緣到扇形廣場東端，
// 平台東端在施工中的 B 西側以擋土牆切坡收邊（照片左下鷹架所在的凹地維持廣場高程）。
// 平台不開放步行（實景由宿舍樓梯／電梯塔上下），避免玩家一步登上 10 m 高的平台。
/** 坡腳離紅磚南緣的距離（矮牆＋綠籬） */
export const BANK_TOE_GAP = 1.4
/** 東端切坡（B 西牆前擋土牆）的 x 範圍 */
export const BANK_CUT_X0 = -74.8
export const BANK_CUT_X1 = -72.6
/** 擋土牆南端（再往南切坡逐漸放緩） */
export const BANK_CUT_Z = 34
export const BANK_TOE: Vec2[] = []
if (SPLIT_LINE.length) {
  for (let s = 0; s < SPLIT_LEN; s += 2) BANK_TOE.push(splitPoint(s, lowerSouth(s) - BANK_TOE_GAP))
  BANK_TOE.push(splitPoint(SPLIT_LEN, lowerSouth(SPLIT_LEN) - BANK_TOE_GAP))
  // 八方廣場南緣（扇形廣場東端花台前止）
  BANK_TOE.push({ x: -97.1, z: 2.0 }, { x: -84.4, z: 1.9 }, { x: -76.2, z: 1.4 })
}
const BANK_SEG = BANK_TOE.slice(1).map((b, i) => {
  const a = BANK_TOE[i]
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
  return { a, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len }
})
const BANK_ACC: number[] = []
BANK_SEG.reduce((t, g) => (BANK_ACC.push(t), t + g.len), 0)
export const BANK_LEN = BANK_SEG.reduce((t, g) => t + g.len, 0)
/** 坡頂平台高程（海拔，沿坡腳弧長）：約高出紅磚坡道 10 m，男二舍一帶再高約 1 m */
const BANK_TOP: [number, number][] = [
  [0, 22],
  [10, 25],
  [25, 27.5],
  [45, 28.6],
  [62, 30.6],
  [78, 32.4],
  [95, 33],
  [200, 33],
]
/** 坡面水平寬度：電梯塔一帶最陡（擋土牆＋植栽），往兩端放緩 */
const BANK_WIDTH: [number, number][] = [
  [0, 6.5],
  [30, 7],
  [42, 5.5],
  [58, 5.5],
  [72, 7.5],
  [200, 8],
]
const BANK_BOX = { x0: -195, x1: -60, z0: -15, z1: 125 }
/** 點相對坡腳：t 沿坡腳弧長、d 往坡內（南側）距離（負值＝坡道側）、u0 起點前的距離（負值） */
export function bankProject(x: number, z: number): { t: number; d: number; u0: number } {
  let best = { t: 0, d: -Infinity, u0: 0 }
  let bd = Infinity
  for (let i = 0; i < BANK_SEG.length; i++) {
    const g = BANK_SEG[i]
    const rx = x - g.a.x
    const rz = z - g.a.z
    const u = rx * g.dx + rz * g.dz
    const tc = Math.max(0, Math.min(g.len, u))
    const dist = Math.hypot(rx - g.dx * tc, rz - g.dz * tc)
    if (dist < bd) {
      bd = dist
      const o = rx * g.dz - rz * g.dx // 正值＝北（坡道側）
      best = { t: BANK_ACC[i] + tc, d: o <= 0 ? dist : -dist, u0: i === 0 ? Math.min(0, u) : 0 }
    }
  }
  return best
}
/** 坡頂平台高程（不含坡面漸變） */
export function bankTop(t: number): number {
  return profileAt(BANK_TOP, t)
}
/** 坡面權重 0（坡腳以外）→ 1（平台） */
export function bankWeight(x: number, z: number): number {
  if (!BANK_SEG.length || x < BANK_BOX.x0 || x > BANK_BOX.x1 || z < BANK_BOX.z0 || z > BANK_BOX.z1) return 0
  const { t, d, u0 } = bankProject(x, z)
  if (d <= 0) return 0
  let w = smoothstep(0, profileAt(BANK_WIDTH, t), d) * (1 - smoothstep(45, 80, d))
  // 東端：男二舍以北為 B 西牆前的垂直擋土牆；男二舍以南改為往東下降的自然坡（不在廣電大樓西側形成高牆）
  w *= 1 - smoothstep(BANK_CUT_X0 - Math.max(0, z - BANK_CUT_Z) * 1.2, BANK_CUT_X1, x)
  if (u0 < 0) w *= smoothstep(-6, 0, u0)
  return w
}
function bankHeight(x: number, z: number, h: number): number {
  const w = bankWeight(x, z)
  if (w <= 0) return h
  const P = bankTop(bankProject(x, z).t)
  return P > h ? h + (P - h) * w : h
}
for (const a of AREAS) {
  // 坡頂宿舍空地：著色與樹木避讓仍用，但不可步行
  if (a.id === 'apron-D1' || a.id === 'apron-D2' || a.id === 'apron-D3') a.noWalk = true
  // B 空地西緣退到切坡擋土牆外，凹地留在廣場高程
  if (a.id === 'apron-B') a.pts = a.pts.map(p => (p.x < BANK_CUT_X1 + 0.1 ? { x: BANK_CUT_X1 + 0.1, z: p.z } : p))
}

/** 一樓地形高程（不含二樓平台與圓環階梯；地形網格用） */
export function terrainBaseHeight(x: number, z: number): number {
  const h = originalTerrain(x,z)
  return westEnabled ? audWayBase(x,z,h) : h
}
function originalTerrain(x: number, z: number): number {
  const h = deckRearHeight(x, z, bankHeight(x, z, splitHeight(x, z, rawHeight(x, z)))) + frontDatum(x,z)
  if (!SPORTS || !SPORTS_BOX) return h
  if (x < SPORTS_BOX.x0 - FLAT_MARGIN || x > SPORTS_BOX.x1 + FLAT_MARGIN || z < SPORTS_BOX.z0 - FLAT_MARGIN || z > SPORTS_BOX.z1 + FLAT_MARGIN) return h
  const d = polyDist(x, z, SPORTS.pts)
  if (d >= FLAT_MARGIN) return h
  const t = smoothstep(0, FLAT_MARGIN, d)
  return SPORTS_Y * (1 - t) + h * t
}
// Use the same profile for the mesh, pedestrians and player at the survey seam.
export const plazaTileOutline: Vec2[] = [[-48.3,-23.2],[-48.25,-31],[-48.1,-40.8],[-47.65,-44.8],[-46.53,-49.1],[-43.75,-49.75],[-41,-41],[-36,-36],[-32,-32],[-32.5,-28.4],[-35,-27.9],[-36.3,-23.55]].map(([x,z])=>({x,z}))
export function plazaTileHeight(x:number,z:number) {
  const t=smoothstep(43,47.6,-x)
  const edge=22.357+.112*smoothstep(-44,-37,z)
  // The noticeboard path is lower than the courtyard. Grade down to it
  // before reaching the surveyed path instead of creating a vertical step.
  const drop=(.25*smoothstep(-30,-25.5,z)+.22*smoothstep(-26.5,-23.6,z))*smoothstep(35,37,-x)
  return (terrainBaseHeight(x,z)+.10-drop)*(1-t)+edge*t
}
/** 步行地面高程（公尺，海拔）：一樓地形＋二樓平台／圓環階梯 */
export function groundHeight(x: number, z: number): number {
  return floorAt(x,z) ?? audFloor(x,z) ?? deckHeight(x, z, terrainBaseHeight(x, z))
}

// ─── 大禮堂西側樓梯與 2F 入口平台（2026-10-10 地面影片 VID_20261005_115341_000–004）──────
// 軸向對齊的矩形，高度（相對 AUD_BASE）沿 axis 由 h0（x0 或 z0 端）線性變到 h1（x1 或 z1 端）；
// 畫面上是 0.16 m 的踏階，步行以斜面近似。over＝跨在通道上的天橋：下方另有可走地面，依目前所在高度決定上下層。
// 2026-11-02 校門口：frame 讓矩形可沿任意方向（新聞大樓、世界大樓的臨街面）；baseAt 為各組樓梯自己的高度基準。
/** 局部座標框：世界＝o＋u·x＋n·z */
export interface StairFrame {
  o: Vec2
  u: Vec2
  n: Vec2
}
export interface StairPart {
  id: string
  x0: number
  x1: number
  z0: number
  z1: number
  axis: 'x' | 'z'
  h0: number
  h1: number
  over?: boolean
  /** 起點高度改取此點地面（相對 AUD_BASE），避免樓梯腳埋進較高的地面 */
  foot?: Vec2
  /** 旋轉座標框：x0..x1 沿 u、z0..z1 沿 n；未給＝世界座標軸 */
  frame?: StairFrame
  /** 高度基準點（取該點地面高程）；未給＝大禮堂廣場 audBase() */
  baseAt?: Vec2
  /** 踏面＝當地地面＋h（順著人行道坡度的木平台） */
  follow?: boolean
}
export function frameToWorld(f: StairFrame, x: number, z: number): Vec2 {
  return { x: f.o.x + f.u.x * x + f.n.x * z, z: f.o.z + f.u.z * x + f.n.z * z }
}
export function frameLocal(f: StairFrame, x: number, z: number): Vec2 {
  const dx = x - f.o.x
  const dz = z - f.o.z
  return { x: dx * f.u.x + dz * f.u.z, z: dx * f.n.x + dz * f.n.z }
}
/** 前校門座標框：o＝門口中心，u＝沿木柵路往東，n＝往校內（門外為負） */
export const GATE_UF: StairFrame = { o: TUNNEL.pts[0], u: { x: -GATE_NORMAL.z, z: GATE_NORMAL.x }, n: GATE_NORMAL }
// 2026-11-02 街景 14568：車道由木柵路正對門洞進入（OSM gate-lane 由路面斜切進門，改為垂直）
{
  const lane = PATHS.find(p => p.id === 'gate-lane')
  if (lane) lane.pts = [frameToWorld(GATE_UF, 0, -15.2), frameToWorld(GATE_UF, 0, -8.9), TUNNEL.pts[0]]
}
/** 在建物輪廓中找最接近 gate frame 預估點的頂點（OSM 角點），找不到就用預估點 */
function cornerNear(id: string, U: number, D: number): Vec2 {
  const p = frameToWorld(GATE_UF, U, D)
  const b = BUILDINGS.find(q => q.id === id)
  let best = p
  let bd = 4
  for (const q of b?.pts ?? []) {
    const d = Math.hypot(q.x - p.x, q.z - p.z)
    if (d < bd) {
      bd = d
      best = q
    }
  }
  return best
}
function faceFrame(a: Vec2, b: Vec2): StairFrame {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const u = { x: (b.x - a.x) / l, z: (b.z - a.z) / l }
  // n＝往建物內（臨街面的北側）
  return { o: a, u, n: { x: u.z, z: -u.x } }
}
/** 新聞大樓臨木柵路面：o＝東南角，u 往東（西端 x≈−41.4），n 往樓內 */
export const J_FACE: StairFrame & { len: number } = (() => {
  const se = cornerNear('J', -24.4, -0.2)
  const sw = cornerNear('J', -65.7, -3.8)
  return { ...faceFrame(se, { x: se.x + (se.x - sw.x), z: se.z + (se.z - sw.z) }), len: Math.hypot(se.x - sw.x, se.z - sw.z) }
})()
/** 世界大樓臨木柵路面：o＝西南角，u 往東 */
export const W_FACE: StairFrame & { len: number } = (() => {
  const sw = cornerNear('W', 8.2, -0.1)
  const se = cornerNear('W', 36.1, -4.2)
  return { ...faceFrame(sw, se), len: Math.hypot(se.x - sw.x, se.z - sw.z) }
})()
/** 新聞大樓擋土基座：前階、後階頂高（相對人行道）、後階與主體退縮（m）、主體頂高與樓高（相對基座） */
export const J_PODIUM = { low: 3.4, high: 5.6, setUpper: 2.4, setMass: 4.6, top: 22.6, floor: 3.4 }
/** 大禮堂 2F 入口層高度（相對廣場） */
export const AUD_2F = 4.2
/** 大禮堂西牆線（OSM 北段 x ≈ 104.6） */
export const AUD_WALL_X = 104.6
/** 校門西側樓梯（內凹，2026-11-04 街景＋14775）：短梯腳的地面基準點 */
const GS_BASE = frameToWorld(GATE_UF, -9.0, -0.4)
/** J 臨街長斜坡（193441／193445／193454／193457／193500）：坡腳在 J 東段、沿擋土牆往西爬到 J 西端（前階頂），
 * 坡頂平台西端灰牆收邊，再由白欄杆階梯沿 J 西側往北爬到後階頂（J 主體一樓）的西側入口平台 */
const JR_BASE = frameToWorld(J_FACE, -4, -2.4)
const J_BASE_Y = (() => {
  const J = BUILDINGS.find(b => b.id === 'J')
  return J ? Math.min(...J.pts.map(p => groundHeight(p.x, p.z))) : groundHeight(J_FACE.o.x, J_FACE.o.z)
})()
export const JR = {
  foot: -4,
  top: -41.5,
  end: -46,
  d0: -4.7,
  d1: -0.1,
  stairX0: -45.4,
  stairX1: -41.55,
  stairD1: 4.0,
  upD1: 6.4,
  rise: J_BASE_Y + J_PODIUM.low - groundHeight(JR_BASE.x, JR_BASE.z),
  up: J_BASE_Y + J_PODIUM.high - groundHeight(JR_BASE.x, JR_BASE.z),
}
/** 校門西側樓梯頂平台高度：對齊新聞大樓後階頂（J 基座最低點＋5.6），相對短梯腳地面 */
const GS_TOP = J_BASE_Y + J_PODIUM.high - groundHeight(GS_BASE.x, GS_BASE.z)
/** 校門西側內凹樓梯（校門框 U／D）：背牆前緣 back、樓梯外緣 front；凹處西牆＝新聞大樓東凸塊東面 jEast；
 * 短梯朝南下到廣場（U s0..s1，D sFoot..front），主跑沿背牆由平台往西爬到樓梯塔東面門前的頂平台（U jEast..top1） */
export const GSR = { back: 2.6, front: 1.05, jEast: -17.5, top1: -16.2, s0: -9.8, s1: -8.2, sFoot: -0.25 }
// 凹處廣場（新聞大樓東凸塊東面到校門西翼、街側人行道到背牆腳）：壓花混凝土地坪，可步行
AREAS.push({
  id: 'gate-stair-recess',
  kind: 'plaza',
  pts: [
    [GSR.jEast, -5.0],
    [-7.4, -5.0],
    [-7.4, GSR.back],
    [GSR.jEast, GSR.back],
  ].map(([U, D]) => frameToWorld(GATE_UF, U, D)),
})
export const STAIR_PARTS: StairPart[] = [
  // 正面大樓梯：沿西牆由北往南爬升，兩跑＋中間平台，到 2F 入口平台北緣
  { id: 'main-1', x0: 98.7, x1: 104.3, z0: -34.6, z1: -31.0, axis: 'z', h0: 0, h1: AUD_2F / 2 },
  { id: 'main-mid', x0: 98.7, x1: 104.3, z0: -31.0, z1: -29.6, axis: 'z', h0: AUD_2F / 2, h1: AUD_2F / 2 },
  { id: 'main-2', x0: 98.7, x1: 104.3, z0: -29.6, z1: -26.0, axis: 'z', h0: AUD_2F / 2, h1: AUD_2F },
  // 2F 入口平台（門廊、方柱、雨遮）
  { id: 'terrace', x0: 98.3, x1: AUD_WALL_X, z0: -26.0, z1: -4.1, axis: 'z', h0: AUD_2F, h1: AUD_2F },
  // ── 前校門西側樓梯（14536、14568、14765、14775、2026-11-04 街景）：位在新聞大樓東凸塊與校門西翼之間的內凹處、斜坡之後
  // 校門西翼旁 5 階混凝土短梯朝南下到廣場 → 小平台 → 一跑貼背牆的實心混凝土直跑梯往西爬到樓梯塔東面門前（頂高對齊 J 後階頂）
  { id: 'gs-1', frame: GATE_UF, baseAt: GS_BASE, x0: GSR.s0, x1: GSR.s1, z0: GSR.sFoot, z1: GSR.front, axis: 'z', h0: 0, h1: 0.875 },
  { id: 'gs-mid', frame: GATE_UF, baseAt: GS_BASE, x0: GSR.s0, x1: GSR.s1, z0: GSR.front, z1: GSR.back, axis: 'x', h0: 0.875, h1: 0.875 },
  { id: 'gs-2', frame: GATE_UF, baseAt: GS_BASE, x0: GSR.top1, x1: GSR.s0, z0: GSR.front, z1: GSR.back, axis: 'x', h0: GS_TOP, h1: 0.875 },
  { id: 'gs-top', frame: GATE_UF, baseAt: GS_BASE, x0: GSR.jEast, x1: GSR.top1, z0: GSR.front, z1: GSR.back, axis: 'x', h0: GS_TOP, h1: GS_TOP },
  // ── 新聞大樓西端（14538）：深灰斜坡道往西緩升 → 平台 → 沿牆往西上升的階梯 → 前階頂的入口平台
  { id: 'jr-ramp', frame: J_FACE, baseAt: JR_BASE, x0: JR.top, x1: JR.foot, z0: JR.d0, z1: JR.d1, axis: 'x', h0: JR.rise, h1: 0 },
  { id: 'jr-top', frame: J_FACE, baseAt: JR_BASE, x0: JR.end, x1: JR.top, z0: JR.d0, z1: JR.d1, axis: 'x', h0: JR.rise, h1: JR.rise },
  { id: 'jr-stair', frame: J_FACE, baseAt: JR_BASE, x0: JR.stairX0, x1: JR.stairX1, z0: JR.d1, z1: JR.stairD1, axis: 'z', h0: JR.rise, h1: JR.up },
  { id: 'jr-up', frame: J_FACE, baseAt: JR_BASE, x0: JR.stairX0, x1: JR.stairX1, z0: JR.stairD1, z1: JR.upD1, axis: 'z', h0: JR.up, h1: JR.up },
  // ── 世界大樓騎樓（14546、14568）：赭紅木平台 0.36 m＋前緣一階，順著人行道坡度
  { id: 'w-deck', frame: W_FACE, follow: true, x0: 1.0, x1: 25.5, z0: -2.4, z1: -0.05, axis: 'x', h0: 0.36, h1: 0.36 },
  { id: 'w-deck-step', frame: W_FACE, follow: true, x0: 1.0, x1: 25.5, z0: -2.8, z1: -2.4, axis: 'x', h0: 0.18, h1: 0.18 },
]
/** 每段樓梯的世界座標外框（外擴 1.6 m，供步行高差判定） */
const STAIR_BOXES = STAIR_PARTS.map(s => {
  const pad = 1.6
  const cs = [
    [s.x0, s.z0],
    [s.x1, s.z0],
    [s.x0, s.z1],
    [s.x1, s.z1],
  ].map(([x, z]) => (s.frame ? frameToWorld(s.frame, x, z) : { x, z }))
  return {
    x0: Math.min(...cs.map(c => c.x)) - pad,
    x1: Math.max(...cs.map(c => c.x)) + pad,
    z0: Math.min(...cs.map(c => c.z)) - pad,
    z1: Math.max(...cs.map(c => c.z)) + pad,
  }
})
let AUD_BASE_CACHE: number | null = null
/** 樓梯起算的廣場高程（正面大樓梯腳） */
export function audBase(): number {
  if (AUD_BASE_CACHE === null) AUD_BASE_CACHE = groundHeight(101.5, -35.5)
  return AUD_BASE_CACHE
}
const BASE_CACHE = new Map<string, number>()
/** 樓梯段的高度基準（海拔）：baseAt 點的地面，否則大禮堂廣場 */
export function stairBase(s: StairPart): number {
  if (!s.baseAt) return audBase()
  let h = BASE_CACHE.get(s.id)
  if (h === undefined) {
    h = groundHeight(s.baseAt.x, s.baseAt.z)
    BASE_CACHE.set(s.id, h)
  }
  return h
}
export function inStairZone(x: number, z: number): boolean {
  for (const b of STAIR_BOXES) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return true
  return false
}
const partLocal = (s: StairPart, x: number, z: number): Vec2 => (s.frame ? frameLocal(s.frame, x, z) : { x, z })
const inPart = (s: StairPart, x: number, z: number): boolean => {
  const p = partLocal(s, x, z)
  return p.x >= s.x0 && p.x <= s.x1 && p.z >= s.z0 && p.z <= s.z1
}
export function stairPartAt(x: number, z: number): StairPart | null {
  for (const s of STAIR_PARTS) if (!s.over && inPart(s, x, z)) return s
  for (const s of STAIR_PARTS) if (s.over && inPart(s, x, z)) return s
  return null
}
/** 樓梯段起點高度（相對 stairBase） */
export function stairH0(s: StairPart): number {
  return s.foot ? Math.max(0, Math.min(s.h1 - 1, groundHeight(s.foot.x, s.foot.z) - stairBase(s))) : s.h0
}
function partHeight(s: StairPart, x: number, z: number): number {
  const p = partLocal(s, x, z)
  const t = s.axis === 'x' ? (p.x - s.x0) / (s.x1 - s.x0) : (p.z - s.z0) / (s.z1 - s.z0)
  const h0 = stairH0(s)
  return (s.follow ? groundHeight(x, z) : stairBase(s)) + h0 + (s.h1 - h0) * Math.max(0, Math.min(1, t))
}
/**
 * 玩家站立高度：一般等於 groundHeight；大禮堂樓梯／平台上為踏面高度。
 * 天橋下的通道有上下兩層，cur（目前站立高度）較接近哪一層就站在哪一層；未給 cur 時取地面層。
 */
export function walkHeight(x: number, z: number, cur?: number): number {
  if (westEnabled) {
    const deck = terraceFloor(x,z)
    if (deck !== undefined) return deck
    if (x>=-48.3 && x<=-32 && z>=-49.75 && z<=-23.2 && inPolyXZ(x,z,plazaTileOutline)) {
      // The adjacent radial brickwork can be higher than the tapered last row.
      return Math.max(plazaTileHeight(x,z),floorAt(x,z,cur) ?? -Infinity)
    }
  }
  if (westEnabled && x>269 && x<286) {
    const entry=entryFloor(x,z)
    if (entry!==undefined) return entry
  }
  if (westEnabled && z< -44.49 && x>101 && x<140) {
    const north=northFloor(x,z,cur)
    if (north!==undefined) return north
  }
  if (westEnabled && x>145 && x<149 && z>19 && z<28) {
    const connection=landingHeight(x,z)
    if (connection !== undefined) return connection
  }
  const survey = floorAt(x,z,cur)
  if (survey !== undefined) return survey
  const g = groundHeight(x, z)
  if (!inStairZone(x, z)) return g + streetLift(x,z)
  const s = stairPartAt(x, z)
  if (!s) return g
  const h = partHeight(s, x, z)
  if (!s.over) return h
  if (cur === undefined) return g
  return Math.abs(h - cur) < Math.abs(g - cur) ? h : g
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}
