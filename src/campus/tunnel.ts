/**
 * 前校門隧道（2026-11-03 使用者 Google 街景截圖 192836／192842／192846／193424）。
 * - 筆直、與門面斜交（data.ts TUNNEL_AXIS）：門體內 5.5 m 直段之後，由門體背面起直線通到校內出口。
 * - 斷面：淨寬 4.6 m、直牆 3.0 m、白色半圓拱頂。
 * - 牆面由下而上：深綠長條磁磚腰牆（中間一列紅磚色磁磚）、深栗色腰線、橘紅清水磚牆；每 4.5 m 一根淺橘褐磚壁柱，
 *   柱間不鏽鋼框展示櫃（公告、海報、電視）；牆頂連續不鏽鋼斜罩（燈條往拱頂打光）；拱頂暖色拱形燈條、監視器。
 * - 地坪：米色＋淡粉小方磚，深灰磚帶分格（中央與兩側縱帶、每 1.5 m 一道橫帶），兩側排水格柵。
 * - 校內出口：白色小方塊馬賽克拱圈＋紅磚壁墩，四周藤蔓、蕨類與姑婆芋。
 * 植栽沿用校園模型材質，其餘為程序幾何與程序貼圖。
 */
import * as THREE from 'three'
import { crownGeometry, plantMaterial } from './foliage'
import { Batch, canvasTex, rand, type PlazaCtx } from './audPlaza'
import { GATE_OPEN_HALF, GATE_UF, TUNNEL_AXIS, TUNNEL_GATE_D, TUNNEL_HALF, TUNNEL_SPRING, frameToWorld, groundHeight, type Vec2 } from './data'

const A = TUNNEL_AXIS
const TH = TUNNEL_HALF
const TS = TUNNEL_SPRING
const BAY = 4.5
const FIRST_LIGHT = 1.2
const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra })

/** 斷面橫向位置 U（往右為正）在門體背面上的起點（沿隧道距離） */
export function tunnelStart(U: number): number {
  return U * Math.tan(A.skew)
}

// ─── 軸線地坪高度（每 1 m 取樣後平滑，牆與拱頂跟著走） ─────────────────────────────────────────
const S_MIN = -4
let FLOOR: number[] | null = null
function floorProfile(): number[] {
  if (FLOOR) return FLOOR
  const raw: number[] = []
  for (let s = S_MIN; s <= A.len + 6; s += 1) {
    const p = frameToWorld(A, 0, s)
    raw.push(groundHeight(p.x, p.z))
  }
  FLOOR = raw.map((_, i) => {
    let t = 0
    let n = 0
    for (let k = -2; k <= 2; k++) {
      const v = raw[i + k]
      if (v !== undefined) {
        t += v
        n++
      }
    }
    return t / n
  })
  return FLOOR
}
function fy(s: number): number {
  const f = floorProfile()
  const x = Math.max(0, Math.min(f.length - 1.001, s - S_MIN))
  const i = Math.floor(x)
  return f[i] + (f[i + 1] - f[i]) * (x - i)
}

/** 找最接近指定位置的兩條拱燈之間的中心。s 從門體背面算起。 */
export function vaultBayCenter(s: number): number {
  return FIRST_LIGHT + BAY * (Math.floor((s - FIRST_LIGHT) / BAY) + 0.5)
}

/** 拱內表面共用平滑的軸線高程，不能用側邊的山坡地面代替。正角朝進校方向右側。 */
export function vaultPoint(s: number, angle: number, inset: number): THREE.Vector3 {
  const r = TH - inset
  const p = frameToWorld(A, r * Math.sin(angle), s)
  return new THREE.Vector3(p.x, fy(s) + TS + r * Math.cos(angle), p.z)
}

// ─── 程序貼圖 ─────────────────────────────────────────
/** 地坪：沿隧道 3.0 m（canvas x）× 橫向 4.6 m（canvas y），100 px/m */
function floorTexture(): THREE.CanvasTexture {
  return canvasTex(300, 460, g => {
    const r = rand(71)
    const T = 25
    for (let x = 0; x < 300; x += T)
      for (let y = 0; y < 460; y += T) {
        const v = r()
        g.fillStyle = v < 0.42 ? '#dcc8ae' : v < 0.78 ? '#d2a493' : v < 0.92 ? '#e6d8c4' : '#c99282'
        g.fillRect(x, y, T, T)
      }
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(90,70,60,0.10)' : 'rgba(255,255,255,0.12)'
      g.fillRect(r() * 300, r() * 460, 1.5, 1.5)
    }
    const band = '#5e5c5b'
    g.fillStyle = band
    // 縱帶：中央、兩側、靠牆
    for (const [c, w] of [
      [230, 30],
      [85, 24],
      [375, 24],
      [10, 20],
      [450, 20],
    ] as [number, number][])
      g.fillRect(0, c - w / 2, 300, w)
    // 橫帶：每 1.5 m
    for (const x of [0, 150]) g.fillRect(x, 0, 24, 460)
    // 灰縫
    g.strokeStyle = 'rgba(70,62,58,0.45)'
    g.lineWidth = 1
    for (let x = 0; x <= 300; x += T) {
      g.beginPath()
      g.moveTo(x + 0.5, 0)
      g.lineTo(x + 0.5, 460)
      g.stroke()
    }
    for (let y = 0; y <= 460; y += T) {
      g.beginPath()
      g.moveTo(0, y + 0.5)
      g.lineTo(300, y + 0.5)
      g.stroke()
    }
    // 靠牆排水格柵
    for (const y of [22, 418]) {
      g.fillStyle = '#2f3032'
      g.fillRect(60, y, 60, 20)
      g.fillStyle = '#4b4c4e'
      for (let x = 63; x < 118; x += 5) g.fillRect(x, y + 2, 2, 16)
    }
  })
}
/** 腰牆：寬 1.2 m × 高 1.25 m（y −0.3..0.95），深綠長條磁磚＋一列紅磚色磁磚，200 px/m */
function greenTexture(): THREE.CanvasTexture {
  return canvasTex(240, 250, g => {
    const r = rand(73)
    g.fillStyle = '#3c4f42'
    g.fillRect(0, 0, 240, 250)
    const rowH = 30
    for (let row = 0; row * rowH < 250; row++) {
      const y = 250 - (row + 1) * rowH
      const yMid = 0.95 - ((y + rowH / 2) / 200)
      const red = yMid > 0.3 && yMid < 0.46
      const off = row % 2 ? 30 : 0
      for (let x = -60 + off; x < 240; x += 60) {
        const t = 0.85 + r() * 0.28
        g.fillStyle = red ? `rgb(${Math.round(150 * t)},${Math.round(62 * t)},${Math.round(48 * t)})` : `rgb(${Math.round(70 * t)},${Math.round(104 * t)},${Math.round(82 * t)})`
        g.fillRect(x + 1.5, y + 1.5, 57, rowH - 3)
        g.fillStyle = 'rgba(255,255,255,0.08)'
        g.fillRect(x + 4, y + 3, 30, 4)
      }
    }
  })
}
/** 清水磚：1.2 m × 0.72 m，磚 0.23 × 0.075 m 順砌，200 px/m */
function brickTexture(base: [number, number, number], seed: number): THREE.CanvasTexture {
  return canvasTex(240, 144, g => {
    const r = rand(seed)
    g.fillStyle = '#cfc6b8'
    g.fillRect(0, 0, 240, 144)
    for (let row = 0; row < 144 / 15; row++) {
      const off = row % 2 ? 24 : 0
      for (let x = -48 + off; x < 240; x += 48) {
        const t = 0.84 + r() * 0.3
        g.fillStyle = `rgb(${Math.round(base[0] * t)},${Math.round(base[1] * t)},${Math.round(base[2] * t)})`
        g.fillRect(x + 1.5, row * 15 + 1.5, 45, 12)
      }
    }
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(60,30,20,0.12)' : 'rgba(255,230,210,0.10)'
      g.fillRect(r() * 240, r() * 144, 1.5, 1.5)
    }
  })
}
/** 出口拱圈：白色 5 cm 小方塊馬賽克，0.4 m 一週期 */
function mosaicTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    const r = rand(79)
    g.fillStyle = '#a9aba7'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        const t = 228 + Math.round(r() * 22)
        g.fillStyle = `rgb(${t},${t},${t - 4})`
        g.fillRect(i * 16 + 1, j * 16 + 1, 14, 14)
      }
  })
}
function vineTexture(seed: number, base: string): THREE.CanvasTexture {
  return canvasTex(256, 256, g => {
    const r = rand(seed)
    g.fillStyle = base
    g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 1500; i++) {
      const v = r()
      g.fillStyle = v < 0.4 ? 'rgba(78,112,52,0.75)' : v < 0.75 ? 'rgba(28,52,24,0.7)' : 'rgba(120,150,70,0.55)'
      g.beginPath()
      g.ellipse(r() * 256, r() * 256, 2 + r() * 5, 1.5 + r() * 3, r() * Math.PI, 0, Math.PI * 2)
      g.fill()
    }
  })
}
/** 展示櫃內容：公告、活動海報、電視畫面（程序繪製，非照片） */
function posterTexture(kind: number): THREE.CanvasTexture {
  const t = canvasTex(472, 204, g => {
    const r = rand(83 + kind * 7)
    const F = '"Noto Sans TC","Noto Sans CJK TC",sans-serif'
    g.textBaseline = 'middle'
    if (kind === 0) {
      g.fillStyle = '#efe9d9'
      g.fillRect(0, 0, 472, 204)
      g.fillStyle = '#8d1e2c'
      g.fillRect(0, 0, 472, 34)
      g.fillStyle = '#fff'
      g.font = `700 22px ${F}`
      g.fillText('世新大學　校園公告', 14, 18)
      for (let i = 0; i < 6; i++) {
        const x = 14 + (i % 3) * 152
        const y = 46 + Math.floor(i / 3) * 78
        g.fillStyle = ['#f6edb4', '#f3f1ea', '#dfeaf1'][i % 3]
        g.fillRect(x, y, 140, 70)
        g.fillStyle = '#9b9b95'
        for (let k = 0; k < 5; k++) g.fillRect(x + 8, y + 10 + k * 11, 60 + r() * 64, 4)
      }
    } else if (kind === 1) {
      const gr = g.createLinearGradient(0, 0, 472, 204)
      gr.addColorStop(0, '#1f6f86')
      gr.addColorStop(1, '#5bb3a8')
      g.fillStyle = gr
      g.fillRect(0, 0, 472, 204)
      g.fillStyle = 'rgba(255,255,255,0.18)'
      for (let i = 0; i < 6; i++) {
        g.beginPath()
        g.arc(300 + r() * 170, r() * 204, 20 + r() * 40, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = '#fff'
      g.font = `700 40px ${F}`
      g.fillText('傳播學院', 22, 70)
      g.font = `700 30px ${F}`
      g.fillText('畢業製作成果展', 22, 120)
      g.font = `500 18px ${F}`
      g.fillText('舍我樓・展演廳', 22, 168)
    } else if (kind === 2) {
      g.fillStyle = '#16181b'
      g.fillRect(0, 0, 472, 204)
      const gr = g.createLinearGradient(0, 10, 0, 194)
      gr.addColorStop(0, '#2c5f9e')
      gr.addColorStop(1, '#173a68')
      g.fillStyle = gr
      g.fillRect(10, 10, 452, 184)
      g.fillStyle = 'rgba(255,255,255,0.12)'
      g.fillRect(250, 30, 180, 110)
      g.fillStyle = '#c62f2f'
      g.fillRect(10, 146, 300, 30)
      g.fillStyle = '#fff'
      g.font = `700 20px ${F}`
      g.fillText('世新新聞　SHU News', 20, 161)
      g.fillStyle = '#f0f0f0'
      g.fillRect(310, 146, 152, 30)
      g.fillStyle = '#1b1b1b'
      g.font = `600 15px ${F}`
      g.fillText('校園即時報導', 322, 161)
    } else {
      g.fillStyle = '#f2a65a'
      g.fillRect(0, 0, 472, 204)
      for (let i = 0; i < 9; i++) {
        g.fillStyle = ['#e2564a', '#ffd166', '#2a9d8f', '#ffffff'][i % 4]
        g.beginPath()
        g.arc(r() * 472, r() * 204, 12 + r() * 26, 0, Math.PI * 2)
        g.fill()
      }
      g.fillStyle = 'rgba(255,255,255,0.86)'
      g.fillRect(16, 40, 270, 120)
      g.fillStyle = '#7a2e1f'
      g.font = `700 36px ${F}`
      g.fillText('社團博覽會', 32, 82)
      g.font = `500 20px ${F}`
      g.fillText('歡迎新生加入！', 34, 130)
    }
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}

let MATS: ReturnType<typeof makeMats> | null = null
function makeMats() {
  const rep = (t: THREE.CanvasTexture, sx: number, sy: number, oy = 0) => {
    t.repeat.set(1 / sx, 1 / sy)
    t.offset.set(0, oy)
    return t
  }
  // 洞內陽光照不到：以自發光補足燈條照明的亮度
  const lit = (t: THREE.Texture, e = 0x6f6f6f) => lam(0xffffff, { map: t, emissive: e, emissiveMap: t, side: THREE.DoubleSide })
  return {
    floor: lit(rep(floorTexture(), 3.0, 4.6), 0x5a5a5a),
    green: lit(rep(greenTexture(), 1.2, 1.25, 0.3 / 1.25), 0x707070),
    brick: lit(rep(brickTexture([176, 82, 54], 75), 1.2, 0.72), 0x6a6a6a),
    pier: lit(rep(brickTexture([214, 138, 92], 77), 1.2, 0.72), 0x6a6a6a),
    redBrick: lam(0xffffff, { map: rep(brickTexture([160, 70, 48], 81), 1.2, 0.72) }),
    rail: lam(0x5a2a26, { emissive: 0x2a1210, side: THREE.DoubleSide }),
    vault: lam(0x8f8d88, { emissive: 0xc4c0b8, side: THREE.DoubleSide }),
    hood: lam(0x9fa3a6, { emissive: 0x75787b, side: THREE.DoubleSide }),
    strip: new THREE.MeshBasicMaterial({ color: 0xfff4da, side: THREE.DoubleSide }),
    warm: new THREE.MeshBasicMaterial({ color: 0xffc35c, side: THREE.DoubleSide }),
    frame: lam(0xc9cdd0, { emissive: 0x4e5154 }),
    cam: lam(0x2c2e31, { emissive: 0x151617 }),
    posters: [0, 1, 2, 3].map(k => new THREE.MeshBasicMaterial({ map: posterTexture(k), color: k === 2 ? 0xffffff : 0xe8e8e8 })),
    plaster: lam(0x9a978f, { emissive: 0xb0aca4, side: THREE.DoubleSide }),
    mosaic: (() => {
      const t = rep(mosaicTexture(), 0.4, 0.4)
      return lam(0xffffff, { map: t, emissive: 0x6c6c6c, emissiveMap: t })
    })(),
    vine: lam(0xffffff, { map: rep(vineTexture(87, '#2f4a26'), 2, 2) }),
    leaf: plantMaterial(),
    bigLeaf: lam(0x4f8a3a, { side: THREE.DoubleSide }),
    stem: lam(0x5d7a3a),
  }
}
function mats() {
  return (MATS ??= makeMats())
}

// ─── 幾何工具 ─────────────────────────────────────────
type Prof = [number, number][]
interface SweepOpt {
  /** 掃到沿隧道距離 s1（預設出口面） */
  s1?: number
  /** 頂點高度改取當地地面＋lift（地坪） */
  ground?: boolean
  lift?: number
  step?: number
  /** uv 的 v：'y' 斷面高度、'U' 橫向位置、'arc' 斷面弧長（公尺） */
  v?: 'y' | 'U' | 'arc'
}
/** 沿隧道掃掠的曲面：prof 為斷面 [U, y] 折線，每條縱線由門體背面（skew 起點）掃到 s1；uv 以公尺計 */
function sweep(prof: Prof, o: SweepOpt = {}): THREE.BufferGeometry {
  const s1 = o.s1 ?? A.len
  const step = o.step ?? 1.5
  const maxLen = Math.max(...prof.map(([U]) => s1 - tunnelStart(U)))
  const N = Math.max(1, Math.ceil(maxLen / step))
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  let arc = 0
  prof.forEach(([U, y], k) => {
    if (k) arc += Math.hypot(U - prof[k - 1][0], y - prof[k - 1][1])
    const sa = tunnelStart(U)
    for (let j = 0; j <= N; j++) {
      const s = sa + ((s1 - sa) * j) / N
      const p = frameToWorld(A, U, s)
      const Y = o.ground ? groundHeight(p.x, p.z) + (o.lift ?? 0) : fy(s) + y
      pos.push(p.x, Y, p.z)
      uv.push(s, o.v === 'U' ? U + TH : o.v === 'arc' ? arc : y)
    }
  })
  for (let k = 0; k < prof.length - 1; k++)
    for (let j = 0; j < N; j++) {
      const a = k * (N + 1) + j
      const b = a + N + 1
      idx.push(a, b, a + 1, a + 1, b, b + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
/** 左右對稱斷面：給左側（U<0）折線，回傳右側鏡射 */
const mirror = (p: Prof): Prof => p.map(([U, y]) => [-U, y])
const yawT = Math.atan2(-A.u.z, A.u.x)
/** 隧道座標框中的方塊（橫向 wU、高 h、沿隧道 wS），中心 (U, y, s)，y 相對地坪 */
function tbox(B: Batch, mat: THREE.Material, U: number, s: number, y0: number, y1: number, wU: number, wS: number, tile = 1): void {
  const p = frameToWorld(A, U, s)
  B.boxAt(mat, wU, y1 - y0, wS, p.x, fy(s) + (y0 + y1) / 2, p.z, yawT, tile)
}
/** 面向隧道中心的平面（左牆 side=−1、右牆 +1） */
function tplane(B: Batch, mat: THREE.Material, side: number, U: number, s: number, y: number, w: number, h: number): void {
  const g = new THREE.PlaneGeometry(w, h)
  const dir = { x: -side * A.u.x, z: -side * A.u.z }
  const p = frameToWorld(A, U, s)
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(p.x, fy(s) + y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(dir.x, dir.z)), new THREE.Vector3(1, 1, 1)))
  B.add(mat, g)
}
/** gate frame 的垂直牆片（門洞內牆面）：沿 D0..D1、高 y0..y1，uv 以公尺計 */
function gateWall(B: Batch, mat: THREE.Material, U: number, D0: number, D1: number, y0: number, y1: number, base: number): void {
  const g = new THREE.PlaneGeometry(D1 - D0, y1 - y0)
  const pos = g.getAttribute('position') as THREE.BufferAttribute
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < pos.count; i++) {
    const D = (D0 + D1) / 2 + pos.getX(i)
    const y = (y0 + y1) / 2 + pos.getY(i)
    const p = frameToWorld(GATE_UF, U, D)
    pos.setXYZ(i, p.x, base + y, p.z)
    uv.setXY(i, D, y)
  }
  g.computeVertexNormals()
  B.add(mat, g)
}

// ─── 隧道本體 ─────────────────────────────────────────
/** 隧道內裝（含門洞地坪、門洞兩側磚牆、門體背牆）；回傳需要遮擋判定的網格 */
export function addTunnel(ctx: PlazaCtx): THREE.Mesh[] {
  const M = mats()
  const B = new Batch()
  const L = A.len
  // 地坪：沿當地地面（玩家站立高度）＋5 cm，延伸到出口外 1.5 m 接校內鋪面
  B.add(M.floor, sweep([-TH, -TH / 2, 0, TH / 2, TH].map(U => [U, 0]), { ground: true, lift: 0.05, s1: L + 1.5, step: 1, v: 'U' }))
  // 門洞地坪（gate frame，門外 0.3 m 起到門體背面）
  {
    const ho = GATE_OPEN_HALF
    const nU = 4
    const nD = 6
    const pos: number[] = []
    const uv: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= nU; i++)
      for (let j = 0; j <= nD; j++) {
        const U = -ho - 0.05 + ((2 * ho + 0.1) * i) / nU
        const D = -0.3 + ((TUNNEL_GATE_D + 0.35) * j) / nD
        const p = frameToWorld(GATE_UF, U, D)
        pos.push(p.x, groundHeight(p.x, p.z) + 0.05, p.z)
        uv.push(D, U + TH)
      }
    for (let i = 0; i < nU; i++)
      for (let j = 0; j < nD; j++) {
        const a = i * (nD + 1) + j
        idx.push(a, a + 1, a + nD + 1, a + 1, a + nD + 2, a + nD + 1)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    B.add(M.floor, g)
  }
  // 兩側牆：腰牆、腰線、磚牆、不鏽鋼燈罩、燈條
  const wallL: Prof = [
    [-TH, -0.3],
    [-TH, 0.95],
  ]
  const railL: Prof = [
    [-TH, 0.95],
    [-TH + 0.05, 0.97],
    [-TH + 0.05, 1.05],
    [-TH, 1.07],
  ]
  const brickL: Prof = [
    [-TH, 1.05],
    [-TH, TS + 0.02],
  ]
  const hoodL: Prof = [
    [-TH, TS - 0.3],
    [-TH + 0.36, TS - 0.05],
    [-TH + 0.36, TS + 0.04],
  ]
  const stripL: Prof = [
    [-TH + 0.355, TS + 0.04],
    [-TH + 0.28, TS + 0.1],
  ]
  for (const P of [wallL, mirror(wallL)]) B.add(M.green, sweep(P))
  for (const P of [railL, mirror(railL)]) B.add(M.rail, sweep(P, { step: 3 }))
  for (const P of [brickL, mirror(brickL)]) B.add(M.brick, sweep(P))
  for (const P of [hoodL, mirror(hoodL)]) B.add(M.hood, sweep(P, { step: 3, s1: L - 0.6 }))
  for (const P of [stripL, mirror(stripL)]) B.add(M.strip, sweep(P, { step: 3, s1: L - 0.6 }))
  // 白色半圓拱頂
  const vault: Prof = []
  for (let i = 0; i <= 20; i++) {
    const a = Math.PI - (Math.PI * i) / 20
    vault.push([TH * Math.cos(a), TS + TH * Math.sin(a)])
  }
  B.add(M.vault, sweep(vault, { v: 'arc' }))
  // 壁柱、展示櫃、拱形燈條、監視器
  const r = rand(91)
  for (let k = 0; ; k++) {
    const s = FIRST_LIGHT + BAY * k
    if (s > L - 1.4) break
    for (const side of [-1, 1]) {
      const U = side * TH
      if (s < tunnelStart(U) + 0.5) continue
      tbox(B, M.pier, side * (TH - 0.07), s, -0.3, TS + 0.02, 0.14, 0.46)
    }
    if (s > tunnelStart(TH) + 0.4) {
      // 拱形燈條：左右各一段（夜間街景 193424 的暖色弧光）
      for (const [a0, a1] of [
        [0.2, 1.25],
        [Math.PI - 1.25, Math.PI - 0.2],
      ]) {
        const tor = new THREE.TorusGeometry(TH - 0.03, 0.028, 4, 14, a1 - a0)
        tor.rotateZ(a0)
        const p = frameToWorld(A, 0, s)
        const u3 = new THREE.Vector3(A.u.x, 0, A.u.z)
        const t3 = new THREE.Vector3(-A.n.x, 0, -A.n.z)
        tor.applyMatrix4(new THREE.Matrix4().makeBasis(u3, new THREE.Vector3(0, 1, 0), t3).setPosition(p.x, fy(s) + TS, p.z))
        B.add(M.warm, tor)
      }
    }
    // 展示櫃（柱間中點）
    const sc = s + BAY / 2
    if (sc > L - 3) continue
    for (const side of [-1, 1]) {
      const U = side * TH
      if (sc < tunnelStart(U) + 1.8) continue
      tbox(B, M.frame, side * (TH - 0.05), sc, 1.23, 2.41, 0.1, 2.5)
      tplane(B, M.posters[Math.floor(r() * 4)], side, side * (TH - 0.104), sc, 1.82, 2.34, 1.02)
      if (k % 5 === 2) tbox(B, M.cam, side * (TH - 0.3), sc - 1.6, TS + 0.28, TS + 0.42, 0.26, 0.12)
    }
  }
  // 門洞內兩側：同隧道的綠腰牆＋腰線＋紅磚（西側另有警衛窗貼面在前）
  const gy = groundHeight(GATE_UF.o.x, GATE_UF.o.z)
  for (const side of [-1, 1]) {
    const U = side * (GATE_OPEN_HALF - 0.015)
    gateWall(B, M.green, U, 0.25, TUNNEL_GATE_D - 0.02, -0.3, 0.95, gy)
    gateWall(B, M.rail, U, 0.25, TUNNEL_GATE_D - 0.02, 0.95, 1.07, gy)
    gateWall(B, M.brick, U, 0.25, TUNNEL_GATE_D - 0.02, 1.07, 2.86, gy)
  }
  // 門體背牆（白色）：隧道斜交斷面與 4.4 m 門洞之間的收邊；中間挖出門洞拱形
  {
    const ho = GATE_OPEN_HALF
    const sp = 2.9
    const right = A.uc + TH / Math.cos(A.skew) + 0.15
    const sh = new THREE.Shape()
    sh.moveTo(-ho - 0.1, -0.2)
    sh.lineTo(right, -0.2)
    sh.lineTo(right, TS + TH + 0.5)
    sh.lineTo(-ho - 0.1, TS + TH + 0.5)
    sh.closePath()
    const hole = new THREE.Path()
    hole.moveTo(-ho, -0.2)
    hole.lineTo(ho, -0.2)
    hole.lineTo(ho, sp)
    hole.absarc(0, sp, ho, 0, Math.PI, false)
    hole.lineTo(-ho, -0.2)
    sh.holes.push(hole)
    const g = new THREE.ShapeGeometry(sh, 24)
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const p = frameToWorld(GATE_UF, pos.getX(i), TUNNEL_GATE_D + 0.03)
      pos.setXYZ(i, p.x, gy + pos.getY(i), p.z)
    }
    g.computeVertexNormals()
    B.add(M.plaster, g)
  }
  const meshes = B.flush(ctx.scene)
  for (const m of meshes) {
    if (m.material === M.floor) m.castShadow = false
    if (m.material === M.posters[0] || m.material === M.warm || m.material === M.strip) m.castShadow = false
  }
  return meshes.filter(m => m.material === M.vault || m.material === M.brick || m.material === M.green)
}

// ─── 校內出口 ─────────────────────────────────────────
/** 校內出口：白色馬賽克拱圈＋紅磚壁墩，藤蔓覆蓋的擋土面、姑婆芋與蕨類（193424）；回傳遮擋判定網格 */
export function addTunnelExit(ctx: PlazaCtx): THREE.Mesh[] {
  const M = mats()
  const L = A.len
  const g = new THREE.Group()
  const B = new Batch()
  const W = 6.6
  const H = 8.6
  // 擋土面（局部 x＝−U、y 相對出口地坪、z 沿隧道往外）
  // 圓頂梯形擋土體（照片 193424：拱圈嵌在長滿藤蔓的坡面裡，非獨立牆）
  const outline: [number, number][] = [
    [W, -0.6],
    [W - 0.6, 3.6],
    [W - 2.0, 6.2],
    [2.6, H - 0.6],
    [-2.6, H - 0.6],
    [-(W - 2.0), 6.2],
    [-(W - 0.6), 3.6],
    [-W, -0.6],
  ]
  const face = new THREE.Shape()
  outline.forEach(([x, y], i) => (i === 0 ? face.moveTo(x, y) : face.lineTo(x, y)))
  face.closePath()
  const hole = new THREE.Path()
  hole.moveTo(-TH - 0.03, -0.6)
  hole.lineTo(TH + 0.03, -0.6)
  hole.lineTo(TH + 0.03, TS)
  hole.absarc(0, TS, TH + 0.03, 0, Math.PI, false)
  hole.lineTo(-TH - 0.03, -0.6)
  face.holes.push(hole)
  const fg = new THREE.ExtrudeGeometry(face, { depth: 3.0, bevelEnabled: false, curveSegments: 24 })
  fg.translate(0, 0, -3.0)
  B.add(M.vine, fg)
  // 白色馬賽克拱圈（凸出 0.18 m）
  const RW = 0.85
  const ring = new THREE.Shape()
  ring.moveTo(TH + RW, TS)
  ring.absarc(0, TS, TH + RW, 0, Math.PI, false)
  ring.lineTo(-TH, TS)
  ring.absarc(0, TS, TH, Math.PI, 0, true)
  ring.closePath()
  B.add(M.mosaic, new THREE.ExtrudeGeometry(ring, { depth: 0.18, bevelEnabled: false, curveSegments: 28 }))
  // 紅磚壁墩
  for (const k of [-1, 1]) B.box(M.redBrick, Math.min(k * TH, k * (TH + RW)), Math.max(k * TH, k * (TH + RW)), -0.3, TS, 0, 0.18)
  // 藤蔓團（拱頂上緣、兩側、垂掛）
  const r = rand(97)
  const blob = (x: number, y: number, z: number, rad: number, sy = 0.8) => {
    const s = crownGeometry(rad, 'shrub').rotateY(x + y)
    s.scale(1, sy, 0.7)
    s.translate(x, y, z)
    B.add(M.leaf, s)
  }
  // 沿擋土體輪廓（兩側斜邊＋圓頂）一路長滿，前後兩排
  for (let i = 0; i < outline.length - 1; i++) {
    const [x0, y0] = outline[i]
    const [x1, y1] = outline[i + 1]
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 0.85))
    for (let j = 0; j < n; j++) {
      const t = (j + r()) / n
      const x = x0 + (x1 - x0) * t
      const y = y0 + (y1 - y0) * t
      if (y < 0.2) continue
      blob(x, y, 0.15 + r() * 0.3, 0.75 + r() * 0.5)
      blob(x * 0.92, y - 0.15, -1.6 - r() * 1.0, 0.9 + r() * 0.5)
    }
  }
  // 擋土面上零星藤蔓團（避開拱圈）
  for (let i = 0; i < 22; i++) {
    const k = r() < 0.5 ? -1 : 1
    const x = k * (TH + RW + 0.5 + r() * (W - TH - RW - 1.4))
    const yMax = Math.abs(x) > W - 2.0 ? 3.6 + ((W - 0.6 - Math.abs(x)) / 1.4) * 2.6 : 6.2
    blob(x, 0.6 + r() * Math.max(0.4, yMax - 1.2), 0.2, 0.45 + r() * 0.4)
  }
  for (let x = -3.6; x <= 3.6; x += 0.75 + r() * 0.4) {
    const yTop = TS + Math.sqrt(Math.max(0, (TH + RW + 0.3) ** 2 - x * x))
    blob(x, Math.max(TS + 0.4, yTop + 0.2 + r() * 0.5), 0.35, 0.45 + r() * 0.3, 1.2)
  }
  // 姑婆芋（大葉）與蕨類：兩側地面
  for (const k of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const x = k * (TH + RW + 0.7 + r() * 3.2)
      const z = 0.5 + r() * 2.2
      const h = 0.8 + r() * 0.9
      const st = new THREE.CylinderGeometry(0.03, 0.04, h, 5)
      st.translate(x, h / 2 - 0.1, z)
      B.add(M.stem, st)
      const lf = new THREE.SphereGeometry(0.55 + r() * 0.3, 10, 6)
      lf.scale(1, 0.1, 0.75)
      lf.rotateZ(k * (0.3 + r() * 0.3))
      lf.rotateY(r() * Math.PI)
      lf.translate(x, h - 0.05, z)
      B.add(M.bigLeaf, lf)
      blob(x + k * 0.6, 0.25, z + 0.4, 0.45 + r() * 0.2, 0.7)
    }
  const meshes = B.flush(g)
  const p = frameToWorld(A, 0, L)
  g.position.set(p.x, fy(L), p.z)
  g.rotation.y = Math.atan2(A.n.x, A.n.z)
  ctx.scene.add(g)
  return meshes.filter(m => m.material === M.vine || m.material === M.mosaic)
}

/** 測試／診斷：隧道內一點（U, s）的世界座標 */
export function tunnelPoint(U: number, s: number): Vec2 {
  return frameToWorld(A, U, s)
}
