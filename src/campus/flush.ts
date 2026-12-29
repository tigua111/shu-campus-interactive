import type { Vec2 } from './data'

/**
 * 校舍外牆齊平（2026-11-05 使用者回報世界大廈牆角閃爍）：兩棟建築的外框邊共線且重疊時，兩面牆畫在同一平面上，
 * 走動時深度互相搶、畫面閃爍。這裡只調整「繪製用」的外框（碰撞資料不變）：
 *   ‧同向齊平（例：生活之窗 LW 嵌在世界大廈 W 牆角）→ 較矮者該邊往外推 gap，矮樓立面固定畫在前面；
 *   ‧背靠背（例：舍我樓 SW 的女兒牆貼著 S 的西牆）→ 較矮者該邊往內縮 gap，女兒牆不再與鄰樓牆面同平面。
 * 同高時以 id 字母序較前者讓位，結果固定、不依載入順序。
 */
export interface FlushWall {
  id: string
  pts: Vec2[]
  /** 屋頂高度（公尺） */
  top: number
}

/** 2 cm 內視為同一直線 */
const LINE_EPS = 0.02
/** 方向夾角 sin 小於此值視為平行 */
const ANGLE_EPS = 0.01
/** 重疊長度至少 20 cm 才處理 */
const MIN_OVERLAP = 0.2
/** 屋頂高差 5 cm 內視為同高 */
const TOP_EPS = 0.05

export function insidePoly(p: Vec2, poly: Vec2[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/** 外框邊 a→b 的單位外法向量（指向多邊形外側） */
export function outwardNormal(a: Vec2, b: Vec2, poly: Vec2[]): Vec2 {
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1
  const n = { x: (b.z - a.z) / len, z: -(b.x - a.x) / len }
  const m = { x: (a.x + b.x) / 2 + n.x * 0.05, z: (a.z + b.z) / 2 + n.z * 0.05 }
  return insidePoly(m, poly) ? { x: -n.x, z: -n.z } : n
}

/** 兩條邊是否共線並重疊（回傳重疊長度，不共線為 0） */
function collinearOverlap(a: Vec2, b: Vec2, c: Vec2, d: Vec2): number {
  const ex = b.x - a.x
  const ez = b.z - a.z
  const L = Math.hypot(ex, ez)
  const fx = d.x - c.x
  const fz = d.z - c.z
  const M = Math.hypot(fx, fz)
  if (L < 1e-6 || M < 1e-6) return 0
  if (Math.abs(ex * fz - ez * fx) / (L * M) > ANGLE_EPS) return 0
  const ux = ex / L
  const uz = ez / L
  // c、d 到 a→b 直線的距離
  const dist = (p: Vec2) => Math.abs((p.x - a.x) * uz - (p.z - a.z) * ux)
  if (dist(c) > LINE_EPS || dist(d) > LINE_EPS) return 0
  const t = (p: Vec2) => (p.x - a.x) * ux + (p.z - a.z) * uz
  const lo = Math.max(0, Math.min(t(c), t(d)))
  const hi = Math.min(L, Math.max(t(c), t(d)))
  return Math.max(0, hi - lo)
}

/** 每條邊的位移量（＋往外、－往內、0 不動）；第 i 條邊為 pts[i]→pts[i+1] */
export function flushOffsets(self: FlushWall, others: FlushWall[], gap = 0.03): number[] {
  const P = self.pts
  const out = new Array<number>(P.length).fill(0)
  for (let i = 0; i < P.length; i++) {
    const a = P[i]
    const b = P[(i + 1) % P.length]
    for (const o of others) {
      if (o.id === self.id) continue
      const yields = self.top < o.top - TOP_EPS || (Math.abs(self.top - o.top) <= TOP_EPS && self.id < o.id)
      if (!yields) continue
      const Q = o.pts
      let hit = false
      for (let j = 0; j < Q.length && !hit; j++) {
        const c = Q[j]
        const d = Q[(j + 1) % Q.length]
        if (collinearOverlap(a, b, c, d) < MIN_OVERLAP) continue
        const ns = outwardNormal(a, b, P)
        const no = outwardNormal(c, d, Q)
        out[i] = ns.x * no.x + ns.z * no.z > 0 ? gap : -gap
        hit = true
      }
      if (hit) break
    }
  }
  return out
}

/** 依每條邊的位移量平移外框邊（相鄰邊取直線交點，未移動的鄰邊維持在原直線上） */
export function offsetPoly(pts: Vec2[], d: number[]): Vec2[] {
  const n = pts.length
  if (d.every(v => v === 0)) return pts
  const normals = pts.map((a, i) => outwardNormal(a, pts[(i + 1) % n], pts))
  return pts.map((v, k) => {
    const ip = (k - 1 + n) % n
    const dp = d[ip]
    const dn = d[k]
    if (dp === 0 && dn === 0) return v
    const np = normals[ip]
    const nn = normals[k]
    // 前一邊方向、後一邊方向
    const a0 = pts[ip]
    const b1 = pts[(k + 1) % n]
    const ep = { x: v.x - a0.x, z: v.z - a0.z }
    const en = { x: b1.x - v.x, z: b1.z - v.z }
    const cr = ep.x * en.z - ep.z * en.x
    const lp = Math.hypot(ep.x, ep.z) || 1
    const ln = Math.hypot(en.x, en.z) || 1
    const simple = { x: v.x + np.x * dp + nn.x * dn, z: v.z + np.z * dp + nn.z * dn }
    if (Math.abs(cr) / (lp * ln) < 0.2) return simple
    // 兩條平移後直線的交點：p = v + np·dp + s·ep ＝ v + nn·dn + t·en
    const px = np.x * dp - nn.x * dn
    const pz = np.z * dp - nn.z * dn
    // s·ep − t·en = −(px, pz)
    const s = (-px * -en.z - -pz * -en.x) / (ep.x * -en.z - ep.z * -en.x)
    const q = { x: v.x + np.x * dp + s * ep.x, z: v.z + np.z * dp + s * ep.z }
    if (Math.hypot(q.x - v.x, q.z - v.z) > 6 * Math.max(Math.abs(dp), Math.abs(dn))) return simple
    return q
  })
}

export function separateFlush(self: FlushWall, others: FlushWall[], gap = 0.03): Vec2[] {
  return offsetPoly(self.pts, flushOffsets(self, others, gap))
}
