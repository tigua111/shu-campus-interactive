/**
 * 前校門口重作（2026-11-02 使用者在木柵路對面拍的 14536–14570）：
 * - 前校門：米粉色花崗岩方塊的中央門體（拱洞約 4.4 m 寬、5.1 m 高）與兩翼；深灰褐麻點花崗岩的壁柱、拱圈、
 *   厚簷與托座；金色「世新大學」貼字、圓形徽飾；洞內西側紅磚牆＋綠色腰牆與警衛窗、東側看板、拱頂紅色 LED。
 * - 新聞大樓 J：粉白底＋石板藍飾帶的兩階擋土基座（前階 3.4 m、後階 5.6 m，頂上灌木），主體退縮在基座上；
 *   東端淡青綠樓梯塔（每層白欄杆陽台、頂部白框）；塔下實心混凝土梯貼高牆由校門西側爬到樓梯塔平台；
 *   西端深灰斜坡道（不鏽鋼扶手）＋沿牆往西上升的階梯（側牆藍帶呈鋸齒）到前階平台，YouBike 柱在前。
 * - 世界大樓 W 一樓騎樓：黑色懸挑雨遮＋黑鋼柱、赭紅木格柵牆、赭紅木平台（前緣一階）與黑長凳。
 * - 校門前：圓柱形修剪灌木排、校園地圖看板、矮盆栽、不鏽鋼柱＋紅色拉帶、灰色石材鋪面＋紅磚斜紋；
 *   公車亭、紅綠燈桿＋禁止迴轉牌、紅色路緣。
 * 全部是程序幾何與程序貼圖；照片只作造型參考，未作貼圖。步行高度見 data.ts STAIR_PARTS（gs-*、jr-*、w-deck*）。
 */
import * as THREE from 'three'
import { Batch, canvasTex, rand, type PlazaCtx } from './audPlaza'
import { GATE_OPEN_HALF, GSR, JR, BUILDINGS, GATE_UF, J_FACE, PATHS, J_PODIUM, STAIR_PARTS, W_FACE, clipHalf, frameToWorld, groundHeight, stairBase, type Building, type StairFrame, type StairPart, type Vec2 } from './data'
import { addSolid, distToPolyline } from './geometry'
import { signTexture } from './textures'

/** 前校門尺寸（gate frame，公尺）：照片 14568 以行人 1.7 m 比例量測。ho 拱洞半寬、spring 直牆高、wc 中央門體半寬、
 * hc 頂簷下緣、cornH 頂簷高（上寬下窄外傾）、wing 兩翼外緣、wingH 翼簷下緣、wingCorn 翼簷高 */
export const FRONT_GATE = { ho: GATE_OPEN_HALF, spring: 2.9, wc: 4.2, hc: 9.2, cornH: 2.1, depth: 5.5, wing: 7.4, wingH: 6.0, wingCorn: 1.35 }

const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra })

// ─── 座標框工具 ─────────────────────────────────────────
/** 在局部座標框（U 沿 u、D 沿 n）裡擺方塊與桿件，輸出到世界座標的 Batch */
class FB {
  readonly yaw: number
  constructor(
    readonly b: Batch,
    readonly f: StairFrame,
  ) {
    this.yaw = Math.atan2(-f.u.z, f.u.x)
  }
  w(U: number, D: number): Vec2 {
    return frameToWorld(this.f, U, D)
  }
  gh(U: number, D: number): number {
    const p = this.w(U, D)
    return groundHeight(p.x, p.z)
  }
  v(U: number, y: number, D: number): THREE.Vector3 {
    const p = this.w(U, D)
    return new THREE.Vector3(p.x, y, p.z)
  }
  box(mat: THREE.Material, U0: number, U1: number, y0: number, y1: number, D0: number, D1: number, tile = 1): void {
    const c = this.w((U0 + U1) / 2, (D0 + D1) / 2)
    this.b.boxAt(mat, Math.abs(U1 - U0), Math.abs(y1 - y0), Math.abs(D1 - D0), c.x, (y0 + y1) / 2, c.z, this.yaw, tile)
  }
  /** 八點方塊：底面、頂面高度沿 U 線性變化（bot0/top0 在 U0 端）；D0b/D1b 為 U1 端的 D 範圍（預設同 U0 端） */
  hexa(mat: THREE.Material, U0: number, U1: number, D0: number, D1: number, bot0: number, bot1: number, top0: number, top1: number, D0b = D0, D1b = D1): void {
    if (U0 > U1) {
      ;[U0, U1, bot0, bot1, top0, top1, D0, D0b, D1, D1b] = [U1, U0, bot1, bot0, top1, top0, D0b, D0, D1b, D1]
    }
    if (D0 > D1) {
      ;[D0, D1] = [D1, D0]
      ;[D0b, D1b] = [D1b, D0b]
    }
    const g = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i) + 0.5
      const sy = pos.getY(i) + 0.5
      const sz = pos.getZ(i) + 0.5
      // 局部 +z 對應 −D（往街側），維持右手系，三角面才會朝外
      const da = D0 + (D0b - D0) * sx
      const db = D1 + (D1b - D1) * sx
      const D = db + (da - db) * sz
      const bot = bot0 + (bot1 - bot0) * sx
      const top = top0 + (top1 - top0) * sx
      const p = this.w(U0 + (U1 - U0) * sx, D)
      pos.setXYZ(i, p.x, bot + (top - bot) * sy, p.z)
    }
    g.computeVertexNormals()
    this.b.add(mat, g)
  }
  rod(mat: THREE.Material, a: [number, number, number], c: [number, number, number], r: number, seg = 6): void {
    this.b.rod(mat, this.v(a[0], a[1], a[2]), this.v(c[0], c[1], c[2]), r, seg)
  }
  /** 世界座標圓形障礙（局部 U、D） */
  obs(ctx: PlazaCtx, U: number, D: number, r: number, h?: number): void {
    const p = this.w(U, D)
    ctx.obstacles.push(h === undefined ? { x: p.x, z: p.z, r } : { x: p.x, z: p.z, r, h })
  }
  solid(U0: number, U1: number, D0: number, D1: number): void {
    addSolid([this.w(U0, D0), this.w(U1, D0), this.w(U1, D1), this.w(U0, D1)])
  }
}

// ─── 程序貼圖與材質（首次使用時建立） ─────────────────────────────────────────
/** 米粉色花崗岩方塊：1.2 m 一週期，0.6 × 0.4 m 錯縫方塊＋麻點 */
function graniteTexture(base: string, joint: string | null, seed: number): THREE.CanvasTexture {
  const S = 256
  return canvasTex(S, S, g => {
    const r = rand(seed)
    g.fillStyle = base
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 2600; i++) {
      const v = r()
      g.fillStyle = v < 0.45 ? 'rgba(70,52,44,0.22)' : v < 0.8 ? 'rgba(255,248,240,0.25)' : 'rgba(30,25,22,0.3)'
      g.fillRect(r() * S, r() * S, 1 + r() * 1.6, 1 + r() * 1.6)
    }
    if (!joint) return
    const rowH = S / 3
    g.strokeStyle = joint
    g.lineWidth = 2
    for (let k = 0; k <= 3; k++) {
      g.beginPath()
      g.moveTo(0, k * rowH)
      g.lineTo(S, k * rowH)
      g.stroke()
      const off = k % 2 ? S / 4 : 0
      for (let x = off; x <= S; x += S / 2) {
        g.beginPath()
        g.moveTo(x, k * rowH)
        g.lineTo(x, (k + 1) * rowH)
        g.stroke()
      }
    }
    // 方塊間細微色差
    for (let k = 0; k < 3; k++)
      for (let c = 0; c < 3; c++) {
        g.fillStyle = r() < 0.5 ? 'rgba(255,240,230,0.08)' : 'rgba(90,60,50,0.06)'
        g.fillRect(c * (S / 2) - (k % 2 ? S / 4 : 0), k * rowH, S / 2, rowH)
      }
  })
}
/** 新聞大樓擋土牆：2 m × 1.1 m 一週期，粉白底＋上緣石板藍凸帶 */
function podiumTexture(): THREE.CanvasTexture {
  return canvasTex(256, 140, g => {
    const r = rand(5)
    g.fillStyle = '#efdcd7'
    g.fillRect(0, 0, 256, 140)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(160,120,110,0.10)' : 'rgba(255,255,255,0.18)'
      g.fillRect(r() * 256, r() * 140, 2, 2)
    }
    g.fillStyle = '#7f95a3'
    g.fillRect(0, 0, 256, 4)
    g.fillStyle = '#50697a'
    g.fillRect(0, 4, 256, 17)
    g.fillStyle = 'rgba(120,90,86,0.35)'
    g.fillRect(0, 21, 256, 4)
    g.strokeStyle = 'rgba(170,140,132,0.4)'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(128, 25)
    g.lineTo(128, 140)
    g.stroke()
  })
}
/** 樓梯塔：2 m × 3.4 m（一層）淡青綠面板＋白色樓板帶 */
function towerTexture(): THREE.CanvasTexture {
  return canvasTex(128, 218, g => {
    g.fillStyle = '#a5d6cf'
    g.fillRect(0, 0, 128, 218)
    g.fillStyle = 'rgba(255,255,255,0.22)'
    g.fillRect(0, 30, 128, 60)
    g.strokeStyle = '#86bdb6'
    g.lineWidth = 2
    for (const x of [0, 64, 128]) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x, 218)
      g.stroke()
    }
    g.fillStyle = '#f4f3ef'
    g.fillRect(0, 0, 128, 18)
  })
}
/** 赭紅木格柵：4 m × 4.4 m 一面（直向木條＋兩道橫檔） */
function slatTexture(): THREE.CanvasTexture {
  return canvasTex(512, 512, g => {
    const r = rand(17)
    g.fillStyle = '#3a1913'
    g.fillRect(0, 0, 512, 512)
    const n = 28
    for (let i = 0; i < n; i++) {
      const x = (512 / n) * i
      const tone = 0.88 + r() * 0.2
      g.fillStyle = `rgb(${Math.round(140 * tone)},${Math.round(62 * tone)},${Math.round(46 * tone)})`
      g.fillRect(x + 2, 0, 512 / n - 6, 512)
    }
    g.fillStyle = '#5a271d'
    for (const y of [150, 330]) g.fillRect(0, y, 512, 10)
  })
}
function plankTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, g => {
    const r = rand(23)
    g.fillStyle = '#4a2018'
    g.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 18) {
      const tone = 0.85 + r() * 0.25
      g.fillStyle = `rgb(${Math.round(128 * tone)},${Math.round(56 * tone)},${Math.round(42 * tone)})`
      g.fillRect(0, y + 1, 256, 15)
    }
  })
}
function leafTexture(seed: number, a: string, b: string): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    const r = rand(seed)
    g.fillStyle = a
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 520; i++) {
      g.fillStyle = r() < 0.55 ? b : 'rgba(20,40,16,0.35)'
      g.beginPath()
      g.arc(r() * 128, r() * 128, 1.5 + r() * 3, 0, Math.PI * 2)
      g.fill()
    }
  })
}
/** 灰色石材鋪面：2.4 m 一週期（0.6 m 方塊） */
function pavingTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, g => {
    const r = rand(31)
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const t = 160 + Math.round(r() * 22)
        g.fillStyle = `rgb(${t},${t - 3},${t - 8})`
        g.fillRect(i * 64, j * 64, 64, 64)
      }
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(60,58,55,0.18)' : 'rgba(255,255,255,0.18)'
      g.fillRect(r() * 256, r() * 256, 1.5, 1.5)
    }
    g.strokeStyle = '#85827c'
    g.lineWidth = 2
    for (let k = 0; k <= 4; k++) {
      g.beginPath()
      g.moveTo(0, k * 64)
      g.lineTo(256, k * 64)
      g.moveTo(k * 64, 0)
      g.lineTo(k * 64, 256)
      g.stroke()
    }
  })
}
/** 紅磚人字斜紋：1.2 m 一週期 */
function herringboneTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, g => {
    const r = rand(37)
    g.fillStyle = '#6e3a2c'
    g.fillRect(0, 0, 256, 256)
    const L = 42
    const W = 21
    for (let y = -64; y < 320; y += W)
      for (let x = -64; x < 320; x += 2 * W) {
        for (const [dx, dy, rot] of [
          [0, 0, Math.PI / 4],
          [W, 0, -Math.PI / 4],
        ] as [number, number, number][]) {
          const t = 0.85 + r() * 0.25
          g.save()
          g.translate(x + dx + ((y / W) % 2) * W, y + dy)
          g.rotate(rot)
          g.fillStyle = `rgb(${Math.round(168 * t)},${Math.round(76 * t)},${Math.round(56 * t)})`
          g.fillRect(-L / 2 + 1, -W / 2 + 1, L - 2, W - 2)
          g.restore()
        }
      }
  })
}
/** 洞內西側：紅磚牆＋綠色腰牆＋警衛窗（寬 3.6 m × 高 2.6 m） */
function guardWallTexture(): THREE.CanvasTexture {
  return canvasTex(360, 260, g => {
    const r = rand(41)
    g.fillStyle = '#d9d2c6'
    g.fillRect(0, 0, 360, 260)
    for (let y = 0; y < 170; y += 8)
      for (let x = (y / 8) % 2 ? -12 : 0; x < 360; x += 24) {
        const t = 0.85 + r() * 0.25
        g.fillStyle = `rgb(${Math.round(160 * t)},${Math.round(78 * t)},${Math.round(60 * t)})`
        g.fillRect(x + 1, y + 1, 22, 6)
      }
    g.fillStyle = '#47715a'
    g.fillRect(0, 170, 360, 90)
    g.fillStyle = '#e8e6e0'
    g.fillRect(130, 34, 120, 92)
    g.fillStyle = '#2c3b48'
    g.fillRect(136, 40, 108, 80)
    g.fillStyle = 'rgba(200,225,240,0.35)'
    g.fillRect(140, 44, 46, 72)
  })
}
function goldSignTexture(): THREE.CanvasTexture {
  const t = canvasTex(1024, 300, g => {
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '700 168px "Noto Serif TC","Noto Serif CJK TC","Noto Sans TC",serif'
    g.fillStyle = 'rgba(70,45,10,0.55)'
    g.fillText('世 新 大 學', 516, 118)
    g.fillStyle = '#d8ad4c'
    g.fillText('世 新 大 學', 512, 112)
    g.font = '600 54px "Sora","Noto Sans TC",sans-serif'
    g.fillStyle = 'rgba(70,45,10,0.55)'
    g.fillText('Shih Hsin University', 514, 252)
    g.fillStyle = '#d8ad4c'
    g.fillText('Shih Hsin University', 512, 250)
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
function mapBoardTexture(): THREE.CanvasTexture {
  const t = canvasTex(512, 352, g => {
    g.fillStyle = '#f4f2ec'
    g.fillRect(0, 0, 512, 352)
    g.fillStyle = '#8d1e2c'
    g.fillRect(0, 0, 512, 54)
    g.fillStyle = '#ffffff'
    g.font = '700 32px "Noto Sans TC",sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('世新大學校園導覽圖', 256, 28)
    g.fillStyle = '#cfe0c0'
    g.fillRect(20, 70, 472, 262)
    g.strokeStyle = '#ffffff'
    g.lineWidth = 9
    g.beginPath()
    g.moveTo(40, 310)
    g.lineTo(200, 240)
    g.lineTo(300, 160)
    g.lineTo(470, 110)
    g.stroke()
    const r = rand(7)
    const cols = ['#e2a59a', '#c97d68', '#f0efe9', '#9fc7c0', '#d9c58a']
    for (let i = 0; i < 16; i++) {
      g.fillStyle = cols[i % cols.length]
      g.fillRect(40 + r() * 400, 80 + r() * 220, 26 + r() * 30, 16 + r() * 22)
    }
    g.fillStyle = '#c0182b'
    g.beginPath()
    g.arc(64, 300, 9, 0, Math.PI * 2)
    g.fill()
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
function noUTurnTexture(): THREE.CanvasTexture {
  const t = canvasTex(128, 128, g => {
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.arc(64, 64, 62, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#d0202a'
    g.lineWidth = 12
    g.beginPath()
    g.arc(64, 64, 55, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = '#111111'
    g.lineWidth = 9
    g.beginPath()
    g.moveTo(48, 98)
    g.lineTo(48, 56)
    g.arc(64, 56, 16, Math.PI, 0)
    g.lineTo(80, 80)
    g.stroke()
    g.fillStyle = '#111111'
    g.beginPath()
    g.moveTo(70, 78)
    g.lineTo(90, 78)
    g.lineTo(80, 94)
    g.fill()
    g.strokeStyle = '#d0202a'
    g.lineWidth = 10
    g.beginPath()
    g.moveTo(26, 26)
    g.lineTo(102, 102)
    g.stroke()
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
function latticeTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    g.clearRect(0, 0, 128, 128)
    g.strokeStyle = '#d9dcd8'
    g.lineWidth = 5
    for (let k = -128; k <= 256; k += 32) {
      g.beginPath()
      g.moveTo(k, 0)
      g.lineTo(k + 128, 128)
      g.moveTo(k + 128, 0)
      g.lineTo(k, 128)
      g.stroke()
    }
  })
}

// ─── 學校外牆（2026-11-03 14714–14776）程序貼圖 ─────────────────────────────────────────
/** 臨街外牆粉色預鑄板：2.7 m × 0.9 m 一片；左緣分縫、繫桿孔、淡灰水漬，中段灰藍細帶（v 0.38–0.53） */
function jPanelTexture(): THREE.CanvasTexture {
  const W = 512
  const H = 171
  return canvasTex(W, H, g => {
    const r = rand(71)
    g.fillStyle = '#e8cfd1'
    g.fillRect(0, 0, W, H)
    for (let i = 0; i < 1600; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(150,120,125,0.10)' : 'rgba(255,255,255,0.16)'
      g.fillRect(r() * W, r() * H, 2, 2)
    }
    // 水漬：由上往下的淡灰長條
    for (let i = 0; i < 7; i++) {
      const x = r() * W
      const w = 6 + r() * 26
      const grd = g.createLinearGradient(0, 0, 0, H)
      grd.addColorStop(0, 'rgba(110,105,108,0.16)')
      grd.addColorStop(1, 'rgba(110,105,108,0)')
      g.fillStyle = grd
      g.fillRect(x, 0, w, H * (0.4 + r() * 0.6))
    }
    // 灰藍細帶
    const y0 = Math.round(H * (1 - 0.53 / 0.9))
    const y1 = Math.round(H * (1 - 0.38 / 0.9))
    g.fillStyle = '#536b7a'
    g.fillRect(0, y0, W, y1 - y0)
    g.fillStyle = 'rgba(255,255,255,0.18)'
    g.fillRect(0, y0, W, 2)
    g.fillStyle = 'rgba(40,40,50,0.25)'
    g.fillRect(0, y1, W, 2)
    // 分縫（左緣）
    g.fillStyle = 'rgba(120,96,102,0.7)'
    g.fillRect(0, 0, 3, H)
    g.fillStyle = 'rgba(255,255,255,0.35)'
    g.fillRect(3, 0, 1, H)
    // 繫桿孔
    for (const [x, y] of [
      [0.22, 0.2],
      [0.71, 0.24],
      [0.46, 0.8],
      [0.9, 0.78],
    ]) {
      g.fillStyle = 'rgba(70,60,66,0.55)'
      g.beginPath()
      g.arc(x * W, y * H, 3.2, 0, Math.PI * 2)
      g.fill()
    }
  })
}
/** 紅灰菱形方磚（邊長 0.3 m、轉 45°）；貼圖一週期 3·√2·0.3＝1.273 m */
export const CHECKER_T = 3 * Math.SQRT2 * 0.3
function checkerTexture(): THREE.CanvasTexture {
  const S = 256
  return canvasTex(S, S, g => {
    const img = g.createImageData(S, S)
    const r = rand(83)
    const k = 3
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const a = ((x + y) / S) * k
        const b = ((x - y) / S) * k + k
        const fa = a - Math.floor(a)
        const fb = b - Math.floor(b)
        const edge = Math.min(fa, 1 - fa, fb, 1 - fb)
        const red = (Math.floor(a) + Math.floor(b)) % 2 === 0
        let c = red ? [168, 98, 98] : [168, 168, 166]
        if (edge < 0.035) c = [128, 124, 120]
        const n = (r() - 0.5) * 16
        const i = (y * S + x) * 4
        img.data[i] = c[0] + n
        img.data[i + 1] = c[1] + n
        img.data[i + 2] = c[2] + n
        img.data[i + 3] = 255
      }
    g.putImageData(img, 0, 0)
  })
}
/** 壓花混凝土地坪（14772–14776）：粉褐、灰米不規則石紋＋淺灰縫，2.4 m 一週期 */
function stampedTexture(): THREE.CanvasTexture {
  const S = 256
  return canvasTex(S, S, g => {
    const r = rand(97)
    g.fillStyle = '#c9bab2'
    g.fillRect(0, 0, S, S)
    const n = 6
    const c = S / n
    const P: [number, number][][] = []
    for (let i = 0; i < n; i++) {
      P.push([])
      for (let j = 0; j < n; j++) P[i].push([(r() - 0.5) * c * 0.55, (r() - 0.5) * c * 0.55])
    }
    const pt = (i: number, j: number): [number, number] => {
      const q = P[((i % n) + n) % n][((j % n) + n) % n]
      return [i * c + q[0], j * c + q[1]]
    }
    const tones = ['#c99a8c', '#b98e82', '#cdb7ab', '#ad9f99', '#d4a796', '#bfa9a0']
    for (const ox of [-S, 0, S])
      for (const oy of [-S, 0, S])
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)]
            g.fillStyle = tones[(i * 7 + j * 3) % tones.length]
            g.beginPath()
            q.forEach(([x, y], k) => (k ? g.lineTo(x + ox, y + oy) : g.moveTo(x + ox, y + oy)))
            g.closePath()
            g.fill()
            g.strokeStyle = '#e1dbd5'
            g.lineWidth = 3
            g.stroke()
          }
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(90,70,60,0.12)' : 'rgba(255,255,255,0.12)'
      g.fillRect(r() * S, r() * S, 2, 2)
    }
  })
}
/** 黃黑斜紋（電線桿護套、YouBike 機櫃基座） */
function stripeTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    g.fillStyle = '#f2c21b'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = '#1d1d1f'
    for (let k = -128; k < 256; k += 64) {
      g.beginPath()
      g.moveTo(k, 0)
      g.lineTo(k + 32, 0)
      g.lineTo(k + 32 + 128, 128)
      g.lineTo(k + 128, 128)
      g.closePath()
      g.fill()
    }
  })
}
/** 仙丹花：綠葉＋紅花簇 */
function ixoraTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, g => {
    const r = rand(101)
    g.fillStyle = '#3f6a2c'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? '#2f5222' : '#6b9a44'
      g.fillRect(r() * 128, r() * 128, 4, 3)
    }
    for (let i = 0; i < 26; i++) {
      const x = r() * 128
      const y = r() * 128
      g.fillStyle = '#d8322a'
      for (let k = 0; k < 7; k++) g.fillRect(x + (r() - 0.5) * 9, y + (r() - 0.5) * 9, 3, 3)
    }
  })
}
/** 「無菸人行道」告示牌（14755） */
function noSmokeTexture(): THREE.CanvasTexture {
  const t = canvasTex(120, 170, g => {
    g.fillStyle = '#fbfbf7'
    g.fillRect(0, 0, 120, 170)
    g.strokeStyle = '#2e8b57'
    g.lineWidth = 5
    g.strokeRect(3, 3, 114, 164)
    g.strokeStyle = '#d32f2f'
    g.lineWidth = 6
    g.beginPath()
    g.arc(60, 42, 26, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = '#555'
    g.fillRect(40, 39, 34, 7)
    g.fillStyle = '#e07b39'
    g.fillRect(74, 39, 6, 7)
    g.strokeStyle = '#d32f2f'
    g.beginPath()
    g.moveTo(42, 24)
    g.lineTo(78, 60)
    g.stroke()
    g.fillStyle = '#2e7d32'
    g.font = '700 17px "Noto Sans TC",sans-serif'
    g.textAlign = 'center'
    g.fillText('無菸人行道', 60, 92)
    g.fillStyle = '#9aa0a6'
    for (let y = 104; y < 160; y += 9) g.fillRect(14, y, 92 - ((y * 5) % 30), 4)
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
/** 水溝蓋格柵 */
function grateTexture(): THREE.CanvasTexture {
  return canvasTex(64, 64, g => {
    g.fillStyle = '#3c3f42'
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = '#16181a'
    for (let x = 4; x < 64; x += 8) g.fillRect(x, 4, 4, 56)
  })
}
/** 豎直貼面（固定 D、沿 U 由 Ua 到 Ub，底／頂高可沿 U 線性變化），法向朝街側（−n）；uv u＝ua..ub、v 預設 0..1（可逐角指定） */
function faceQuad(F: FB, mat: THREE.Material, Ua: number, Ub: number, D: number, ya0: number, yb0: number, ya1: number, yb1: number, ua: number, ub: number, va0 = 0, vb0 = 0, va1 = 1, vb1 = 1): void {
  const A = F.v(Ua, ya0, D)
  const Bv = F.v(Ub, yb0, D)
  const C = F.v(Ub, yb1, D)
  const Dv = F.v(Ua, ya1, D)
  const nrm = new THREE.Vector3().subVectors(Bv, A).cross(new THREE.Vector3().subVectors(Dv, A))
  const out = nrm.x * -F.f.n.x + nrm.z * -F.f.n.z >= 0
  const P = out ? [A, Bv, C, A, C, Dv] : [A, C, Bv, A, Dv, C]
  const UV = out ? [ua, va0, ub, vb0, ub, vb1, ua, va0, ub, vb1, ua, va1] : [ua, va0, ub, vb1, ub, vb0, ua, va0, ua, va1, ub, vb1]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => [p.x, p.y, p.z]), 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
  g.computeVertexNormals()
  F.b.add(mat, g)
}

let MATS: ReturnType<typeof makeMats> | null = null
function makeMats() {
  const tex = (t: THREE.CanvasTexture, rx: number, ry: number) => {
    t.repeat.set(rx, ry)
    return t
  }
  const podium = podiumTexture()
  return {
    granite: lam(0xffffff, { map: tex(graniteTexture('#ddb2a3', '#c0907f', 3), 1 / 1.2, 1 / 1.2) }),
    graniteDark: lam(0xffffff, { map: tex(graniteTexture('#a08b80', null, 9), 1 / 1.2, 1 / 1.2) }),
    graniteRib: lam(0xffffff, { map: tex(graniteTexture('#8d786e', null, 13), 1 / 1.2, 1 / 1.2) }),
    plaster: lam(0x9a978f, { emissive: 0xb0aca4, side: THREE.DoubleSide }),
    podiumTex: podium,
    blue: lam(0x50697a),
    terrace: lam(0x5d6b45),
    tower: lam(0xffffff, { map: tex(towerTexture(), 1 / 2, 1 / J_PODIUM.floor) }),
    white: lam(0xf1f0ec),
    steel: lam(0x6b7075),
    steelDark: lam(0x4c5054),
    stainless: lam(0xc9cdd0),
    black: lam(0x232426),
    darkGlass: lam(0x2a3640),
    glass: lam(0x9fb6c0, { transparent: true, opacity: 0.35, depthWrite: false }),
    rampGray: lam(0x5e6064),
    stepGray: lam(0xb6b3ad),
    nose: lam(0x6d6c69),
    slat: lam(0xffffff, { map: slatTexture() }),
    plank: lam(0xffffff, { map: tex(plankTexture(), 1 / 2.5, 1 / 2.5) }),
    topiary: lam(0xffffff, { map: leafTexture(51, '#355c27', '#5c8a3c') }),
    shrub: lam(0xffffff, { map: leafTexture(53, '#3d6a2c', '#6c9a45') }),
    pot: lam(0x5b5a57),
    red: lam(0xb03a32),
    yellow: lam(0xe0a92a),
    lattice: lam(0xffffff, { map: latticeTexture(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide }),
    paving: lam(0xffffff, { map: tex(pavingTexture(), 1 / 2.4, 1 / 2.4) }),
    herring: lam(0xffffff, { map: tex(herringboneTexture(), 1 / 1.2, 1 / 1.2) }),
    // 學校外牆（14714–14776）
    plinth: lam(0x3f5463),
    wallCap: lam(0x4b5f6c),
    panel: lam(0xffffff, { map: jPanelTexture() }),
    panelPlain: lam(0xe7cdcf),
    checker: lam(0xffffff, { map: tex(checkerTexture(), 1 / CHECKER_T, 1 / CHECKER_T) }),
    // J 框與校門框兩片菱形磚在 J 東南角前重疊：J 框那片固定蓋在上面，避免兩種角度的花紋互相閃爍
    checkerJ: lam(0xffffff, { map: tex(checkerTexture(), 1 / CHECKER_T, 1 / CHECKER_T), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    curbYellow: lam(0xd9a72c),
    stamped: lam(0xffffff, { map: tex(stampedTexture(), 1 / 2.4, 1 / 2.4) }),
    terrazzo: lam(0xffffff, { map: tex(graniteTexture('#c4c1bb', null, 17), 1 / 1.2, 1 / 1.2) }),
    grate: lam(0xffffff, { map: tex(grateTexture(), 1 / 0.6, 1 / 0.4) }),
    stripe: lam(0xffffff, { map: tex(stripeTexture(), 1 / 0.6, 1 / 0.6) }),
    ixora: lam(0xffffff, { map: ixoraTexture() }),
    noSmoke: lam(0xffffff, { map: noSmokeTexture() }),
    planter: lam(0x8e9193),
    concrete: lam(0xa7a7a2),
    tpc: lam(0x9a9e9f),
    orange: lam(0xe8641e),
    tyre: lam(0x1c1c1e),
    pvc: lam(0xe9e8e3),
    paint: lam(0xf1f0eb, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
  }
}
function mats() {
  return (MATS ??= makeMats())
}
/** 擋土牆材質：飾帶對齊 J 基座高程（prism 側面 v＝1−深度；meterBox 側面 v＝自底起算公尺） */
function podiumMat(kind: 'prism' | 'box', y0: number, ref: number): THREE.MeshLambertMaterial {
  const t = mats().podiumTex.clone()
  t.needsUpdate = true
  if (kind === 'prism') {
    t.repeat.set(1 / 2, -1 / 1.1)
    t.offset.set(0, (1 + y0 - ref) / 1.1)
  } else {
    t.repeat.set(1 / 2, 1 / 1.1)
    t.offset.set(0, (y0 - ref) / 1.1)
  }
  return lam(0xffffff, { map: t })
}
/** J 基座高程＝輪廓頂點地面最低值（與 world.ts baseOf 相同） */
function jBase(): number {
  const J = BUILDINGS.find(b => b.id === 'J')
  return J ? Math.min(...J.pts.map(p => groundHeight(p.x, p.z))) : groundHeight(J_FACE.o.x, J_FACE.o.z)
}
const part = (id: string): StairPart => STAIR_PARTS.find(s => s.id === id)!

function shapeOf(pts: Vec2[]): THREE.Shape {
  const s = new THREE.Shape()
  pts.forEach((p, i) => (i === 0 ? s.moveTo(p.x, -p.z) : s.lineTo(p.x, -p.z)))
  s.closePath()
  return s
}
function prismParts(pts: Vec2[], y0: number, y1: number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const geo = new THREE.ExtrudeGeometry(shapeOf(pts), { depth: y1 - y0, bevelEnabled: false })
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, y0, 0)
  const out: THREE.BufferGeometry[] = []
  for (const gr of geo.groups.slice(0, 2)) {
    const p = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'uv']) {
      const a = geo.getAttribute(name) as THREE.BufferAttribute
      p.setAttribute(name, new THREE.BufferAttribute((a.array as Float32Array).slice(gr.start * a.itemSize, (gr.start + gr.count) * a.itemSize), a.itemSize))
    }
    out.push(p)
  }
  geo.dispose()
  return [out[0], out[1]]
}

// ─── 前校門 ─────────────────────────────────────────
/** 前校門石造門體（gate frame 原點、局部 x＝U、局部 z＝−D）；回傳需要遮擋判定的網格 */
export function addFrontGate(ctx: PlazaCtx): THREE.Mesh[] {
  const M = mats()
  const G = FRONT_GATE
  const a = GATE_UF.o
  const gate = new THREE.Group()
  const B = new Batch()
  const box = (mat: THREE.Material, U0: number, U1: number, y0: number, y1: number, D0: number, D1: number) => B.box(mat, Math.min(U0, U1), Math.max(U0, U1), y0, y1, -D1, -D0)
  const { ho, spring: sp, wc, hc, depth } = G
  // 中央門體：拱洞＝直牆 sp＋半圓 ho
  const s = new THREE.Shape()
  s.moveTo(-wc, 0)
  s.lineTo(-ho, 0)
  s.lineTo(-ho, sp)
  s.absarc(0, sp, ho, Math.PI, 0, true)
  s.lineTo(ho, 0)
  s.lineTo(wc, 0)
  s.lineTo(wc, hc)
  s.lineTo(-wc, hc)
  s.closePath()
  const body = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 28 })
  body.translate(0, 0, -depth)
  B.add(M.granite, body)
  // 拱圈（深色花崗岩，凸出 0.28 m）
  const rw = 0.55
  const ring = new THREE.Shape()
  ring.moveTo(-ho - rw, 0)
  ring.lineTo(-ho - rw, sp)
  ring.absarc(0, sp, ho + rw, Math.PI, 0, true)
  ring.lineTo(ho + rw, 0)
  ring.lineTo(ho, 0)
  ring.lineTo(ho, sp)
  ring.absarc(0, sp, ho, 0, Math.PI, false)
  ring.lineTo(-ho, 0)
  ring.closePath()
  B.add(M.graniteDark, new THREE.ExtrudeGeometry(ring, { depth: 0.28, bevelEnabled: false, curveSegments: 28 }))
  /** 上寬下窄的外傾厚簷（側剖面 D–y 沿 U 擠出）：Db 背面、Df0 下緣前面、Df1 上緣前面 */
  const flare = (mat: THREE.Material, U0: number, U1: number, yb: number, yt: number, Db: number, Df0: number, Df1: number, lip = 0.2) => {
    const sh = new THREE.Shape()
    sh.moveTo(Db, yb)
    sh.lineTo(Db, yt)
    sh.lineTo(Df1, yt)
    sh.lineTo(Df1, yt - lip)
    sh.lineTo(Df0, yb + 0.22)
    sh.lineTo(Df0, yb)
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: U1 - U0, bevelEnabled: false })
    g.rotateY(Math.PI / 2)
    g.translate(U0, 0, 0)
    B.add(mat, g)
  }
  const pil = 0.7
  for (const k of [-1, 1]) {
    // 中央門體外緣壁柱、兩翼外緣壁柱（含柱礎）
    // 壁柱外側面多出 2 cm：若與門體側面同在 ±wc，翼牆以上那段會共平面閃爍
    box(M.graniteDark, k * (wc - pil), k * (wc + 0.02), 0, hc, -0.3, 0.4)
    box(M.graniteDark, k * (wc - pil - 0.08), k * (wc + 0.08), 0, 0.7, -0.4, 0.45)
    // 翼牆主體只伸進外緣壁柱 0.3 m：若同樣做到 G.wing，兩者外端面完全重疊、遠看會互搶深度而閃爍
    box(M.granite, k * wc, k * (G.wing - 0.3), 0, G.wingH, 0.15, 2.9)
    box(M.graniteDark, k * (G.wing - 0.6), k * G.wing, 0, G.wingH, 0.0, 2.95)
    box(M.graniteDark, k * wc, k * (G.wing + 0.06), 0, 0.55, 0.05, 2.98)
    // 翼簷＋直肋
    const w0 = k < 0 ? -G.wing - 0.35 : wc - 0.3
    const w1 = k < 0 ? -wc + 0.3 : G.wing + 0.35
    flare(M.graniteDark, w0, w1, G.wingH, G.wingH + G.wingCorn, 3.2, 0.0, -0.62)
    for (const a of [5.1, 6.6]) flare(M.graniteRib, k * a - 0.08, k * a + 0.08, G.wingH + 0.02, G.wingH + G.wingCorn - 0.2, 0.5, -0.07, -0.69, 0.05)
  }
  // 頂簷＋直肋
  flare(M.graniteDark, -wc - 0.35, wc + 0.35, hc, hc + G.cornH, depth + 0.2, -0.35, -1.15)
  for (const U of [-3.25, -1.65, 0, 1.65, 3.25]) flare(M.graniteRib, U - 0.09, U + 0.09, hc + 0.02, hc + G.cornH - 0.22, 0.2, -0.43, -1.23, 0.05)
  // 拱頂圓形徽飾
  const yMed = sp + ho + rw + 0.36
  const med = new THREE.CylinderGeometry(0.36, 0.36, 0.12, 32)
  med.rotateX(Math.PI / 2)
  med.translate(0, yMed, 0.06)
  B.add(M.graniteDark, med)
  const halo = new THREE.TorusGeometry(0.27, 0.035, 6, 32)
  halo.translate(0, yMed, 0.13)
  B.add(lam(0xc9a046), halo)
  // 門洞內：白色拱頂與牆面（照片 14568）
  const vault = new THREE.CylinderGeometry(ho - 0.012, ho - 0.012, depth - 0.04, 28, 1, true, Math.PI / 2, Math.PI)
  vault.rotateX(Math.PI / 2)
  vault.translate(0, sp, -depth / 2)
  B.add(M.plaster, vault)
  const meshes = B.flush(gate)
  // 金色貼字、LED、洞內牆面
  const sign = ctx.signPlane(goldSignTexture(), 4.9, 1.44)
  sign.position.set(0, hc - 1.05, 0.012)
  const led = ctx.signPlane(signTexture('歡迎蒞臨世新大學', { color: '#ff4b3a', bg: '#1a1a1a', size: 120 }), 1.8, 0.3)
  // 跑馬燈掛在門洞與隧道交接處（192836）
  led.position.set(0, sp + ho * 0.66, -(depth - 0.35))
  const guard = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), lam(0xffffff, { map: guardWallTexture() }))
  guard.rotation.y = Math.PI / 2
  guard.position.set(-ho + 0.03, 1.3, -3.0)
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.05),
    lam(0xffffff, {
      map: canvasTex(150, 105, g => {
        g.fillStyle = '#2b2d30'
        g.fillRect(0, 0, 150, 105)
        g.fillStyle = '#f2f0ea'
        g.fillRect(6, 6, 138, 93)
        g.fillStyle = '#8d1e2c'
        g.fillRect(6, 6, 138, 16)
        g.fillStyle = '#9aa3ab'
        for (let y = 30; y < 92; y += 10) g.fillRect(14, y, 60 + ((y * 7) % 50), 4)
      }),
    }),
  )
  board.rotation.y = -Math.PI / 2
  board.position.set(ho - 0.03, 1.65, -2.6)
  gate.add(sign, led, guard, board)
  gate.position.set(a.x, groundHeight(a.x, a.z), a.z)
  gate.rotation.y = Math.atan2(-GATE_UF.u.z, GATE_UF.u.x)
  ctx.scene.add(gate)
  // 拱腳與兩翼：圓形障礙。隧道 7 m 寬、門洞 4.4 m，拱腳擋住門洞以外的部分
  const F = new FB(B, GATE_UF)
  for (const k of [-1, 1]) {
    for (let D = 0.3; D <= depth - 0.9; D += 0.7) F.obs(ctx, k * 3.0, D, 0.8)
    for (let U = wc + 0.6; U <= G.wing - 0.3; U += 0.8) F.obs(ctx, k * U, 0.85, 0.7)
  }
  for (const m of meshes) m.userData.num = '01'
  return meshes
}

// ─── 新聞大樓 J：擋土基座、樓梯塔 ─────────────────────────────────────────
/** J 主體（基座上退縮的量體）輪廓 */
export function jMassPoly(pts: Vec2[]): Vec2[] {
  const f = J_FACE
  return clipHalf(pts, { x: f.o.x + f.n.x * J_PODIUM.setMass, z: f.o.z + f.n.z * J_PODIUM.setMass }, f.n)
}
/** 基座兩階、頂上灌木、東端樓梯塔與陽台；加在 J 的建物群組內 */
export function addJPodium(g: THREE.Group, b: Building, base: number, top: number): THREE.Mesh[] {
  const M = mats()
  const P = J_PODIUM
  const f = J_FACE
  const at = (k: number) => ({ x: f.o.x + f.n.x * k, z: f.o.z + f.n.z * k })
  const y0 = base - 0.6
  const wallMat = podiumMat('prism', y0, base)
  const out: THREE.Mesh[] = []
  const tiers: [Vec2[], number][] = [
    [b.pts, P.low],
    [clipHalf(b.pts, at(P.setUpper), f.n), P.high],
    [clipHalf(b.pts, { x: f.o.x - f.u.x * 3, z: f.o.z - f.u.z * 3 }, f.u), P.high],
  ]
  for (const [poly, h] of tiers) {
    if (poly.length < 3) continue
    const [caps, sides] = prismParts(poly, y0, base + h)
    for (const m of [new THREE.Mesh(sides, wallMat), new THREE.Mesh(caps, M.terrace)]) {
      m.castShadow = m.receiveShadow = true
      g.add(m)
      out.push(m)
    }
  }
  const B = new Batch()
  const FJ = new FB(B, f)
  const FG = new FB(B, GATE_UF)
  // 前階、後階壓頂（石板藍）
  FJ.box(M.blue, -f.len, -3, base + P.low - 0.06, base + P.low + 0.12, -0.08, 0.28)
  FJ.box(M.blue, -f.len, -3, base + P.high - 0.06, base + P.high + 0.12, P.setUpper - 0.08, P.setUpper + 0.28)
  for (let U = -f.len + 1.35; U < -3.3; U += 2.7) {
    FJ.box(M.blue, U - 0.17, U + 0.17, base + P.low + 0.12, base + P.low + 0.34, -0.03, 0.22)
    FJ.box(M.blue, U - 0.17, U + 0.17, base + P.high + 0.12, base + P.high + 0.34, P.setUpper - 0.03, P.setUpper + 0.22)
  }
  // 後階頂深色欄杆（14722：牆頂欄杆之後才是 J 帶狀窗立面）
  for (let U = -f.len + 0.2; U <= -3.1; U += 1.8) FJ.rod(M.black, [U, base + P.high + 0.12, P.setUpper + 0.12], [U, base + P.high + 1.05, P.setUpper + 0.12], 0.02, 5)
  FJ.rod(M.black, [-f.len + 0.2, base + P.high + 1.05, P.setUpper + 0.12], [-3.1, base + P.high + 1.05, P.setUpper + 0.12], 0.028, 6)
  // 階頂灌木與小樹
  const r = rand(61)
  const ball = (U: number, D: number, y: number, rad: number) => {
    const s = new THREE.IcosahedronGeometry(rad, 1)
    s.scale(1, 0.8, 1)
    const p = FJ.w(U, D)
    s.translate(p.x, y + rad * 0.55, p.z)
    B.add(M.shrub, s)
  }
  for (let U = Math.max(-f.len + 1.2, jrWallStart() + 0.9); U < -3.6; U += 0.9 + r() * 0.7) ball(U, 0.6 + r() * 1.3, base + P.low, 0.45 + r() * 0.3)
  for (let U = -f.len + 1.5; U < -3.6; U += 1.4 + r()) ball(U, P.setUpper + 0.6 + r() * 1.2, base + P.high, 0.55 + r() * 0.35)
  for (const U of [-34, -22, -11]) {
    const p = FJ.w(U, 3.4)
    B.rod(M.steelDark, new THREE.Vector3(p.x, base + P.high, p.z), new THREE.Vector3(p.x, base + P.high + 2.6, p.z), 0.12)
    ball(U, 3.4, base + P.high + 2.1, 1.5)
  }
  // 樓梯塔（gate frame；比主體高一層）：位在新聞大樓東凸塊後方，東面朝校門西側內凹樓梯的頂平台（2026-11-04 街景、14775）
  const T = { U0: -22.9, U1: GSR.jEast, D0: GSR.front, D1: 7.6 }
  const tTop = top + P.floor
  // 塔下基座：凸塊與菱形輪廓之間的縫隙以粉牆補到地面（東面被頂平台與背牆擋住）
  const tb = Math.min(FG.gh(T.U1, T.D0), FG.gh(T.U1, T.D1), FG.gh(T.U0, T.D1)) - 0.6
  FG.box(podiumMat('box', tb, base), T.U0, T.U1, tb, base + P.high, T.D0, T.D1)
  FG.box(M.tower, T.U0, T.U1, base + P.high, tTop, T.D0, T.D1)
  FG.box(M.white, T.U0 - 0.1, T.U1 + 0.1, tTop, tTop + 0.35, T.D0 - 0.1, T.D1 + 0.1)
  for (let k = 1; base + P.high + k * P.floor < tTop - 0.5; k++) {
    const y = base + P.high + k * P.floor
    // 東面（朝校門）陽台
    FG.box(M.white, T.U1, T.U1 + 1.0, y - 0.16, y, T.D0 + 0.3, T.D1 - 0.8)
    FG.box(M.white, T.U1 + 0.92, T.U1 + 1.0, y, y + 1.05, T.D0 + 0.3, T.D1 - 0.8)
    // 正面陽台（懸在東凸塊頂上）
    FG.box(M.white, T.U0 + 0.3, T.U1, y - 0.16, y, T.D0 - 0.75, T.D0)
    FG.box(M.white, T.U0 + 0.3, T.U1, y, y + 1.05, T.D0 - 0.75, T.D0 - 0.67)
  }
  // 頂部白框
  const fy0 = tTop + 0.35
  const fy1 = tTop + 2.2
  for (const [U, D] of [
    [T.U0, T.D0],
    [T.U1 - 0.25, T.D0],
    [T.U0, T.D1 - 0.25],
    [T.U1 - 0.25, T.D1 - 0.25],
  ])
    FG.box(M.white, U, U + 0.25, fy0, fy1, D, D + 0.25)
  FG.box(M.white, T.U0, T.U1, fy1 - 0.3, fy1, T.D0, T.D0 + 0.25)
  FG.box(M.white, T.U0, T.U1, fy1 - 0.3, fy1, T.D1 - 0.25, T.D1)
  FG.box(M.white, T.U0, T.U0 + 0.25, fy1 - 0.3, fy1, T.D0, T.D1)
  FG.box(M.white, T.U1 - 0.25, T.U1, fy1 - 0.3, fy1, T.D0, T.D1)
  // 樓梯塔東面的門（接校門西側樓梯頂平台）
  FG.box(M.darkGlass, T.U1 - 0.02, T.U1 + 0.06, base + P.high, base + P.high + 2.3, GSR.front + 0.2, GSR.back - 0.15)
  FG.box(M.white, T.U1 - 0.02, T.U1 + 0.1, base + P.high + 2.3, base + P.high + 2.45, GSR.front + 0.1, GSR.back - 0.05)
  // 碰撞：塔身（東面退 0.5 m，頂平台才站得到門前）
  FG.solid(T.U0, T.U1 - 0.5, T.D0, T.D1)
  // 主體一樓冷氣室外機（西段）
  for (const U of [-37.5, -35.8, -30.2]) FJ.box(lam(0xd2d2cd), U, U + 0.9, base + P.high, base + P.high + 0.7, P.setMass - 0.45, P.setMass - 0.05)
  for (const m of B.flush(g)) out.push(m)
  return out
}

/** 朝南（往廣場）下的混凝土短梯（14775：校門西翼旁 5 階）＋上方小平台。平台延伸到 Uext（校門西翼牆面）；
 *  兩側不鏽鋼扶手，東側扶手續沿平台東緣到背牆（扶手以東的平台延伸只是花台壓頂，不可走） */
function southFlight(F: FB, M: ReturnType<typeof mats>, s: StairPart, land: StairPart, base: number, Uext: number): void {
  const n = Math.max(2, Math.round(Math.abs(s.h1 - s.h0) / 0.175))
  const lo = base + s.h0
  const hi = base + s.h1
  const yb = Math.min(F.gh(s.x0, s.z0), F.gh(s.x1, s.z0), F.gh(Uext, land.z1)) - 0.3
  for (let k = 1; k <= n; k++) {
    const Da = s.z0 + ((s.z1 - s.z0) * (k - 1)) / n
    const y = lo + ((hi - lo) * k) / n
    F.box(M.stepGray, s.x0, s.x1, yb, y, Da, s.z1)
    F.box(M.nose, s.x0 + 0.03, s.x1 - 0.03, y, y + 0.012, Da, Da + 0.05)
  }
  const lh = base + land.h0
  F.box(M.stepGray, land.x0, Uext, yb, lh, land.z0, land.z1)
  for (const [U, toBack] of [
    [s.x0 + 0.06, false],
    [s.x1 - 0.06, true],
  ] as [number, boolean][]) {
    const pts: [number, number][] = [
      [s.z0 + 0.05, lo],
      [s.z1, hi],
    ]
    if (toBack) pts.push([land.z1 - 0.05, lh])
    for (const [D, y] of pts) F.rod(M.stainless, [U, y, D], [U, y + 0.95, D], 0.025, 6)
    for (let i = 1; i < pts.length; i++) F.rod(M.stainless, [U, pts[i - 1][1] + 0.95, pts[i - 1][0]], [U, pts[i][1] + 0.95, pts[i][0]], 0.032, 6)
  }
}
/** 實心混凝土直跑梯（14765／14775）：梯身側面與高牆同一套粉牆＋灰藍水平帶（同底高 wb → 帶子對齊），
 *  外緣一條斜向灰藍壓頂帶，踏階灰色；平台段同構造。梯身以 0.3 m 寬的直條堆出斜頂，頂緣藏在斜帶後 */
function solidFlight(F: FB, M: ReturnType<typeof mats>, s: StairPart, base: number, wb: number, side: THREE.Material): void {
  const xl = s.h0 <= s.h1 ? s.x0 : s.x1
  const xh = s.h0 <= s.h1 ? s.x1 : s.x0
  const lo = base + Math.min(s.h0, s.h1)
  const hi = base + Math.max(s.h0, s.h1)
  const Umin = Math.min(s.x0, s.x1)
  const Umax = Math.max(s.x0, s.x1)
  const line = (U: number) => (xh === xl ? hi : lo + ((hi - lo) * (U - xl)) / (xh - xl))
  const m = Math.max(1, Math.ceil((Umax - Umin) / 0.3))
  for (let i = 0; i < m; i++) {
    const a = Umin + ((Umax - Umin) * i) / m
    const b = Umin + ((Umax - Umin) * (i + 1)) / m
    F.box(side, a, b, wb, Math.max(line(a), line(b)) - 0.3, s.z0, s.z1)
  }
  // 臨街側面貼一整片 UV 連續（公尺，v 自 wb 起算＝與高牆同一套水平帶）的貼皮，蓋住直條各自重貼的接縫
  const ta = line(Umin) - 0.3
  const tb = line(Umax) - 0.3
  faceQuad(F, side, Umin, Umax, s.z0 - 0.004, wb, wb, ta, tb, Umin, Umax, 0, 0, ta - wb, tb - wb)
  F.hexa(M.blue, Umin, Umax, s.z0 - 0.05, s.z1, line(Umin) - 0.42, line(Umax) - 0.42, line(Umin) + 0.02, line(Umax) + 0.02)
  if (hi - lo < 0.01) {
    F.box(M.stepGray, Umin, Umax, hi - 0.1, hi, s.z0 + 0.04, s.z1)
  } else {
    const n = Math.max(2, Math.round((hi - lo) / 0.175))
    for (let k = 1; k <= n; k++) {
      const ua = xl + ((xh - xl) * (k - 1)) / n
      const ub = xl + ((xh - xl) * k) / n
      const y = lo + ((hi - lo) * k) / n
      F.box(M.stepGray, Math.min(ua, ub), Math.max(ua, ub), y - 0.45, y, s.z0 + 0.04, s.z1)
      F.box(M.nose, Math.min(ua, ua + Math.sign(xh - xl) * 0.05), Math.max(ua, ua + Math.sign(xh - xl) * 0.05), y, y + 0.012, s.z0 + 0.07, s.z1 - 0.03)
    }
  }
  // 外緣不鏽鋼扶手（立柱＋上、中兩道）
  const D = s.z0 + 0.1
  const np = Math.max(1, Math.round((Umax - Umin) / 1.2))
  for (let i = 0; i <= np; i++) {
    const U = Umin + ((Umax - Umin) * i) / np
    F.rod(M.stainless, [U, line(U), D], [U, line(U) + 1.0, D], 0.025, 6)
  }
  F.rod(M.stainless, [Umin, line(Umin) + 1.0, D], [Umax, line(Umax) + 1.0, D], 0.032, 6)
  F.rod(M.stainless, [Umin, line(Umin) + 0.5, D], [Umax, line(Umax) + 0.5, D], 0.02, 5)
}
export function addGateStairs(ctx: PlazaCtx): void {
  const M = mats()
  ctx.capture('obj:gate-stair', '校門西側樓梯與高牆', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const R = GSR
    const gb = stairBase(part('gs-1'))
    // 背牆：新聞大樓東凸塊（U jEast）與校門西翼（U −7.6）之間、內凹廣場後方的擋土高牆（2026-11-04 街景、14775）
    // 頂高＝樓梯頂平台＝J 後階頂；樓梯整段貼在背牆前、位於 J 前緣與臨街斜坡之後
    const wt = gb + part('gs-top').h0
    const W0 = R.jEast - 0.1
    const W1 = -7.6
    const WD1 = 9.6
    const wb = Math.min(F.gh(W0, R.back), F.gh(W1, R.back)) - 0.6
    const wallMat = podiumMat('box', wb, jBase())
    F.box(wallMat, W0, W1, wb, wt, R.back, WD1)
    F.box(M.blue, W0 - 0.1, W1 + 0.1, wt - 0.06, wt + 0.14, R.back - 0.14, R.back + 0.3)
    F.box(M.terrace, W0 + 0.05, W1 - 0.05, wt - 0.05, wt + 0.03, R.back + 0.3, WD1)
    for (const [U, D, r] of [
      [-9.4, 3.6, 0.6],
      [-10.9, 4.1, 0.75],
      [-12.6, 3.5, 0.55],
      [-14.3, 4.0, 0.7],
      [-16.2, 3.7, 0.6],
    ]) {
      const sh = new THREE.IcosahedronGeometry(r, 1)
      sh.scale(1, 0.8, 1)
      const p = F.w(U, D)
      sh.translate(p.x, wt + r * 0.5, p.z)
      B.add(M.shrub, sh)
    }
    for (let U = -15.4; U < -7.9; U += 2.5) F.box(M.blue, U - 0.17, U + 0.17, wt + 0.14, wt + 0.36, R.back - 0.12, R.back + 0.2)
    // 上層退縮牆（樓梯頂之上再一層，灰藍壓頂，頂上樹林）
    F.box(podiumMat('box', wt, jBase()), W0, W1, wt, wt + 1.5, R.back + 2.1, WD1)
    F.box(M.blue, W0 - 0.1, W1 + 0.1, wt + 1.44, wt + 1.62, R.back + 1.96, WD1)
    // 玩家碰撞半徑 0.9 m：背牆面在 D back，碰撞面退到 back＋0.55，主跑梯面（D front..back）上才留得出通行寬度
    F.solid(W0, W1, R.back + 0.55, WD1)
    // 14775：校門西翼旁 5 階朝南短梯＋小平台，再一跑貼背牆的實心混凝土直跑梯往西爬到樓梯塔東面門前的頂平台
    southFlight(F, M, part('gs-1'), part('gs-mid'), gb, -7.45)
    for (const id of ['gs-2', 'gs-top']) solidFlight(F, M, part(id), gb, wb, wallMat)
    // 短梯與校門西翼之間的小花台（仙丹花）
    {
      const s1 = part('gs-1')
      const U0 = s1.x1 + 0.05
      const U1 = -7.5
      const g0 = F.gh((U0 + U1) / 2, s1.z0) + 0.14
      F.box(M.planter, U0, U1, g0 - 0.1, g0 + 0.5, s1.z0 + 0.05, s1.z1 - 0.02)
      for (const D of [s1.z0 + 0.35, s1.z0 + 0.85]) {
        const sh = new THREE.IcosahedronGeometry(0.28, 1)
        sh.scale(1, 0.75, 1)
        const p = F.w((U0 + U1) / 2, D)
        sh.translate(p.x, g0 + 0.66, p.z)
        B.add(M.ixora, sh)
      }
    }
    // 白色落水管（14775）：凸塊東面與背牆交接處垂直落下，底部沿凸塊東面牆腳往街側轉
    {
      const U = R.jEast + 0.15
      const D = R.front - 0.12
      const g1 = F.gh(U, D) + 0.14
      const g2 = F.gh(U, -1.2) + 0.14
      F.rod(M.pvc, [U, wt + 0.9, D], [U, g1 + 0.3, D], 0.055, 8)
      F.rod(M.pvc, [U, g1 + 0.3, D], [U, g2 + 0.3, -1.2], 0.055, 8)
      F.rod(M.pvc, [U, g2 + 0.3, -1.2], [U + 0.1, g2 + 0.05, -1.45], 0.055, 8)
    }
    // 頂平台格柵圍籠：西側是樓梯塔東面（門），東側接主跑梯；街側與背牆側上半部格柵
    const top = wt
    const s = part('gs-top')
    const cy = top + 2.6
    for (const D of [s.z0, s.z1 - 0.12]) F.box(M.steelDark, s.x1 - 0.12, s.x1, top, cy, D, D + 0.12)
    F.box(M.lattice, s.x0 + 0.02, s.x1 - 0.12, top + 1.0, cy, s.z0 + 0.02, s.z0 + 0.06)
    F.box(M.lattice, s.x0 + 0.02, s.x1 - 0.12, top + 1.0, cy, s.z1 - 0.06, s.z1 - 0.02)
    F.box(M.steelDark, s.x0, s.x1 + 0.05, cy, cy + 0.12, s.z0 - 0.05, s.z1)
    B.flush(ctx.scene)
  })
  // 樓梯起點旁矮盆栽、街側不鏽鋼柱＋紅色拉帶
  ctx.capture('obj:gate-planters', '校門西側花台、花盒與立牌', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    // 凹處廣場：東凸塊前一排 4 個小花盒＋白色立牌（2026-11-04 街景）
    for (let i = 0; i < 4; i++) {
      const U = -16.6 + i * 0.8
      const D = -2.2
      const g0 = F.gh(U, D) + 0.14
      F.box(M.planter, U - 0.35, U + 0.35, g0, g0 + 0.32, D - 0.2, D + 0.2)
      for (const a of [-0.17, 0.17]) {
        const sh = new THREE.IcosahedronGeometry(0.2, 1)
        sh.scale(1, 0.8, 1)
        const p = F.w(U + a, D)
        sh.translate(p.x, g0 + 0.42, p.z)
        B.add(M.shrub, sh)
      }
      F.obs(ctx, U, D, 0.35, 0.6)
    }
    {
      const U = -13.4
      const D = -2.4
      const g0 = F.gh(U, D) + 0.14
      F.box(M.steelDark, U - 0.33, U + 0.33, g0, g0 + 0.95, D - 0.04, D + 0.04)
      F.box(M.white, U - 0.3, U + 0.3, g0 + 0.2, g0 + 0.92, D - 0.05, D + 0.05)
      F.obs(ctx, U, D, 0.3)
    }
    for (const [U, D] of [
      [-6.2, -3.9],
      [-11.6, -4.2],
    ]) {
      const g0 = F.gh(U, D) + 0.14
      F.box(M.planter, U - 0.5, U + 0.5, g0 - 0.1, g0 + 0.55, D - 0.28, D + 0.28)
      F.box(M.yellow, U - 0.51, U + 0.51, g0 + 0.4, g0 + 0.47, D - 0.29, D + 0.29)
      for (const a of [-0.28, 0, 0.28]) {
        const sh = new THREE.IcosahedronGeometry(0.3, 1)
        sh.scale(1, 0.75, 1)
        const p = F.w(U + a, D)
        sh.translate(p.x, g0 + 0.72, p.z)
        B.add(M.ixora, sh)
      }
      F.obs(ctx, U - 0.3, D, 0.4, 0.95)
      F.obs(ctx, U + 0.3, D, 0.4, 0.95)
    }
    B.flush(ctx.scene)
  })
  ctx.capture('obj:gate-belt', '不鏽鋼柱與紅色拉帶', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const posts: number[] = []
    for (let U = -8.4; U >= -16.5; U -= 1.6) posts.push(U)
    posts.forEach((U, i) => {
      const g0 = F.gh(U, -4.7)
      F.rod(M.stainless, [U, g0, -4.7], [U, g0 + 0.95, -4.7], 0.04, 10)
      F.box(M.stainless, U - 0.16, U + 0.16, g0, g0 + 0.04, -4.86, -4.54)
      if (i) {
        const U0 = posts[i - 1]
        F.hexa(M.red, U0, U, -4.71, -4.69, F.gh(U0, -4.7) + 0.82, g0 + 0.82, F.gh(U0, -4.7) + 0.88, g0 + 0.88)
      }
    })
    for (let U = -8.4; U >= -16.5; U -= 0.8) F.obs(ctx, U, -4.7, 0.3, 0.95)
    B.flush(ctx.scene)
  })
}

// ─── 新聞大樓臨街長斜坡（193441／193445／193454／193457／193500） ─────────────────────────────────────────
/** 禁止停車標誌：藍底紅圈紅斜線 */
function noParkTexture(): THREE.CanvasTexture {
  const t = canvasTex(128, 128, g => {
    g.clearRect(0, 0, 128, 128)
    g.fillStyle = '#d42a2a'
    g.beginPath()
    g.arc(64, 64, 62, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#1f5fae'
    g.beginPath()
    g.arc(64, 64, 50, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = '#d42a2a'
    g.lineWidth = 12
    g.beginPath()
    g.moveTo(30, 30)
    g.lineTo(98, 98)
    g.stroke()
  })
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  return t
}
/** 坡旁牆高出坡面高度與加高段起點（坡面＋JR_WALL 超過前階頂處） */
const JR_WALL = 2.0
function jrWallStart(): number {
  return JR.foot - ((JR.foot - JR.top) * (JR.rise - JR_WALL)) / JR.rise
}
export function addJWestStair(ctx: PlazaCtx): void {
  const M = mats()
  const pink = lam(0xe6c8c1)
  const cap = M.wallCap
  const grey = lam(0x9c9b96)
  ctx.capture('obj:J-west-stair', '新聞大樓臨街長斜坡與西端階梯', () => {
    const B = new Batch()
    const F = new FB(B, J_FACE)
    // 沿 J 西側往北的階梯用轉 90° 的座標框（局部 x＝D、局部 z＝−U）
    const f = J_FACE
    const F2 = new FB(B, { o: f.o, u: f.n, n: { x: -f.u.x, z: -f.u.z } })
    const jb = stairBase(part('jr-ramp'))
    const yb = Math.min(F.gh(JR.end, -2.4), F.gh(JR.foot, -2.4), F.gh(JR.stairX0, JR.upD1)) - 0.45
    const yTop = jb + JR.rise
    const yUp = jb + JR.up
    const hAt = (U: number) => jb + (U >= JR.foot ? 0 : U <= JR.top ? JR.rise : (JR.rise * (JR.foot - U)) / (JR.foot - JR.top))
    const { d0, d1 } = JR
    // 坡面（深灰）＋坡頂平台
    F.hexa(M.rampGray, JR.top, JR.foot, d0, d1, yb, yb, yTop + 0.04, jb + 0.04)
    F.box(M.rampGray, JR.end, JR.top, yb, yTop + 0.04, d0, d1)
    // 臨街外牆（14714–14765）：深石板藍勒腳＋逐層退縮的粉色預鑄板（灰藍細帶、深灰壓簷＋托塊）；
    // 牆頂隨牆後坡面分段升高（每段 2.7 m＝一片預鑄板；東段 1 層、中段 2 層、西段 3 層），頂上深灰扶手
    const Dp = d0 - 0.5
    const PL = 1.05
    const PH = 0.9
    const CAP = 0.2
    const PITCH = PH + CAP
    const sw = (U: number) => F.gh(U, Dp - 0.3)
    const tiersAt = (U: number) => Math.max(1, Math.ceil((hAt(U) + 1.0 - sw(U) - PL) / PITCH - 0.05))
    const Dk = (k: number) => Dp + 0.08 + 0.12 * (k - 1)
    const W0 = JR.end - 0.3
    const cuts: number[] = []
    for (let U = JR.foot; U > W0 + 0.6; U -= 2.7) cuts.push(U)
    cuts.push(W0)
    for (let i = 0; i + 1 < cuts.length; i++) {
      const Ub = cuts[i]
      const Ua = cuts[i + 1]
      const N = tiersAt(Ua)
      const ga = sw(Ua)
      const gb = sw(Ub)
      F.hexa(M.plinth, Ua, Ub, Dp, d0, yb, yb, ga + PL, gb + PL)
      for (let k = 1; k <= N; k++) {
        const b0 = PL + (k - 1) * PITCH
        const D = Dk(k)
        F.hexa(M.panelPlain, Ua, Ub, D, d0, ga + b0, gb + b0, ga + b0 + PH, gb + b0 + PH)
        faceQuad(F, M.panel, Ua, Ub, D - 0.004, ga + b0, gb + b0, ga + b0 + PH, gb + b0 + PH, (Ua - JR.foot) / 2.7, (Ub - JR.foot) / 2.7)
        const c0 = b0 + PH
        F.hexa(M.wallCap, Ua, Ub, D - 0.1, k < N ? Dk(k + 1) + 0.02 : d0 + 0.05, ga + c0, gb + c0, ga + c0 + CAP, gb + c0 + CAP)
        // 托塊（坐在壓簷上、每片板中央）
        const Um = (Ua + Ub) / 2
        const gm = sw(Um)
        F.box(M.wallCap, Um - 0.17, Um + 0.17, gm + c0 + CAP, gm + c0 + CAP + 0.22, D - 0.06, D + 0.18)
      }
      // 頂層扶手（短柱＋扶手管；層數改變處由兩端短柱表現落差）
      const top = PL + N * PITCH
      const Dr = Dk(N) + 0.07
      for (const U of [Ua + 0.08, (Ua + Ub) / 2, Ub - 0.08]) F.rod(M.steelDark, [U, sw(U) + top, Dr], [U, sw(U) + top + 0.45, Dr], 0.022, 6)
      F.rod(M.steelDark, [Ua + 0.08, ga + top + 0.45, Dr], [Ub - 0.08, gb + top + 0.45, Dr], 0.03, 6)
    }
    // 告示牌「無菸人行道」（14755，第一層板面）
    {
      const U0 = -14.1
      const g0 = sw(U0 + 0.3)
      faceQuad(F, M.noSmoke, U0, U0 + 0.6, Dk(1) - 0.02, g0 + 1.12, g0 + 1.12, g0 + 1.97, g0 + 1.97, 0, 1)
    }
    // 坡頂西端灰色混凝土牆＋告示牌
    F.box(grey, JR.end - 0.3, JR.end, yb, yTop + 2.4, d0, d1 + 0.2)
    F.box(lam(0x2f63b0), JR.end + 0.01, JR.end + 0.05, yTop + 1.3, yTop + 1.75, -3.6, -2.6)
    F.box(lam(0xc8302c), JR.end + 0.01, JR.end + 0.05, yTop + 1.35, yTop + 1.7, -2.3, -1.8)
    // J 坡旁擋土牆（193457／193500）：素面粉牆、灰藍飾帶與托座都與坡道平行。
    // 坡腳段只貼素面（蓋掉擋土牆貼圖的水平飾帶）；西段加高成高出坡面約 2 m 的整面牆，頂緣灰藍壓頂
    const plain = M.panelPlain
    const uS = jrWallStart()
    const capY = yTop - 0.08
    F.hexa(plain, uS, JR.foot, -0.11, 0.02, yb, yb, capY, capY)
    F.hexa(plain, JR.top, uS, -0.11, J_PODIUM.setUpper, yb, yb, yTop + JR_WALL, yTop)
    F.hexa(M.blue, JR.top, uS, -0.19, 0.25, yTop + JR_WALL - 0.06, yTop - 0.06, yTop + JR_WALL + 0.12, yTop + 0.12)
    F.hexa(M.blue, JR.top, JR.foot, -0.17, -0.1, yTop + 1.08, jb + 1.08, yTop + 1.32, jb + 1.32)
    for (let U = JR.foot - 1.6; U > JR.top + 0.3; U -= 2.6) {
      const y = hAt(U) + 0.45
      F.box(cap, U - 0.17, U + 0.17, y, y + 0.32, -0.38, -0.1)
    }
    // 西端階梯：由坡頂平台沿 J 西側往北上到後階頂（J 主體一樓）
    const n = Math.max(2, Math.round((JR.up - JR.rise) / 0.175))
    const sx0 = JR.stairX0
    const sx1 = JR.stairX1
    for (let k = 1; k < n; k++) {
      const Da = d1 + ((JR.stairD1 - d1) * (k - 0.5)) / n
      const Db = d1 + ((JR.stairD1 - d1) * (k + 0.5)) / n
      const y = yTop + ((yUp - yTop) * k) / n
      F.box(M.stepGray, sx0, sx1, yb, y, Da, Math.min(Db, JR.stairD1))
      F.box(M.nose, sx0 + 0.05, sx1 - 0.05, y, y + 0.012, Da - 0.02, Da + 0.05)
    }
    // 西端入口平台
    F.box(M.stepGray, sx0, sx1, yb, yUp, JR.stairD1 - 0.02, JR.upD1)
    // 階梯西側矮牆＋白色欄杆（平台西、北兩側同）
    const wy = (D: number) => (D <= JR.stairD1 ? yTop + ((yUp - yTop) * (D - d1)) / (JR.stairD1 - d1) : yUp)
    F2.hexa(pink, d1, JR.stairD1, -sx0, -sx0 + 0.3, yb, yb, yTop + 0.3, yUp + 0.3)
    F2.hexa(pink, JR.stairD1, JR.upD1 + 0.3, -sx0, -sx0 + 0.3, yb, yb, yUp + 0.3, yUp + 0.3)
    F.box(pink, sx0 - 0.3, sx1, yb, yUp + 0.3, JR.upD1, JR.upD1 + 0.3)
    const rails: [number, number, number, number][] = [
      [sx0 - 0.15, d1 + 0.2, sx0 - 0.15, JR.upD1 + 0.15],
      [sx0 - 0.15, JR.upD1 + 0.15, sx1 - 0.1, JR.upD1 + 0.15],
    ]
    for (const [Ua, Da, Ub, Db] of rails) {
      const L = Math.hypot(Ub - Ua, Db - Da)
      const m = Math.max(1, Math.round(L / 0.12))
      const base = (U: number, D: number) => (U === sx1 - 0.08 ? wy(D) : wy(D) + 0.3)
      for (let i = 0; i <= m; i++) {
        const U = Ua + ((Ub - Ua) * i) / m
        const D = Da + ((Db - Da) * i) / m
        F.rod(M.white, [U, base(U, D), D], [U, wy(D) + 1.05, D], i % 8 === 0 ? 0.03 : 0.012, 4)
      }
      F.rod(M.white, [Ua, wy(Da) + 1.05, Da], [Ub, wy(Db) + 1.05, Db], 0.035, 6)
    }
    // J 西側入口：玻璃門、白色雨庇、藍色門牌
    F.box(M.darkGlass, -41.78, -41.6, yUp, yUp + 2.4, 4.9, 6.1)
    F.box(M.white, -41.82, -41.58, yUp + 2.4, yUp + 2.52, 4.8, 6.2)
    F.box(M.white, -42.7, -41.6, yUp + 2.6, yUp + 2.74, 4.5, 6.4)
    F.box(M.blue, -41.86, -41.8, yUp + 2.8, yUp + 3.2, 4.95, 6.05)
    // 碰撞：街側女兒牆、坡頂灰牆、階梯西側與平台北側（落差處另由步行高度限制擋住）
    for (let U = JR.foot - 0.1; U >= JR.end; U -= 0.4) {
      F.obs(ctx, U, d0 - 0.14, 0.17)
      F.obs(ctx, U, Dp + 0.17, 0.17)
    }
    for (let D = d0; D <= d1 + 0.2; D += 0.4) F.obs(ctx, JR.end - 0.15, D, 0.17)
    for (let D = d1 + 0.3; D <= JR.upD1; D += 0.4) F.obs(ctx, sx0 - 0.15, D, 0.17)
    for (let U = sx0; U <= sx1; U += 0.4) F.obs(ctx, U, JR.upD1 + 0.15, 0.17)
    B.flush(ctx.scene)
  })
  // 坡腳 ㄇ 型自行車架、禁止停車標誌
  ctx.capture('obj:J-ramp-foot', '新聞大樓斜坡坡腳欄杆、車架與標誌', () => {
    const B = new Batch()
    const F = new FB(B, J_FACE)
    for (const U of [-2.7, -1.5]) {
      const g0 = F.gh(U, -1.0)
      F.rod(M.stainless, [U, g0, -0.55], [U, g0 + 0.75, -0.55], 0.03, 8)
      F.rod(M.stainless, [U, g0, -1.45], [U, g0 + 0.75, -1.45], 0.03, 8)
      F.rod(M.stainless, [U, g0 + 0.75, -0.55], [U, g0 + 0.75, -1.45], 0.03, 8)
      F.obs(ctx, U, -1.0, 0.45)
    }
    // 坡腳不鏽鋼直欄杆（14762–14770）：混凝土路緣上，沿人行道由外牆東端往東，到校門框 U −19.4 留出入口
    const FG = new FB(B, GATE_UF)
    const rail = (FF: FB, U0: number, U1: number, D: number) => {
      const n = Math.max(1, Math.round((U1 - U0) / 0.13))
      for (let i = 0; i <= n; i++) {
        const U = U0 + ((U1 - U0) * i) / n
        const g0 = FF.gh(U, D) + 0.14
        FF.rod(M.stainless, [U, g0 + 0.22, D], [U, g0 + 1.05, D], i % 10 === 0 ? 0.025 : 0.011, 4)
      }
      const ga = FF.gh(U0, D) + 0.14
      const gb = FF.gh(U1, D) + 0.14
      FF.hexa(M.concrete, U0, U1, D - 0.12, D + 0.12, ga - 0.2, gb - 0.2, ga + 0.22, gb + 0.22)
      FF.rod(M.stainless, [U0, ga + 1.05, D], [U1, gb + 1.05, D], 0.03, 6)
      FF.rod(M.stainless, [U0, ga + 0.32, D], [U1, gb + 0.32, D], 0.018, 5)
      for (let U = U0; U <= U1 + 0.01; U += 0.4) FF.obs(ctx, U, D, 0.17)
    }
    rail(F, -4.0, 0, -4.9)
    rail(FG, -24.4, -19.4, -4.9)
    const g1 = F.gh(-3.4, JR.d0 - 0.9)
    F.rod(M.steel, [-3.4, g1, JR.d0 - 0.9], [-3.4, g1 + 2.75, JR.d0 - 0.9], 0.04, 8)
    const sign = lam(0xffffff, { map: noParkTexture(), transparent: true, alphaTest: 0.5 })
    F.box(sign, -3.7, -3.1, g1 + 2.15, g1 + 2.75, JR.d0 - 0.96, JR.d0 - 0.93, 0.6)
    F.obs(ctx, -3.4, JR.d0 - 0.9, 0.2)
    B.flush(ctx.scene)
  })
  // 沿外牆的 YouBike 站（14722–14760）：西段 1.0（黃）、機櫃（灰色電箱＋黃黑斜紋基座）、2.0（白車身橘擋泥板）、東段 1.0；
  // 車頭朝牆、樁柱靠勒腳；地面白色框線與每樁深色膠條
  const Dw = JR.d0 - 0.5
  ctx.capture('obj:youbike', 'YouBike 站（沿新聞大樓外牆）', () => {
    const B = new Batch()
    const F = new FB(B, J_FACE)
    const r = rand(131)
    const docks: [number, boolean][] = []
    for (let U = -34.0; U <= -20.0; U += 0.8) docks.push([U, false])
    for (let U = -17.0; U <= -11.0; U += 0.8) docks.push([U, true])
    for (let U = -10.4; U <= -6.2; U += 0.8) docks.push([U, false])
    for (const [U, v2] of docks) {
      const g0 = F.gh(U, Dw - 1)
      const gs = g0 + 0.14
      // 樁柱＋膠條
      F.box(v2 ? M.white : M.tpc, U + 0.2, U + 0.32, gs, gs + 0.82, Dw - 0.24, Dw - 0.1)
      F.box(v2 ? M.orange : M.black, U + 0.19, U + 0.33, gs + 0.6, gs + 0.74, Dw - 0.25, Dw - 0.09)
      F.box(M.tyre, U - 0.06, U + 0.06, gs, gs + 0.02, Dw - 1.7, Dw - 0.2)
      if (r() < 0.22) continue
      bike(F, M, U, Dw, gs, v2)
    }
    // 白色框線
    const line = (U0: number, U1: number, D0: number, D1: number) => groundSheet(F, M.paint, U0, U1, () => [D0, D1], 0.155, 1, 1)
    line(-34.5, -5.8, Dw - 2.06, Dw - 1.96)
    line(-34.6, -34.5, Dw - 2.06, Dw)
    line(-5.9, -5.8, Dw - 2.06, Dw)
    // 機櫃
    const gk = F.gh(-18.5, Dw - 0.5) + 0.14
    F.box(M.stripe, -19.45, -17.55, gk, gk + 0.25, Dw - 0.95, Dw - 0.05)
    F.box(M.tpc, -19.25, -18.35, gk + 0.25, gk + 1.5, Dw - 0.8, Dw - 0.2)
    F.box(M.steelDark, -19.27, -18.33, gk + 1.5, gk + 1.56, Dw - 0.84, Dw - 0.16)
    F.box(M.tpc, -18.15, -17.75, gk + 0.25, gk + 1.25, Dw - 0.6, Dw - 0.22)
    F.box(M.white, -19.0, -18.6, gk + 0.95, gk + 1.25, Dw - 0.81, Dw - 0.8)
    F.obs(ctx, -18.5, Dw - 0.5, 0.75)
    // 碰撞：車列兩排
    for (let U = -34.2; U <= -6.0; U += 0.8) {
      F.obs(ctx, U, Dw - 0.6, 0.36)
      F.obs(ctx, U, Dw - 1.35, 0.36)
    }
    B.flush(ctx.scene)
  })
  // 西段停機車（14714–14722）：車頭朝牆、車尾朝街
  ctx.capture('obj:scooters', '新聞大樓外牆機車停車格', () => {
    const B = new Batch()
    const F = new FB(B, J_FACE)
    const r = rand(137)
    const colors = [0x1f2226, 0x23324a, 0xe9e9e6, 0x8d9196, 0xa8302c, 0x2f5f9a, 0x1f2226, 0xd8d3c4]
    const mat = colors.map(c => lam(c))
    for (let U = -45.4; U <= -35.4; U += 0.82) {
      if (r() < 0.12) continue
      const g0 = F.gh(U, Dw - 1) + 0.14
      scooter(F, M, U + (r() - 0.5) * 0.12, Dw, g0, mat[Math.floor(r() * mat.length)])
    }
    for (let U = -45.6; U <= -35.2; U += 0.8) {
      F.obs(ctx, U, Dw - 0.65, 0.36)
      F.obs(ctx, U, Dw - 1.45, 0.36)
    }
    groundSheet(F, M.paint, -45.9, -34.9, () => [Dw - 2.06, Dw - 1.96], 0.155, 1, 1)
    B.flush(ctx.scene)
  })
  // 路緣電線桿（混凝土桿、黃黑護套、橫擔與路燈臂）
  ctx.capture('obj:utility-poles', '木柵路電線桿與路燈', () => {
    const B = new Batch()
    const F = new FB(B, J_FACE)
    for (const U of [-38.5, -21.6, -5.2]) {
      const D = curbD(F, U, Dw - 2) + 0.55
      const g0 = F.gh(U, D) + 0.14
      const p = F.w(U, D)
      const pole = new THREE.CylinderGeometry(0.12, 0.17, 10, 10)
      pole.translate(p.x, g0 + 5, p.z)
      B.add(M.concrete, pole)
      const sleeve = new THREE.CylinderGeometry(0.2, 0.2, 1.8, 12, 1, true)
      sleeve.translate(p.x, g0 + 0.9, p.z)
      B.add(M.stripe, sleeve)
      F.box(M.steel, U - 0.85, U + 0.85, g0 + 9.0, g0 + 9.12, D - 0.06, D + 0.06)
      for (const a of [-0.7, 0, 0.7]) F.box(M.white, U + a - 0.04, U + a + 0.04, g0 + 9.12, g0 + 9.3, D - 0.04, D + 0.04)
      F.rod(M.steel, [U, g0 + 7.4, D], [U, g0 + 8.0, D - 1.9], 0.05, 6)
      F.box(M.steel, U - 0.16, U + 0.16, g0 + 7.92, g0 + 8.08, D - 2.35, D - 1.75)
      F.box(lam(0xfff1cc, { emissive: 0x6b5f44 }), U - 0.12, U + 0.12, g0 + 7.9, g0 + 7.93, D - 2.3, D - 1.8)
      F.obs(ctx, U, D, 0.3)
    }
    B.flush(ctx.scene)
  })
}

// ─── 自行車、機車（J 框，車頭朝牆；Dw＝牆面 D、gs＝鋪面高） ─────────────────────────────────────────
function wheel(F: FB, mat: THREE.Material, U: number, y: number, D: number, geo: THREE.BufferGeometry): void {
  const g = geo.clone()
  g.rotateY(F.yaw)
  const p = F.w(U, D)
  g.translate(p.x, y, p.z)
  F.b.add(mat, g)
}
let TYRE: THREE.TorusGeometry | null = null
let SCOOT_W: THREE.CylinderGeometry | null = null
function bike(F: FB, M: ReturnType<typeof mats>, U: number, Dw: number, gs: number, v2: boolean): void {
  const R = 0.31
  const df = Dw - 0.45
  const dr = Dw - 1.5
  if (!TYRE) {
    TYRE = new THREE.TorusGeometry(R, 0.03, 5, 14)
    TYRE.rotateY(Math.PI / 2)
  }
  wheel(F, M.tyre, U, gs + R, df, TYRE)
  wheel(F, M.tyre, U, gs + R, dr, TYRE)
  const fr = v2 ? M.white : M.yellow
  const bb: [number, number, number] = [U, gs + 0.3, df - 0.55]
  F.rod(fr, [U, gs + 0.82, df - 0.12], bb, 0.03, 6)
  F.rod(fr, bb, [U, gs + 0.86, dr + 0.36], 0.026, 6)
  F.rod(fr, bb, [U, gs + R, dr], 0.018, 5)
  F.rod(fr, [U, gs + 0.75, dr + 0.38], [U, gs + R, dr], 0.016, 5)
  F.rod(fr, [U, gs + 0.88, df - 0.1], [U, gs + R, df], 0.02, 5)
  F.rod(M.steelDark, [U, gs + 0.88, df - 0.1], [U, gs + 1.03, df - 0.14], 0.02, 5)
  F.rod(M.black, [U - 0.28, gs + 1.03, df - 0.16], [U + 0.28, gs + 1.03, df - 0.16], 0.016, 5)
  F.box(M.black, U - 0.09, U + 0.09, gs + 0.9, gs + 0.97, dr + 0.2, dr + 0.5)
  F.box(M.steelDark, U - 0.17, U + 0.17, gs + 0.78, gs + 0.98, df - 0.02, df + 0.3)
  if (v2) F.box(M.orange, U - 0.05, U + 0.05, gs + 0.36, gs + 0.7, dr - 0.12, dr + 0.34)
  else {
    F.box(M.stainless, U - 0.045, U + 0.045, gs + 0.62, gs + 0.66, dr - 0.3, dr + 0.25)
    F.box(M.yellow, U + 0.04, U + 0.08, gs + 0.22, gs + 0.42, dr + 0.05, df - 0.55)
  }
}
function scooter(F: FB, M: ReturnType<typeof mats>, U: number, Dw: number, g: number, body: THREE.Material): void {
  const Df = Dw - 0.42
  const Dr = Dw - 1.62
  if (!SCOOT_W) {
    SCOOT_W = new THREE.CylinderGeometry(0.2, 0.2, 0.11, 12)
    SCOOT_W.rotateZ(Math.PI / 2)
  }
  wheel(F, M.tyre, U, g + 0.2, Df, SCOOT_W)
  wheel(F, M.tyre, U, g + 0.2, Dr, SCOOT_W)
  F.box(body, U - 0.21, U + 0.21, g + 0.24, g + 0.98, Df - 0.2, Df - 0.06)
  F.box(body, U - 0.12, U + 0.12, g + 0.34, g + 0.5, Df - 0.12, Df + 0.18)
  F.box(body, U - 0.17, U + 0.17, g + 0.22, g + 0.32, Dr + 0.55, Df - 0.2)
  F.box(body, U - 0.21, U + 0.21, g + 0.3, g + 0.74, Dr - 0.22, Dr + 0.6)
  F.box(M.black, U - 0.17, U + 0.17, g + 0.74, g + 0.83, Dr - 0.15, Dr + 0.6)
  F.box(body, U - 0.13, U + 0.13, g + 0.94, g + 1.06, Df - 0.16, Df + 0.02)
  F.rod(M.black, [U - 0.34, g + 1.0, Df - 0.1], [U + 0.34, g + 1.0, Df - 0.1], 0.025, 5)
  for (const k of [-1, 1]) {
    F.rod(M.black, [U + k * 0.26, g + 1.0, Df - 0.1], [U + k * 0.3, g + 1.25, Df - 0.08], 0.012, 4)
    F.box(M.black, U + k * 0.3 - 0.06, U + k * 0.3 + 0.06, g + 1.24, g + 1.32, Df - 0.1, Df - 0.06)
  }
  F.box(M.red, U - 0.13, U + 0.13, g + 0.6, g + 0.67, Dr - 0.24, Dr - 0.2)
  F.box(M.white, U - 0.11, U + 0.11, g + 0.4, g + 0.53, Dr - 0.29, Dr - 0.27)
  F.box(M.white, U - 0.07, U + 0.07, g + 0.85, g + 0.93, Df + 0.01, Df + 0.04)
}

// ─── 世界大樓 W 騎樓 ─────────────────────────────────────────
export function addWArcade(ctx: PlazaCtx): void {
  const M = mats()
  ctx.capture('obj:W-arcade', '世界大樓騎樓（雨遮、木平台）', () => {
    const B = new Batch()
    const F = new FB(B, W_FACE)
    const deck = part('w-deck')
    const L = W_FACE.len
    const segs: number[] = []
    for (let U = 0; U < L - 0.4; U += 4) segs.push(U)
    segs.push(L - 0.4)
    const dTop = (U: number) => F.gh(U, -1.2) + deck.h1
    const cTop = (U: number) => F.gh(U, -1.2) + 4.6
    for (let i = 0; i + 1 < segs.length; i++) {
      const U0 = segs[i]
      const U1 = segs[i + 1]
      // 木格柵牆（貼建物臨街面）
      F.hexa(M.slat, U0, U1, -0.14, -0.02, F.gh(U0, -0.3) - 0.3, F.gh(U1, -0.3) - 0.3, cTop(U0) - 0.25, cTop(U1) - 0.25)
      // 黑色懸挑雨遮＋前緣封板
      F.hexa(M.black, U0, U1, -3.55, -0.02, cTop(U0) - 0.22, cTop(U1) - 0.22, cTop(U0), cTop(U1))
      F.hexa(M.steelDark, U0, U1, -3.62, -3.48, cTop(U0) - 0.5, cTop(U1) - 0.5, cTop(U0) + 0.06, cTop(U1) + 0.06)
      // 赭紅木平台與前緣踏階
      const a = Math.max(U0, deck.x0)
      const c = Math.min(U1, deck.x1)
      if (c > a) {
        F.hexa(M.plank, a, c, deck.z0, deck.z1, dTop(a) - 0.7, dTop(c) - 0.7, dTop(a), dTop(c))
        F.hexa(M.plank, a, c, -2.8, deck.z0, F.gh(a, -2.6) - 0.5, F.gh(c, -2.6) - 0.5, F.gh(a, -2.6) + 0.18, F.gh(c, -2.6) + 0.18)
      }
    }
    // 黑鋼柱（障礙）
    for (let U = 2.5; U < L - 0.5; U += 6) {
      F.rod(M.black, [U, F.gh(U, -3.25) - 0.2, -3.25], [U, cTop(U) - 0.2, -3.25], 0.16, 10)
      F.obs(ctx, U, -3.25, 0.32)
    }
    // 玻璃門（兩處）
    for (const U of [6.4, 18.6]) {
      const y = dTop(U)
      F.box(M.darkGlass, U, U + 1.9, y, y + 2.7, -0.2, -0.12)
      F.box(M.black, U - 0.08, U + 1.98, y + 2.7, y + 2.86, -0.22, -0.1)
    }
    // 黑長凳（平台上）
    for (const U of [3.6, 11.2, 14.8, 22.6]) {
      const y = dTop(U)
      F.box(M.black, U - 0.9, U + 0.9, y + 0.42, y + 0.48, -1.25, -0.8)
      F.box(M.black, U - 0.9, U + 0.9, y + 0.48, y + 0.86, -0.82, -0.76)
      for (const k of [-0.82, 0.78]) F.box(M.black, U + k, U + k + 0.05, y, y + 0.42, -1.2, -0.85)
      F.obs(ctx, U - 0.5, -1.0, 0.45, 0.5)
      F.obs(ctx, U + 0.5, -1.0, 0.45, 0.5)
    }
    B.flush(ctx.scene)
  })
}

// ─── 校門前廣場、灌木、看板、街道設施 ─────────────────────────────────────────
/** 貼地的格網鋪面：U0..U1，每個 U 的 D 範圍由 span(U) 給出（UV 以公尺計） */
function groundSheet(F: FB, mat: THREE.Material, U0: number, U1: number, span: (U: number) => [number, number], lift: number, cell = 1, rows = 0): void {
  const nu = Math.max(1, Math.ceil((U1 - U0) / cell))
  const s0 = span(U0)
  const nd = rows || Math.max(1, Math.ceil(Math.abs(s0[1] - s0[0]) / cell))
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= nu; i++) {
    const U = U0 + ((U1 - U0) * i) / nu
    const [D0, D1] = span(U)
    for (let j = 0; j <= nd; j++) {
      const D = D0 + ((D1 - D0) * j) / nd
      const p = F.w(U, D)
      pos.push(p.x, groundHeight(p.x, p.z) + lift, p.z)
      uv.push(U, D)
    }
  }
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nd; j++) {
      const a = i * (nd + 1) + j
      const b = a + 1
      const c = a + nd + 1
      const d = c + 1
      idx.push(a, b, c, b, d, c)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  // 法向量需朝上；若三角形繞向使法向朝下就翻面
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  if (n.getY(0) < 0) {
    const flip: number[] = []
    for (let k = 0; k < idx.length; k += 3) flip.push(idx[k], idx[k + 2], idx[k + 1])
    g.setIndex(flip)
    g.computeVertexNormals()
  }
  F.b.add(mat, g)
}
const ROAD = () => PATHS.find(p => p.id === 'muzha-w')
/** 從建物側 D 往街側找人行道外緣（到木柵路中心線＝路寬一半處） */
function curbD(F: FB, U: number, from: number): number {
  const road = ROAD()
  if (!road) return from - 8
  for (let D = from; D > from - 30; D -= 0.1) if (distToPolyline(F.w(U, D), road.pts) <= road.w / 2) return D + 0.1
  return from - 8
}
/** 人行道：灰色石材鋪面＋外緣紅色路緣（gap＝斑馬線處不設路緣） */
function sidewalk(F: FB, M: ReturnType<typeof mats>, U0: number, U1: number, Din: number, gap?: [number, number], mat: THREE.Material = M.paving, curb: THREE.Material = M.red, lift = 0.14): void {
  groundSheet(F, mat, U0, U1, U => [curbD(F, U, Din), Din], lift, 1, 6)
  const step = 1.5
  for (let U = U0; U < U1 - 0.01; U += step) {
    const Ub = Math.min(U1, U + step)
    if (gap && Ub > gap[0] && U < gap[1]) continue
    const a = curbD(F, U, Din)
    const b = curbD(F, Ub, Din)
    F.hexa(curb, U, Ub, a - 0.04, a + 0.18, F.gh(U, a) - 0.1, F.gh(Ub, b) - 0.1, F.gh(U, a) + 0.17, F.gh(Ub, b) + 0.17, b - 0.04, b + 0.18)
  }
}
export function addGatePlaza(ctx: PlazaCtx): void {
  const M = mats()
  // 人行道與校門前鋪面、紅磚斜紋、斑馬線（屬地面，不分組）
  {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const FJ = new FB(B, J_FACE)
    const FW = new FB(B, W_FACE)
    // J 外牆前一般灰磚；外牆東端到校門西側：紅灰菱形磚＋磨石子帶（水溝蓋格柵）；坡腳瀝青；樓梯前廣場壓花混凝土（14762–14776）
    // 新聞大樓前路緣漆黃色（14714），校門前紅色
    sidewalk(FJ, M, -46.6, -4, -0.02, undefined, M.paving, M.curbYellow)
    // J 東南角前與校門框鋪面有楔形重疊：J 框這幾片抬高 2 cm 蓋在上面，避免共面閃爍
    sidewalk(FJ, M, -4, 0, -5.35, undefined, M.checkerJ, M.red, 0.16)
    groundSheet(FJ, M.terrazzo, -4, 0, () => [-5.35, -4.75], 0.16, 1, 1)
    groundSheet(FJ, M.rampGray, -4, 0, () => [-4.75, -0.02], 0.16, 1, 4)
    sidewalk(F, M, -24.4, -7.6, -5.35, undefined, M.checker)
    groundSheet(F, M.terrazzo, -24.4, -7.6, () => [-5.35, -4.75], 0.14, 1, 1)
    groundSheet(F, M.rampGray, -24.4, -17.6, () => [-4.75, -1.45], 0.14, 1, 4)
    groundSheet(F, M.stamped, -17.6, -7.6, () => [-4.75, GSR.back], 0.14, 1, 6)
    for (let U = -23.6; U < -8; U += 1.7) F.box(M.grate, U - 0.3, U + 0.3, F.gh(U, -5.05) + 0.14, F.gh(U, -5.05) + 0.152, -5.25, -4.85)
    for (const U of [-3.2, -1.4]) FJ.box(M.grate, U - 0.3, U + 0.3, FJ.gh(U, -5.05) + 0.16, FJ.gh(U, -5.05) + 0.172, -5.25, -4.85)
    sidewalk(F, M, -7.6, 8.4, -0.05, [-2.6, 3.4])
    // W 框人行道與校門框人行道（U 0～8.4）有楔形重疊：W 框抬高 1.5 cm 蓋在上面，避免共面閃爍
    sidewalk(FW, M, 0, W_FACE.len + 0.6, -0.05, undefined, M.paving, M.red, 0.155)
    groundSheet(F, M.herring, -2.6, 3.4, () => [curbD(F, 0.4, -0.05) + 0.1, -7.4], 0.16, 1, 2)
    const zebra = lam(0xf1f0eb, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })
    const c0 = curbD(F, 0.4, -0.05)
    for (let D = c0 - 0.6; D > c0 - 10.6; D -= 0.9) groundSheet(F, zebra, -2.2, 3.0, () => [D - 0.45, D], 0.1, 1, 1)
    for (const m of B.flush(ctx.scene, false)) m.receiveShadow = true
  }
  for (const k of [-1, 1]) {
    ctx.capture(k < 0 ? 'obj:gate-topiary-w' : 'obj:gate-topiary-e', k < 0 ? '校門西側修剪灌木' : '校門東側修剪灌木', () => {
      const B = new Batch()
      const F = new FB(B, GATE_UF)
      const U0 = k * 4.35
      const U1 = k * 7.5
      const g0 = Math.max(F.gh(U0, -0.75), F.gh(U1, -0.75))
      F.box(M.graniteDark, Math.min(U0, U1), Math.max(U0, U1), g0 - 0.2, g0 + 0.42, -1.3, -0.2)
      for (const a of [4.95, 5.95, 6.95]) {
        const U = k * a
        const p = F.w(U, -0.75)
        const c = new THREE.CylinderGeometry(0.5, 0.55, 2.3, 14, 1)
        c.translate(p.x, g0 + 0.42 + 1.15, p.z)
        B.add(M.topiary, c)
        const t = new THREE.SphereGeometry(0.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
        t.translate(p.x, g0 + 2.72, p.z)
        B.add(M.topiary, t)
        F.obs(ctx, U, -0.75, 0.62)
      }
      B.flush(ctx.scene)
    })
  }
  ctx.capture('obj:gate-map', '校園地圖看板', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const g0 = F.gh(5.9, -2.1)
    for (const U of [5.15, 6.65]) F.box(M.steel, U - 0.05, U + 0.05, g0, g0 + 1.75, -2.15, -2.05)
    B.flush(ctx.scene)
    const board = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.18, 0.08), M.steel)
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 1.08), lam(0xffffff, { map: mapBoardTexture() }))
    face.position.z = 0.045
    board.add(frame, face)
    const p = F.w(5.9, -2.2)
    board.position.set(p.x, g0 + 1.3, p.z)
    board.rotation.order = 'YXZ'
    board.rotation.set(-0.2, F.yaw, 0)
    board.traverse(o => (o.castShadow = true))
    ctx.scene.add(board)
    F.obs(ctx, 5.9, -2.1, 0.7)
  })
  // 公車站區（南北兩側候車亭、紅綠燈、護欄、對面人行道與矮牆、蒲葵）
  addBusStops(ctx, M)
}
// ─── 公車站區（14535–14562 對面拍校門；14735–14740 沿木柵路往東；14547/14549 W 前） ─────────────────────────────────
/** 南側路緣：由南往北掃到木柵路邊緣 */
function curbS(F: FB, U: number, from = -34): number {
  const road = ROAD()
  if (!road) return -20.7
  for (let D = from; D < from + 30; D += 0.1) if (distToPolyline(F.w(U, D), road.pts) <= road.w / 2) return D - 0.1
  return -20.7
}
/** 對面人行道後緣（矮牆內側）：西段窄、站區加寬、東段中等 */
function southBack(F: FB, U: number): number {
  const c = curbS(F, U)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
  let w = 2.2
  if (U >= -24 && U < -21) w = lerp(2.2, 5.4, (U + 24) / 3)
  else if (U >= -21 && U < 3) w = 5.4
  else if (U >= 3 && U < 6) w = lerp(5.4, 2.6, (U - 3) / 3)
  else if (U >= 6) w = 2.6
  return c - w
}
function solidQuad(F: FB, U0: number, U1: number, D0a: number, D1a: number, D0b: number, D1b: number): void {
  addSolid([F.w(U0, D0a), F.w(U1, D0b), F.w(U1, D1b), F.w(U0, D1a)])
}
type BusMats = ReturnType<typeof busMats>
let BUS_MATS: BusMats | null = null
function busMats() {
  const stone = canvasTex(192, 128, g => {
    // 黑灰亂石砌：1.5 m × 1 m 一週期
    g.fillStyle = '#3f423f'
    g.fillRect(0, 0, 192, 128)
    const r = rand(71)
    for (let y = 0; y < 128; y += 18 + r() * 6) {
      for (let x = -r() * 20; x < 192; x += 20 + r() * 16) {
        const l = 52 + Math.floor(r() * 30)
        g.fillStyle = `rgb(${l},${l + 3},${l})`
        g.beginPath()
        g.moveTo(x + 2, y + 2 + r() * 3)
        g.lineTo(x + 18 + r() * 8, y + 1 + r() * 3)
        g.lineTo(x + 20 + r() * 8, y + 15 + r() * 4)
        g.lineTo(x + 1, y + 16 + r() * 4)
        g.closePath()
        g.fill()
      }
    }
    for (let i = 0; i < 60; i++) {
      g.fillStyle = `rgba(70,90,60,${0.15 + r() * 0.2})`
      g.fillRect(r() * 192, r() * 128, 4 + r() * 10, 2 + r() * 6)
    }
  })
  const stain = canvasTex(256, 256, g => {
    // 圓頂候車亭混凝土底面：灰底＋水漬與黑斑（14536/14560 頂端）
    g.fillStyle = '#9b9a94'
    g.fillRect(0, 0, 256, 256)
    const r = rand(73)
    for (let i = 0; i < 26; i++) {
      const x = r() * 256
      const y = r() * 256
      const gr = g.createRadialGradient(x, y, 2, x, y, 20 + r() * 40)
      gr.addColorStop(0, `rgba(60,58,52,${0.25 + r() * 0.3})`)
      gr.addColorStop(1, 'rgba(60,58,52,0)')
      g.fillStyle = gr
      g.fillRect(0, 0, 256, 256)
    }
  })
  const fan = canvasTex(256, 136, g => {
    // 蒲葵扇形葉：自葉柄放射的裂片（透明底，alphaTest）
    g.clearRect(0, 0, 256, 136)
    const r = rand(79)
    const cx = 128
    const cy = 132
    for (let i = 0; i < 30; i++) {
      const a = Math.PI * (1.04 + (0.92 * i) / 29)
      const len = 104 + r() * 24
      const half = 0.034
      const l = 70 + Math.floor(r() * 40)
      g.fillStyle = `rgb(${46 + Math.floor(r() * 20)},${l + 30},${38 + Math.floor(r() * 16)})`
      g.beginPath()
      g.moveTo(cx, cy)
      g.lineTo(cx + Math.cos(a - half) * len * 0.9, cy + Math.sin(a - half) * len * 0.9)
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len)
      g.lineTo(cx + Math.cos(a + half) * len * 0.9, cy + Math.sin(a + half) * len * 0.9)
      g.closePath()
      g.fill()
    }
  })
  const skirt = canvasTex(64, 128, g => {
    g.fillStyle = '#7a6244'
    g.fillRect(0, 0, 64, 128)
    const r = rand(83)
    for (let i = 0; i < 40; i++) {
      const l = 90 + Math.floor(r() * 50)
      g.fillStyle = `rgb(${l},${l - 22},${l - 50})`
      g.fillRect(r() * 64, r() * 20, 2 + r() * 3, 90 + r() * 40)
    }
  })
  const sleeve = mats().stripe.map!.clone()
  sleeve.repeat.set(3, 3)
  sleeve.needsUpdate = true
  return {
    stone: lam(0xffffff, { map: stone }),
    canopyTop: lam(0x8e8d87),
    canopyRim: lam(0x5d5e5a),
    // 朝下的面只受半球光地面色（綠）照射：加自發光提亮，免得底面發綠
    canopyUnder: lam(0xffffff, { map: stain, emissive: 0x4a4946 }),
    roofLight: lam(0xd8d9d4),
    roofEdge: lam(0xc4c5bf),
    roofUnder: lam(0xb2b3ad, { emissive: 0x5e5f5a }),
    column: lam(0xe7e8e4),
    busBlue: lam(0x1f5fae),
    frame: lam(0x3c4146),
    infoGray: lam(0xc9ccce),
    machine: lam(0x8fa198),
    fan: lam(0xffffff, { map: fan, alphaTest: 0.45, side: THREE.DoubleSide }),
    skirt: lam(0xffffff, { map: skirt, side: THREE.DoubleSide }),
    trunk: lam(0x8a7f70),
    sleeve: lam(0xffffff, { map: sleeve }),
    seat: lam(0xb9bec2),
  }
}
const busTex = {
  guide: () =>
    canvasTex(400, 180, g => {
      g.fillStyle = '#1f5fae'
      g.fillRect(0, 0, 400, 180)
      g.strokeStyle = '#ffffff'
      g.lineWidth = 6
      g.strokeRect(8, 8, 384, 164)
      g.fillStyle = '#ffffff'
      g.textAlign = 'center'
      g.font = '700 74px "Noto Sans TC",sans-serif'
      g.fillText('世新大學', 200, 92)
      g.font = '600 30px sans-serif'
      g.fillText('Shih Hsin University', 228, 148)
      g.beginPath()
      g.moveTo(26, 138)
      g.lineTo(52, 120)
      g.lineTo(52, 156)
      g.closePath()
      g.fill()
      g.fillRect(50, 133, 26, 10)
    }),
  stopPlate: () =>
    canvasTex(128, 384, g => {
      g.fillStyle = '#1f5fae'
      g.fillRect(0, 0, 128, 384)
      g.fillStyle = '#ffffff'
      g.textAlign = 'center'
      g.font = '700 46px "Noto Sans TC",sans-serif'
      ;['世', '新', '大', '學'].forEach((c, i) => g.fillText(c, 64, 58 + i * 52))
      g.fillStyle = '#f4f4f0'
      g.fillRect(12, 252, 104, 120)
      g.fillStyle = '#1f5fae'
      g.font = '700 22px sans-serif'
      ;['236', '237', '棕6', '綠1'].forEach((c, i) => g.fillText(c, 64, 278 + i * 28))
    }),
  led: () =>
    canvasTex(256, 64, g => {
      g.fillStyle = '#0c0d0e'
      g.fillRect(0, 0, 256, 64)
      g.font = '700 24px "Noto Sans TC",sans-serif'
      g.fillStyle = '#ff9a2e'
      g.fillText('236  進站中', 10, 27)
      g.fillStyle = '#5cf07a'
      g.fillText('棕6  約3分', 10, 56)
    }),
  ped: () =>
    canvasTex(64, 128, g => {
      g.fillStyle = '#121314'
      g.fillRect(0, 0, 64, 128)
      const man = (y: number, c: string) => {
        g.fillStyle = c
        g.beginPath()
        g.arc(32, y + 10, 6, 0, Math.PI * 2)
        g.fill()
        g.fillRect(25, y + 18, 14, 22)
        g.fillRect(26, y + 40, 5, 16)
        g.fillRect(33, y + 40, 5, 16)
      }
      man(2, '#ff3b30')
      man(66, '#173a22')
    }),
  route: () =>
    canvasTex(512, 48, g => {
      g.fillStyle = '#1f5fae'
      g.fillRect(0, 0, 512, 48)
      g.fillStyle = '#ffffff'
      g.font = '700 26px "Noto Sans TC",sans-serif'
      g.fillText('世新大學　Shih Hsin Univ.', 14, 33)
      g.fillStyle = '#f2c230'
      for (let i = 0; i < 4; i++) g.fillRect(370 + i * 34, 12, 26, 24)
    }),
  poster: () =>
    canvasTex(115, 190, g => {
      g.fillStyle = '#f7f7f4'
      g.fillRect(0, 0, 115, 190)
      g.fillStyle = '#c8322b'
      g.font = '900 54px sans-serif'
      g.textAlign = 'center'
      g.fillText('NO', 57, 70)
      g.fillStyle = '#4a5560'
      for (let y = 96; y < 180; y += 16) g.fillRect(14, y, 86, 7)
    }),
}
/** 朝向 yaw 的平面（MeshBasicMaterial），放在 F 框 (U, y, D) */
function facePlane(ctx: PlazaCtx, F: FB, tex: THREE.Texture, w: number, h: number, U: number, y: number, D: number, yaw: number): void {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }))
  const p = F.w(U, D)
  m.position.set(p.x, y, p.z)
  m.rotation.y = yaw
  ctx.scene.add(m)
}
/** 號誌燈面：沿 D 排列（橫式）或沿 y 排列（直式）的圓燈 */
function lamps(ctx: PlazaCtx, F: FB, U: number, pts: [number, number, number][], yaw: number, r = 0.11): void {
  for (const [y, D, color] of pts) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 16), new THREE.MeshBasicMaterial({ color }))
    const p = F.w(U, D)
    m.position.set(p.x, y, p.z)
    m.rotation.y = yaw
    ctx.scene.add(m)
  }
}
const RED_OFF = 0x3a1512
const AMBER_OFF = 0x3a2f12
const GREEN = 0x3ee07a
const GREEN_OFF = 0x123a1e
/** 蒲葵（華盛頓椰子型）：灰褐樹幹、冠下枯葉裙、16 片扇形葉 */
function fanPalm(B: Batch, BM: BusMats, p: Vec2, g: number, H: number, seed: number): void {
  const r = rand(seed)
  const trunk = new THREE.CylinderGeometry(0.21, 0.3, H - 0.6, 8)
  trunk.translate(p.x, g + (H - 0.6) / 2, p.z)
  B.add(BM.trunk, trunk)
  const sk = new THREE.CylinderGeometry(0.46, 0.3, 1.25, 10, 1, true)
  sk.translate(p.x, g + H - 1.0, p.z)
  B.add(BM.skirt, sk)
  const n = 22
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.25
    const e = i % 3 === 0 ? 0.55 + r() * 0.4 : i % 3 === 1 ? 0.1 + r() * 0.3 : -0.45 + r() * 0.3
    const leaf = new THREE.PlaneGeometry(3.1, 1.65)
    leaf.translate(0, 0.82 + 0.75, 0)
    const m = new THREE.Matrix4().makeRotationY(a).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - e))
    m.setPosition(p.x, g + H - 0.3, p.z)
    leaf.applyMatrix4(m)
    B.add(BM.fan, leaf)
  }
}
/** 黃黑護套＋鋼桿 */
function signalPole(B: Batch, F: FB, M: ReturnType<typeof mats>, BM: BusMats, U: number, D: number, g: number, h: number): void {
  F.rod(M.steel, [U, g, D], [U, g + h, D], 0.1, 12)
  const p = F.w(U, D)
  const sl = new THREE.CylinderGeometry(0.135, 0.135, 1.8, 14)
  sl.translate(p.x, g + 0.9, p.z)
  B.add(BM.sleeve, sl)
}
function addBusStops(ctx: PlazaCtx, M: ReturnType<typeof mats>): void {
  const BM = (BUS_MATS ??= busMats())
  // ── 北側：世界大樓前新式候車亭（14547/14549）：深灰鋼架雙格、薄屋頂、玻璃背板＋藍色路線帶、LED 動態牌、長椅、西端廣告燈箱、亭前資訊機箱
  ctx.capture('obj:bus-shelter', '世界大樓前公車亭', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const U0 = 17.6
    const U1 = 25.4
    const Db = -7.75
    const Df = -9.05
    const g0 = F.gh(21.5, -8.4) + 0.14
    for (const U of [U0 + 0.08, (U0 + U1) / 2, U1 - 0.08]) {
      F.box(BM.frame, U - 0.06, U + 0.06, g0, g0 + 2.62, Db - 0.06, Db + 0.06)
      F.obs(ctx, U, Db, 0.2)
    }
    // 屋頂：薄鋼板外框＋半透明頂（向街側微翹）
    F.hexa(BM.frame, U0 - 0.15, U1 + 0.15, Df - 0.3, Db + 0.18, g0 + 2.62, g0 + 2.62, g0 + 2.7, g0 + 2.7)
    F.box(BM.frame, U0 - 0.15, U1 + 0.15, g0 + 2.5, g0 + 2.72, Df - 0.34, Df - 0.26)
    // 背板玻璃與上緣藍色路線帶
    for (const [a, b] of [
      [U0 + 0.14, (U0 + U1) / 2 - 0.06],
      [(U0 + U1) / 2 + 0.06, U1 - 0.14],
    ]) {
      F.box(M.glass, a, b, g0 + 0.25, g0 + 2.0, Db - 0.03, Db + 0.03)
      F.box(BM.busBlue, a, b, g0 + 2.0, g0 + 2.42, Db - 0.04, Db + 0.04)
      facePlane(ctx, F, busTex.route(), b - a - 0.1, 0.38, (a + b) / 2, g0 + 2.21, Db - 0.05, F.yaw)
    }
    // 西端廣告燈箱（14547 左端白色燈箱）
    F.box(BM.frame, U0 - 0.08, U0 + 0.08, g0 + 0.15, g0 + 2.3, Df + 0.05, Db - 0.07)
    const poster = busTex.poster()
    facePlane(ctx, F, poster, 1.1, 1.85, U0 - 0.09, g0 + 1.2, (Df + Db) / 2, F.yaw - Math.PI / 2)
    facePlane(ctx, F, poster, 1.1, 1.85, U0 + 0.09, g0 + 1.2, (Df + Db) / 2, F.yaw + Math.PI / 2)
    for (let D = Df + 0.15; D < Db; D += 0.5) F.obs(ctx, U0, D, 0.16)
    // LED 動態到站牌（掛在屋簷下，兩面）
    const Uc = (U0 + U1) / 2
    F.box(M.black, Uc - 0.7, Uc + 0.7, g0 + 2.18, g0 + 2.5, Df + 0.05, Df + 0.2)
    F.rod(M.steelDark, [Uc - 0.5, g0 + 2.5, Df + 0.12], [Uc - 0.5, g0 + 2.62, Df + 0.12], 0.02)
    F.rod(M.steelDark, [Uc + 0.5, g0 + 2.5, Df + 0.12], [Uc + 0.5, g0 + 2.62, Df + 0.12], 0.02)
    const led = busTex.led()
    facePlane(ctx, F, led, 1.3, 0.28, Uc, g0 + 2.34, Df + 0.04, F.yaw)
    facePlane(ctx, F, led, 1.3, 0.28, Uc, g0 + 2.34, Df + 0.21, F.yaw + Math.PI)
    // 長椅（不鏽鋼）
    for (const [a, b] of [
      [U0 + 0.6, Uc - 0.5],
      [Uc + 0.5, U1 - 0.6],
    ]) {
      F.box(BM.seat, a, b, g0 + 0.42, g0 + 0.47, Db - 0.48, Db - 0.08)
      for (const U of [a + 0.2, b - 0.2]) F.box(BM.frame, U - 0.03, U + 0.03, g0, g0 + 0.42, Db - 0.42, Db - 0.12)
      for (let U = a + 0.3; U < b; U += 0.7) F.obs(ctx, U, Db - 0.3, 0.2, 0.45)
    }
    // 站名牌（屋簷西端，兩面）
    const plate = signTexture('世新大學', { color: '#ffffff', bg: '#1d5fa8', size: 120 })
    facePlane(ctx, F, plate, 1.0, 0.32, U0 + 0.7, g0 + 2.61, Df - 0.35, F.yaw)
    facePlane(ctx, F, plate, 1.0, 0.32, U0 + 0.7, g0 + 2.61, Df - 0.25, F.yaw + Math.PI)
    // 亭前偏西資訊機箱（混凝土座＋灰綠機身＋白綠頂框）
    const Um = 16.5
    const Dm = -8.75
    const gm = F.gh(Um, Dm) + 0.14
    F.box(M.concrete, Um - 0.42, Um + 0.42, gm, gm + 0.28, Dm - 0.3, Dm + 0.3)
    F.box(BM.machine, Um - 0.3, Um + 0.3, gm + 0.28, gm + 1.75, Dm - 0.2, Dm + 0.2)
    F.box(M.white, Um - 0.32, Um + 0.32, gm + 1.75, gm + 2.05, Dm - 0.22, Dm + 0.22)
    F.box(BM.busBlue, Um - 0.32, Um + 0.32, gm + 1.62, gm + 1.75, Dm - 0.22, Dm + 0.22)
    F.box(M.darkGlass, Um - 0.2, Um + 0.2, gm + 0.95, gm + 1.45, Dm - 0.215, Dm - 0.2)
    F.obs(ctx, Um, Dm, 0.5)
    B.flush(ctx.scene)
  })
  // ── 北側紅綠燈桿：斑馬線東側、校門東翼大樹與世界大樓騎樓之間（14547）。懸臂伸過西行車道，燈面朝東迎向西行來車；桿身掛禁止迴轉牌、行人號誌
  ctx.capture('obj:gate-signal-e', '紅綠燈桿（禁止迴轉）', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const U = 11.5
    const D = -9.25
    const g0 = F.gh(U, D) + 0.14
    signalPole(B, F, M, BM, U, D, g0, 6.3)
    F.rod(M.steel, [U, g0 + 5.85, D], [U, g0 + 6.05, D - 5.6], 0.07, 8)
    // 橫式號誌（四燈）：燈面朝 +U
    const Dh = D - 5.0
    F.box(M.black, U - 0.16, U + 0.16, g0 + 5.38, g0 + 5.78, Dh - 0.68, Dh + 0.68)
    F.box(M.steel, U - 0.02, U + 0.02, g0 + 5.78, g0 + 5.95, Dh - 0.03, Dh + 0.03)
    lamps(ctx, F, U + 0.17, [
      [g0 + 5.58, Dh - 0.48, RED_OFF],
      [g0 + 5.58, Dh - 0.16, AMBER_OFF],
      [g0 + 5.58, Dh + 0.16, GREEN],
      [g0 + 5.58, Dh + 0.48, GREEN_OFF],
    ], F.yaw + Math.PI / 2)
    // 禁止迴轉牌（臂中段）
    const nu = new THREE.Mesh(new THREE.CircleGeometry(0.36, 28), new THREE.MeshBasicMaterial({ map: noUTurnTexture() }))
    const pn = F.w(U + 0.06, D - 2.9)
    nu.position.set(pn.x, g0 + 5.45, pn.z)
    nu.rotation.y = F.yaw + Math.PI / 2
    ctx.scene.add(nu)
    // 桿身直式號誌（朝東）與行人號誌（朝南，面向對街行人）
    F.box(M.black, U + 0.1, U + 0.36, g0 + 3.0, g0 + 3.85, D - 0.14, D + 0.14)
    lamps(ctx, F, U + 0.37, [
      [g0 + 3.7, D, RED_OFF],
      [g0 + 3.43, D, AMBER_OFF],
      [g0 + 3.16, D, GREEN],
    ], F.yaw + Math.PI / 2, 0.09)
    F.box(M.black, U - 0.17, U + 0.17, g0 + 2.2, g0 + 2.9, D - 0.36, D - 0.12)
    facePlane(ctx, F, busTex.ped(), 0.28, 0.6, U, g0 + 2.55, D - 0.37, F.yaw)
    F.obs(ctx, U, D, 0.28)
    B.flush(ctx.scene)
  })
  // ── 南側（對面，景美溪側）人行道、路緣（屬地面，不分組）
  {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    groundSheet(F, M.paving, -72, 28, U => [southBack(F, U), curbS(F, U)], 0.14, 1, 6)
    const step = 1.5
    for (let U = -72; U < 28 - 0.01; U += step) {
      const Ub = Math.min(28, U + step)
      if (Ub > -2.4 && U < 3.2) continue
      const a = curbS(F, U)
      const b = curbS(F, Ub)
      F.hexa(M.concrete, U, Ub, a - 0.18, a + 0.04, F.gh(U, a) - 0.1, F.gh(Ub, b) - 0.1, F.gh(U, a) + 0.17, F.gh(Ub, b) + 0.17, b - 0.18, b + 0.04)
    }
    for (const m of B.flush(ctx.scene, false)) m.receiveShadow = true
  }
  // ── 南側黑灰石砌矮牆（人行道後緣，14737/14739 右側）
  ctx.capture('obj:south-wall', '對面石砌矮牆', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const step = 1.5
    for (let U = -72; U < 28 - 0.01; U += step) {
      const Ub = Math.min(28, U + step)
      const a = southBack(F, U)
      const b = southBack(F, Ub)
      const ga = F.gh(U, a) + 0.14
      const gb = F.gh(Ub, b) + 0.14
      const h = U < -22 ? 0.95 : 0.85
      F.hexa(BM.stone, U, Ub, a - 0.45, a, ga - 0.5, gb - 0.5, ga + h, gb + h, b - 0.45, b)
      F.hexa(BM.canopyTop, U, Ub, a - 0.5, a + 0.04, ga + h, gb + h, ga + h + 0.08, gb + h + 0.08, b - 0.5, b + 0.04)
      solidQuad(F, U, Ub, a - 0.5, a + 0.05, b - 0.5, b + 0.05)
    }
    B.flush(ctx.scene)
  })
  // ── 南側蒲葵（矮牆後；14737/14739 右側高大扇葉棕櫚）
  ctx.capture('obj:palms-s', '對面蒲葵', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const list: [number, number, number][] = [
      [-52, 9.5, 1.3],
      [-45, 10.5, 1.0],
      [-38.5, 8.6, 1.4],
      [-32, 11.2, 1.1],
      [-26.5, 9.8, 1.2],
      [-21.5, 11.6, 2.2],
    ]
    list.forEach(([U, H, back], i) => {
      const D = southBack(F, U) - 0.5 - back
      const p = F.w(U, D)
      fanPalm(B, BM, p, F.gh(U, D), H, 91 + i)
      F.obs(ctx, U, D, 0.4)
    })
    B.flush(ctx.scene)
  })
  // ── 南側公車站：西端圓形傘狀混凝土候車亭（白色細柱一圈）、灰色資訊柱、長條平頂候車廊（細柱、長椅、藍色站牌柱＋LED）
  ctx.capture('obj:bus-stop-s', '對面公車站（圓頂候車亭與候車廊）', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    // 圓頂候車亭
    {
      const Uc = -17.6
      const Dc = curbS(F, Uc) - 2.9
      const R = 2.6
      const g0 = F.gh(Uc, Dc) + 0.14
      const p = F.w(Uc, Dc)
      const slab = new THREE.CylinderGeometry(R, R - 0.12, 0.3, 40, 1, true)
      slab.translate(p.x, g0 + 2.95, p.z)
      B.add(BM.canopyRim, slab)
      const under = new THREE.CircleGeometry(R - 0.12, 40)
      under.rotateX(Math.PI / 2)
      under.translate(p.x, g0 + 2.8, p.z)
      B.add(BM.canopyUnder, under)
      const dome = new THREE.SphereGeometry(R, 40, 6, 0, Math.PI * 2, 0, Math.PI / 2)
      dome.scale(1, 0.12, 1)
      dome.translate(p.x, g0 + 3.1, p.z)
      B.add(BM.canopyTop, dome)
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + 0.2
        const U = Uc + Math.cos(a) * (R - 0.45)
        const D = Dc + Math.sin(a) * (R - 0.45)
        F.rod(BM.column, [U, g0, D], [U, g0 + 2.82, D], 0.06, 8)
        F.obs(ctx, U, D, 0.14)
      }
      // 亭下靠牆圓弧長椅
      for (let k = 0; k < 5; k++) {
        const a = Math.PI * (1.25 + k * 0.125)
        const U = Uc + Math.cos(a) * 1.55
        const D = Dc + Math.sin(a) * 1.55
        F.box(BM.seat, U - 0.32, U + 0.32, g0 + 0.4, g0 + 0.46, D - 0.2, D + 0.2)
        F.box(BM.frame, U - 0.04, U + 0.04, g0, g0 + 0.4, D - 0.12, D + 0.12)
      }
    }
    // 灰色資訊柱（藍色頂框）
    {
      const U = -14.7
      const D = curbS(F, U) - 1.25
      const g0 = F.gh(U, D) + 0.14
      F.box(BM.infoGray, U - 0.3, U + 0.3, g0, g0 + 1.95, D - 0.17, D + 0.17)
      F.box(BM.busBlue, U - 0.31, U + 0.31, g0 + 1.72, g0 + 1.95, D - 0.18, D + 0.18)
      F.box(M.white, U - 0.24, U + 0.24, g0 + 0.5, g0 + 1.62, D + 0.17, D + 0.18)
      F.obs(ctx, U, D, 0.35)
    }
    // 長條平頂候車廊
    {
      const U0 = -12.4
      const U1 = 2.0
      const fr = (U: number) => curbS(F, U) - 1.0
      const bk = (U: number) => curbS(F, U) - 3.7
      const gy = (U: number) => F.gh(U, curbS(F, U) - 2.3) + 0.14
      const hR = 2.75
      for (let U = U0; U < U1 - 0.01; U += 1.8) {
        const Ub = Math.min(U1, U + 1.8)
        const ya = gy(U)
        const yb = gy(Ub)
        const f0 = fr(U) + 0.25
        const f1 = fr(Ub) + 0.25
        const b0 = bk(U) - 0.3
        const b1 = bk(Ub) - 0.3
        F.hexa(BM.roofLight, U, Ub, b0, f0, ya + hR, yb + hR, ya + hR + 0.12, yb + hR + 0.12, b1, f1)
        F.hexa(BM.roofEdge, U, Ub, f0 - 0.06, f0 + 0.04, ya + hR - 0.14, yb + hR - 0.14, ya + hR + 0.14, yb + hR + 0.14, f1 - 0.06, f1 + 0.04)
        F.hexa(BM.roofUnder, U, Ub, b0, f0, ya + hR - 0.02, yb + hR - 0.02, ya + hR, yb + hR, b1, f1)
      }
      for (let U = U0 + 0.2; U <= U1; U += 2.4) {
        const y = gy(U)
        for (const D of [fr(U), bk(U)]) {
          F.rod(BM.column, [U, y, D], [U, y + hR, D], 0.055, 8)
          F.obs(ctx, U, D, 0.13)
        }
      }
      // 長椅（靠後排柱）
      for (const [a, b] of [
        [-11.6, -8.8],
        [-6.6, -3.8],
        [-1.6, 1.2],
      ]) {
        const D = bk((a + b) / 2) + 0.45
        const y = gy((a + b) / 2)
        F.box(BM.seat, a, b, y + 0.42, y + 0.47, D - 0.22, D + 0.22)
        for (const U of [a + 0.25, b - 0.25]) F.box(BM.frame, U - 0.04, U + 0.04, y, y + 0.42, D - 0.14, D + 0.14)
        for (let U = a + 0.3; U < b; U += 0.7) F.obs(ctx, U, D, 0.22, 0.45)
      }
      // 藍色站牌柱＋頂端 LED（朝西、朝東兩面）
      const Us = -9.4
      const Ds = fr(Us) + 0.15
      const ys = F.gh(Us, Ds) + 0.14
      F.box(BM.busBlue, Us - 0.13, Us + 0.13, ys, ys + 2.3, Ds - 0.13, Ds + 0.13)
      const plate = busTex.stopPlate()
      facePlane(ctx, F, plate, 0.24, 0.72, Us - 0.135, ys + 1.75, Ds, F.yaw - Math.PI / 2)
      facePlane(ctx, F, plate, 0.24, 0.72, Us + 0.135, ys + 1.75, Ds, F.yaw + Math.PI / 2)
      F.box(M.black, Us - 0.09, Us + 0.09, ys + 2.3, ys + 2.62, Ds - 0.55, Ds + 0.55)
      const led = busTex.led()
      facePlane(ctx, F, led, 1.0, 0.26, Us - 0.095, ys + 2.46, Ds, F.yaw - Math.PI / 2)
      facePlane(ctx, F, led, 1.0, 0.26, Us + 0.095, ys + 2.46, Ds, F.yaw + Math.PI / 2)
      F.obs(ctx, Us, Ds, 0.25)
    }
    B.flush(ctx.scene)
  })
  // ── 南側紅綠燈懸臂桿：圓頂亭與候車廊之間（14739）。懸臂朝北伸過東行車道，燈面朝西迎向東行來車；臂上藍底「世新大學 ←」指示牌、禁止迴轉牌
  ctx.capture('obj:gate-signal-w', '對面紅綠燈懸臂桿（世新大學指示牌）', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const U = -13.3
    const D = curbS(F, U) - 0.5
    const g0 = F.gh(U, D) + 0.14
    signalPole(B, F, M, BM, U, D, g0, 6.6)
    F.rod(M.steel, [U, g0 + 6.1, D], [U, g0 + 6.35, D + 6.3], 0.075, 8)
    const Dh = D + 5.75
    F.box(M.black, U - 0.16, U + 0.16, g0 + 5.65, g0 + 6.05, Dh - 0.52, Dh + 0.52)
    F.box(M.steel, U - 0.02, U + 0.02, g0 + 6.05, g0 + 6.27, Dh - 0.03, Dh + 0.03)
    // 面朝西看：左（北，+D）紅、黃，右綠亮
    lamps(ctx, F, U - 0.17, [
      [g0 + 5.85, Dh + 0.33, RED_OFF],
      [g0 + 5.85, Dh, AMBER_OFF],
      [g0 + 5.85, Dh - 0.33, GREEN],
    ], F.yaw - Math.PI / 2)
    // 禁止迴轉牌
    const nu = new THREE.Mesh(new THREE.CircleGeometry(0.36, 28), new THREE.MeshBasicMaterial({ map: noUTurnTexture() }))
    const pn = F.w(U - 0.06, D + 4.55)
    nu.position.set(pn.x, g0 + 5.75, pn.z)
    nu.rotation.y = F.yaw - Math.PI / 2
    ctx.scene.add(nu)
    // 藍底「世新大學 ← Shih Hsin University」指示牌（背面灰鋼板）
    const Dg = D + 2.7
    F.box(M.steel, U - 0.04, U + 0.02, g0 + 5.2, g0 + 5.92, Dg - 0.82, Dg + 0.82)
    facePlane(ctx, F, busTex.guide(), 1.6, 0.72, U - 0.05, g0 + 5.56, Dg, F.yaw - Math.PI / 2)
    // 桿身直式號誌（朝西）
    F.box(M.black, U - 0.36, U - 0.1, g0 + 3.0, g0 + 3.85, D - 0.14, D + 0.14)
    lamps(ctx, F, U - 0.37, [
      [g0 + 3.7, D, RED_OFF],
      [g0 + 3.43, D, AMBER_OFF],
      [g0 + 3.16, D, GREEN],
    ], F.yaw - Math.PI / 2, 0.09)
    F.obs(ctx, U, D, 0.28)
    B.flush(ctx.scene)
  })
  // ── 斑馬線南端行人號誌（面朝北，給校門側等候的行人）
  ctx.capture('obj:ped-signal-s', '斑馬線南端行人號誌', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const U = 3.5
    const D = curbS(F, U) - 0.45
    const g0 = F.gh(U, D) + 0.14
    signalPole(B, F, M, BM, U, D, g0, 3.2)
    F.box(M.black, U - 0.17, U + 0.17, g0 + 2.3, g0 + 3.0, D + 0.12, D + 0.36)
    facePlane(ctx, F, busTex.ped(), 0.28, 0.6, U, g0 + 2.65, D + 0.37, F.yaw + Math.PI)
    F.obs(ctx, U, D, 0.25)
    B.flush(ctx.scene)
  })
  // ── 南側黃色人行護欄（候車廊以東沿路緣；14548–14550 右下前景）
  ctx.capture('obj:bus-railing-s', '對面黃色護欄', () => {
    const B = new Batch()
    const F = new FB(B, GATE_UF)
    const U0 = 4.0
    const U1 = 13.6
    const Dr = (U: number) => curbS(F, U) - 0.32
    const y = (U: number) => F.gh(U, Dr(U)) + 0.14
    for (let U = U0; U <= U1 + 0.01; U += 1.2) {
      F.rod(M.yellow, [U, y(U), Dr(U)], [U, y(U) + 1.0, Dr(U)], 0.035, 8)
    }
    for (let U = U0; U < U1 - 0.01; U += 1.2) {
      const Ub = Math.min(U1, U + 1.2)
      for (const h of [0.15, 0.55, 1.0]) F.rod(M.yellow, [U, y(U) + h, Dr(U)], [Ub, y(Ub) + h, Dr(Ub)], h === 1.0 ? 0.03 : 0.022, 6)
      for (let k = 1; k < 6; k++) {
        const Uk = U + ((Ub - U) * k) / 6
        F.rod(M.yellow, [Uk, y(Uk) + 0.15, Dr(Uk)], [Uk, y(Uk) + 0.55, Dr(Uk)], 0.012, 4)
      }
    }
    for (let U = U0; U <= U1; U += 0.6) F.obs(ctx, U, Dr(U), 0.16)
    B.flush(ctx.scene)
  })
}
