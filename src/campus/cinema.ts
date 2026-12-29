import * as THREE from 'three'
import { GATE_NORMAL, TUNNEL, TUNNEL_AXIS, groundHeight, walkHeight } from './data'
import { tk } from '../i18n'

/**
 * 電影感自動導覽的時間軸（約 2 分 50 秒，與配樂 tour-theme.mp3 同長）。
 *
 * 每個地點（一段字幕）由 1～3 個「角度」組成：地點之間以「淡黑」或「直切」轉場，同一地點的角度之間直切。
 * 每個角度以 2～4 個機位關鍵點與注視點描述，取樣時用 centripetal Catmull-Rom 曲線串起來，
 * 再套上緩入緩出、輕微手持晃動與 FOV 變化。
 * 這個模組只做純計算（不碰 DOM、音訊），方便單元測試檢查機位不會鑽進地形或建築。
 *
 * 座標：x 往東、z 往南、y 為高度（公尺）。
 */

export type V3 = [number, number, number]
export interface CineCaption {
  /** 官方導覽圖編號（可多個，以「・」連接顯示） */
  num: string
  title: string
  text: string
}
/** 一個地點裡的一個角度（鏡頭之間直切） */
export interface Angle {
  /** 這個角度的長度（秒）；最後一個角度省略，用到地點結束 */
  dur?: number
  pos: V3[]
  look: V3[]
  /** 起訖 FOV（度，垂直視角，以 16:9 畫面為準） */
  fov: [number, number]
  /** 速度曲線：io 緩入緩出、soft 接近等速、lin 等速、out 緩出 */
  ease?: 'io' | 'soft' | 'lin' | 'out'
  /** 手持晃動幅度（公尺） */
  shake?: number
  /** 鏡頭側傾（度，起訖） */
  roll?: [number, number]
  /** 在隧道或室內：檢查淨空時以步行面而非山頂地形為準 */
  inside?: boolean
}
/** 一個地點（一段字幕）：可由多個角度組成 */
export interface Shot {
  id: string
  t0: number
  t1: number
  /** 進入轉場：dip 先淡黑再淡入、cut 直切 */
  enter: 'dip' | 'cut'
  /** 淡入時間（秒，dip 用） */
  fadeIn?: number
  cap?: CineCaption
  angles: Angle[]
}

export const CINE_TOTAL = 169.5
/** 開場：0～1 秒畫面暗下、1.6 秒片頭字出現、5 秒第一個鏡頭淡入 */
export const INTRO_DARK = 1
export const TITLE_IN = 1.6
export const TITLE_OUT = 9.6
/** 片尾：結尾字卡、最後淡黑 */
export const END_IN = 157
export const END_OUT = 167.2
export const OUTRO_FADE: [number, number] = [165.4, 167.4]
const DIP_OUT = 0.5

// ─── 前校門附近的座標系：s 沿木柵路（往世界大廈為正）、d 往校內為正 ───
const GA = TUNNEL.pts[0]
const GN = GATE_NORMAL
const GU = { x: -GN.z, z: GN.x }
function gate(s: number, d: number, h: number): V3 {
  const x = GA.x + GU.x * s + GN.x * d
  const z = GA.z + GU.z * s + GN.z * d
  return [x, groundHeight(x, z) + h, z]
}
/** 隧道內：沿隧道軸前進 a 公尺（0 為門後隧道起點），高度相對步行面 */
function tun(a: number, h: number, side = 0): V3 {
  const o = TUNNEL_AXIS.o
  const t = TUNNEL_AXIS.n
  const x = o.x + t.x * a + TUNNEL_AXIS.u.x * side
  const z = o.z + t.z * a + TUNNEL_AXIS.u.z * side
  return [x, walkHeight(x, z) + h, z]
}
/** 地面以上 h 公尺 */
function at(x: number, z: number, h: number): V3 {
  return [x, groundHeight(x, z) + h, z]
}
/** 繞 (cx, cz) 的弧線機位：a 為方位角（度，0 = 南、90 = 東、180 = 北） */
function arc(cx: number, cz: number, r: number, y: number, a0: number, a1: number, n = 4): V3[] {
  const out: V3[] = []
  for (let i = 0; i < n; i++) {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / (n - 1))
    out.push([cx + Math.sin(a) * r, y, cz + Math.cos(a) * r])
  }
  return out
}

/**
 * 垂直空拍：在 (cx, cz) 正上方 h 公尺、半徑 r 的小圓上慢慢繞（a 同 arc 的方位角），鏡頭始終朝下看著中心，
 * 畫面會跟著旋轉。h 可給 [起, 訖] 讓鏡頭同時下降。
 */
function drone(cx: number, cz: number, h: number | [number, number], r: number, a0: number, a1: number, n = 4): { pos: V3[]; look: V3[] } {
  const g = groundHeight(cx, cz)
  const [h0, h1] = typeof h === 'number' ? [h, h] : h
  const pos = arc(cx, cz, r, 0, a0, a1, n).map((p, i): V3 => [p[0], g + h0 + ((h1 - h0) * i) / (n - 1), p[2]])
  return { pos, look: pos.map((): V3 => [cx, g, cz]) }
}

const TL = TUNNEL_AXIS.len

export const SHOTS: Shot[] = [
  {
    // 開場：東南高空斜斜滑向西邊 → 直切到前校門與木柵路正上方的垂直空拍
    id: 'aerial',
    t0: 5,
    t1: 17,
    enter: 'dip',
    fadeIn: 1.8,
    angles: [
      {
        dur: 6.5,
        pos: [
          [40, 240, 260],
          [-22, 208, 242],
          [-80, 178, 222],
        ],
        look: [
          [-40, 20, 40],
          [-92, 20, 56],
          [-140, 20, 70],
        ],
        fov: [48, 46],
        ease: 'soft',
        shake: 0.25,
      },
      { ...drone(-228, 84, [150, 120], 30, 200, 245), fov: [46, 46], ease: 'soft', shake: 0.15 },
    ],
  },
  {
    // 木柵路：對街橫移 → 道路上空俯看校門兩側 → 沿木柵路從東南方高處斜看世界大廈與屋頂招牌（慢慢拉遠）
    id: 'street',
    t0: 17,
    t1: 28,
    enter: 'dip',
    cap: { num: '02・03', title: tk('新聞大樓 J・世界大廈 W'), text: tk('木柵路一段旁，新聞大樓與粉色的世界大廈分立在校門兩側。') },
    angles: [
      { dur: 4.5, pos: [gate(-40, -26, 6.5), gate(-24, -26, 6)], look: [gate(-36, 14, 9), gate(-16, 11, 7.5)], fov: [42, 41], ease: 'soft', shake: 0.08 },
      { dur: 3.5, pos: [gate(-4, -62, 46), gate(2, -54, 41)], look: [gate(0, 12, 4), gate(2, 14, 4)], fov: [42, 40], ease: 'soft', shake: 0.12 },
      { pos: [gate(51, -27, 27), gate(58, -31, 31)], look: [gate(19, 10, 15), gate(20, 10, 15)], fov: [43, 44], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 前校門：高處俯看拱門與山丘 → 正面推軌，壓低到人眼高度穿過拱門
    id: 'gate',
    t0: 28,
    t1: 38,
    enter: 'dip',
    cap: { num: '01', title: tk('前校門'), text: tk('粉色石造拱門，是走進世新的第一個畫面。') },
    angles: [
      { dur: 3.5, pos: [gate(-20, -34, 28), gate(-13, -29, 24)], look: [gate(0, 6, 4), gate(0, 8, 4)], fov: [40, 40], ease: 'soft', shake: 0.1 },
      {
        // 起點在對面候車廊前緣的路緣（候車廊頂板約 2.9 m 高、在 d −21.5～−24.7，不能從後面穿過）
        pos: [gate(0.2, -20.2, 3.0), gate(0.15, -12, 2.4), gate(0.1, -4, 1.9)],
        look: [gate(0, 4, 6.8), tun(3, 4.4), tun(16, 2.1)],
        fov: [38, 50],
        ease: 'io',
        shake: 0.04,
      },
    ],
  },
  {
    // 穿山隧道：人眼高度一路直行到出口
    id: 'tunnel',
    t0: 38,
    t1: 47,
    enter: 'cut',
    cap: { num: '01', title: tk('穿山隧道'), text: tk('門後是一條筆直穿過山丘、約 70 公尺長的隧道。') },
    angles: [
      {
        pos: [tun(-4, 1.85), tun(TL * 0.35, 1.85), tun(TL * 0.75, 1.85), tun(TL + 4, 2.1)],
        look: [tun(18, 1.8), tun(TL * 0.35 + 24, 1.8), tun(TL * 0.75 + 24, 1.9), tun(TL + 30, 3)],
        fov: [52, 54],
        ease: 'lin',
        shake: 0.03,
        inside: true,
      },
    ],
  },
  {
    // 出隧道：往前升起 → 宿舍上空望向坡頂 → 行政大樓
    id: 'exit',
    t0: 47,
    t1: 58,
    enter: 'cut',
    cap: { num: '04・05', title: tk('學生宿舍・行政大樓'), text: tk('出了隧道沿坡道往上，宿舍與翠谷餐廳沿坡排列，坡頂就是行政大樓。') },
    angles: [
      { dur: 4.5, pos: [tun(TL + 4, 2.1), tun(TL + 9, 6), [-171, 35, 25]], look: [tun(TL + 30, 3), [-146, 29, 17], [-143, 30, 15]], fov: [54, 51], ease: 'soft', shake: 0.1 },
      { dur: 3.5, pos: [[-134, 28.9, 13], [-127.4, 27.3, 7.7]], look: [[-137, 28.8, 8], [-133, 28.55, 5.3]], fov: [66, 65], ease: 'soft', shake: 0.12 },
      { pos: [[-160, 66, -62], [-150, 62, -64]], look: [[-128, 30, -14], [-126, 30, -15]], fov: [44, 43], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 言論廣場與通識大樓：東南側高處弧繞 → 雕像正上方垂直空拍 → 東北高處越過舍我樓望向廣場與通識大樓
    //   （雕像四周樹很密，低角度一律被樹冠擋住，所以只用高處角度）
    id: 'speech',
    t0: 58,
    t1: 70,
    enter: 'dip',
    cap: { num: '06・09', title: tk('言論廣場・通識大樓'), text: tk('圖書館與通識大樓前的開放廣場，與八方廣場相連。') },
    angles: [
      { dur: 4.5, pos: [[-78, 25.2, -17], [-76.3, 24.65, -21.7]], look: [[-83, 25.2, -32], [-82, 25.0, -32.5]], fov: [64, 62], ease: 'soft', shake: 0.1 },
      { dur: 4, ...drone(-60, -45, [72, 62], 14, 120, 165), fov: [46, 46], ease: 'soft', shake: 0.1 },
      { pos: [[-10, 70, -90], [-18, 66, -86]], look: [[-60, 26, -45], [-62, 26, -44]], fov: [46, 45], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 圖書館：東側高處橫移 → 西北側高處望向校園 → 屋頂正上方
    id: 'library',
    t0: 70,
    t1: 80,
    enter: 'dip',
    cap: { num: '08', title: tk('圖書館 L'), text: tk('校區西北側最大的建築，前方有戶外劇場與階梯。') },
    angles: [
      { dur: 4, pos: [[-108.2, 33.75, -35.4], [-109.6, 33.8, -38.2]], look: [[-112, 36, -44], [-112, 36.1, -44]], fov: [63, 61], ease: 'soft', shake: 0.1 },
      { dur: 3.5, pos: [[-168, 86, -148], [-152, 82, -150]], look: [[-110, 30, -80], [-107, 30, -80]], fov: [44, 43], ease: 'soft', shake: 0.12 },
      { ...drone(-110, -82, [82, 74], 16, -30, 15), fov: [46, 46], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 廣電大樓 T：長焦從南面高空下降 → 正上方垂直空拍（四周林木茂密，斜角容易被樹冠擋住）
    id: 'media',
    t0: 80,
    t1: 90,
    enter: 'dip',
    cap: { num: '07', title: tk('廣電大樓 T'), text: tk('藏在南面山坡林間、男生第二宿舍東側的廣電大樓。') },
    angles: [
      { dur: 5, pos: [[-57, 126, 136], [-53, 117, 127]], look: [[-50, 20, 41], [-50, 20, 39]], fov: [38, 36], ease: 'soft', shake: 0.12 },
      { ...drone(-50, 38, [62, 54], 8, 180, 230), fov: [46, 46], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 舍我樓：全部從西側中庭拍，正對圓柱塔上直書的「舍我樓」字樣
    //   西北高空下降 → 長焦正面推近字樣 → 西南側高處看整棟
    id: 'shewo',
    t0: 90,
    t1: 101,
    enter: 'dip',
    cap: { num: '12・13', title: tk('舍我樓 R・舍我樓 S'), text: tk('紅磚色的舍我樓；圓柱塔上直書「舍我樓」，面向西側的言論廣場。') },
    angles: [
      { dur: 4, pos: [[-75, 84, -78], [-58, 70, -62]], look: [[-1, 50, -43], [-1, 53, -43]], fov: [44, 40], ease: 'soft', shake: 0.1 },
      { dur: 3.5, pos: [[-44, 52, -43.5], [-35, 56, -43.5]], look: [[-1, 55, -43], [-1, 55.5, -43]], fov: [26, 23], ease: 'lin', shake: 0.05 },
      { pos: arc(4, -42, 80, 70, -110, -86, 3), look: [[4, 40, -42], [4, 40, -42], [4, 40, -42]], fov: [44, 42], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 學校廣場與八風舞台：南側高處弧繞 → 廣場正上方 → 從廣場那側低空滑過八風舞台（南側緊鄰矮房，不繞到後面）
    id: 'plaza',
    t0: 101,
    t1: 111,
    enter: 'dip',
    cap: { num: '14・15', title: tk('學校廣場・八風舞台'), text: tk('舍我樓與大禮堂之間的大廣場，北端是後校門，南端是圓形的八風舞台。') },
    angles: [
      { dur: 4, pos: arc(78, -20, 66, 72, 15, -5, 3), look: [[78, 22, -20], [79, 22, -21], [79, 22, -21]], fov: [46, 46], ease: 'soft', shake: 0.08 },
      { dur: 3, ...drone(80, -22, [84, 76], 18, 0, 40), fov: [48, 48], ease: 'soft', shake: 0.08 },
      { pos: arc(87.7, 7.15, 18, 0, 200, 160, 3).map(p => at(p[0], p[2], 5)), look: [at(87.7, 7.15, 1.5), at(87.7, 7.15, 1.5), at(87.7, 7.15, 1.5)], fov: [46, 46], ease: 'soft', shake: 0.06 },
    ],
  },
  {
    // 大禮堂：弧繞西側立面 → 西北高處看屋頂、操場與八風舞台 → 東南高處連同廣場與操場
    id: 'auditorium',
    t0: 111,
    t1: 122,
    enter: 'dip',
    cap: { num: '17', title: tk('大禮堂 A'), text: tk('白牆紅豎條的大禮堂，北側有階梯步道通往操場。') },
    angles: [
      { dur: 4, pos: arc(118, -14, 62, 36, -52, -82, 3), look: [[118, 31, -12], [119, 31, -13], [119, 31, -13]], fov: [44, 43], ease: 'soft', shake: 0.1 },
      { dur: 3.5, pos: [[100, 62, -90], [106, 60, -92]], look: [[120, 24, -15], [121, 24, -15]], fov: [44, 44], ease: 'soft', shake: 0.1 },
      { pos: [[176, 76, 56], [168, 72, 63]], look: [[118, 25, -14], [116, 25, -14]], fov: [44, 43], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 操場：貼著跑道低空掠過 → 操場正上方 → 拉起望向傳播大廈
    id: 'field',
    t0: 122,
    t1: 133,
    enter: 'dip',
    cap: { num: '18', title: tk('操場'), text: tk('紅色跑道與綠色球場；沿北緣步道往東走，就到傳播大廈。') },
    angles: [
      { dur: 4.5, pos: [at(170, -28, 2.6), at(196, -27, 3.2)], look: [[204, 21, -16], [234, 21, -12]], fov: [56, 52], ease: 'soft', shake: 0.1 },
      { dur: 3.5, ...drone(206, -14, [98, 90], 22, 180, 225), fov: [50, 50], ease: 'soft', shake: 0.1 },
      { pos: [at(214, -27, 8), [222, 32, -30]], look: [[258, 26, -6], [262, 30, -4]], fov: [50, 48], ease: 'soft', shake: 0.12 },
    ],
  },
  {
    // 傳播大廈 C 棟：西側弧繞 → 東側入口前，「傳播大廈」字樣入鏡 → 東南高處望回操場
    id: 'comm',
    t0: 133,
    t1: 144,
    enter: 'dip',
    cap: { num: '19', title: tk('傳播大廈 C'), text: tk('新聞傳播學院所在地，位於操場東側後方；入口在東側階梯。') },
    angles: [
      { dur: 4, pos: arc(264, -4, 62, 44, -104, -126, 3), look: [[264, 30, -4], [264, 30, -5], [264, 30, -5]], fov: [44, 43], ease: 'soft', shake: 0.1 },
      { dur: 3.5, pos: [at(305, 10, 3), at(304, 8, 6)], look: [[279, 22, 4], [279, 24, 3]], fov: [50, 48], ease: 'soft', shake: 0.06 },
      { pos: [[322, 86, 62], [313, 82, 68]], look: [[262, 24, -4], [260, 24, -6]], fov: [44, 43], ease: 'soft', shake: 0.1 },
    ],
  },
  {
    // 管院大樓與全媒體大樓：全部從北側的噴水池廣場拍
    //   北側高空下降 → 噴水池北側低空升起望向管院柱廊 → 廣場東緣（東邊緊鄰矮房）隔著噴水池望向全媒體大樓的巨幅海報
    id: 'management',
    t0: 144,
    t1: 154,
    enter: 'dip',
    cap: { num: '11・20', title: tk('管院大樓 M・全媒體大樓'), text: tk('管理學院大樓前的噴水池廣場；西側 8 層的全媒體大樓掛著巨幅海報。') },
    angles: [
      { dur: 4, pos: [[206, 80, 150], [196, 66, 162]], look: [[174, 14, 214], [174, 15, 214]], fov: [44, 42], ease: 'soft', shake: 0.1 },
      { dur: 3, pos: [at(181, 185, 3), at(180, 189, 7)], look: [at(172, 226, 6), at(172, 226, 8)], fov: [50, 48], ease: 'soft', shake: 0.06 },
      { pos: [at(191, 207, 4), at(190, 201, 5.5)], look: [[152, 16.5, 210], [152, 17.5, 207]], fov: [50, 48], ease: 'soft', shake: 0.06 },
    ],
  },
  {
    // 片尾：拉高拉遠，俯看整座依山而建的校園
    id: 'finale',
    t0: 154,
    t1: CINE_TOTAL,
    enter: 'dip',
    fadeIn: 0.9,
    angles: [
      {
        pos: [
          [150, 190, 170],
          [110, 260, 215],
          [60, 330, 250],
        ],
        look: [
          [60, 22, 30],
          [40, 21, 45],
          [25, 20, 60],
        ],
        fov: [48, 50],
        ease: 'out',
        shake: 0.25,
      },
    ],
  },
]

export const TITLE = { kicker: 'SHIH HSIN UNIVERSITY', title: tk('世新大學'), sub: tk('一座依山而建的校園') }
export const END_CARD = { title: tk('世新大學・漫遊校園'), sub: tk('從前校門，一路走到傳播大廈 C 棟') }

export interface CinePose {
  pos: THREE.Vector3
  look: THREE.Vector3
  fov: number
  roll: number
  /** 黑幕不透明度 0～1 */
  veil: number
  shot: Shot | null
  shotIndex: number
  /** 目前的角度（ANGLES 的索引） */
  angle: Angle | null
  angleIndex: number
  /** 字幕顯示中（該鏡頭的 cap） */
  capOn: boolean
  titleOn: boolean
  endOn: boolean
  /** 陰影聚焦中心與範圍 */
  focus: { x: number; z: number; wide: boolean }
}

/** 所有角度攤平成一條時間軸（每個地點的角度首尾相接） */
export interface AngleSpan {
  shot: number
  /** 在該地點中的第幾個角度 */
  index: number
  t0: number
  t1: number
  angle: Angle
}
export const ANGLES: AngleSpan[] = SHOTS.flatMap((s, si) => {
  let t = s.t0
  return s.angles.map((a, ai): AngleSpan => {
    const t1 = ai === s.angles.length - 1 ? s.t1 : t + (a.dur ?? 0)
    const span = { shot: si, index: ai, t0: t, t1, angle: a }
    t = t1
    return span
  })
})

interface Prepared {
  pos: THREE.CatmullRomCurve3 | null
  look: THREE.CatmullRomCurve3 | null
  p0: THREE.Vector3
  l0: THREE.Vector3
}
const toV = (a: V3) => new THREE.Vector3(a[0], a[1], a[2])
const prepared: Prepared[] = ANGLES.map(({ angle: a }) => {
  const pts = a.pos.map(toV)
  const lks = a.look.map(toV)
  return {
    pos: pts.length > 1 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : null,
    look: lks.length > 1 ? new THREE.CatmullRomCurve3(lks, false, 'centripetal') : null,
    p0: pts[0],
    l0: lks[0],
  }
})

function ease(kind: Angle['ease'], u: number): number {
  if (kind === 'lin') return u
  if (kind === 'out') return 1 - Math.pow(1 - u, 2.2)
  // 柔和版 smootherstep；io 緩入緩出（與等速混合避免中段過快），soft 幾乎等速（直切前後仍在動）
  const s = u * u * u * (u * (u * 6 - 15) + 10)
  return kind === 'soft' ? s * 0.25 + u * 0.75 : s * 0.7 + u * 0.3
}

export function shotIndexAt(t: number): number {
  for (let i = 0; i < SHOTS.length; i++) if (t < SHOTS[i].t1) return t >= SHOTS[i].t0 ? i : Math.max(0, i - 1)
  return SHOTS.length - 1
}
export function angleIndexAt(t: number): number {
  for (let i = 0; i < ANGLES.length; i++) if (t < ANGLES[i].t1) return i
  return ANGLES.length - 1
}

/** 依時間計算黑幕：開場暗下、鏡頭間淡黑、片尾淡黑 */
export function veilAt(t: number): number {
  if (t < INTRO_DARK) return Math.max(0, t / INTRO_DARK)
  if (t < SHOTS[0].t0) return 1
  if (t >= OUTRO_FADE[1]) return 1
  let v = 0
  if (t > OUTRO_FADE[0]) v = (t - OUTRO_FADE[0]) / (OUTRO_FADE[1] - OUTRO_FADE[0])
  for (let i = 0; i < SHOTS.length; i++) {
    const s = SHOTS[i]
    if (s.enter !== 'dip') continue
    const fin = s.fadeIn ?? 0.6
    // 本鏡頭開頭淡入
    if (t >= s.t0 && t < s.t0 + fin) v = Math.max(v, 1 - (t - s.t0) / fin)
    // 前一鏡頭結尾淡出
    if (i > 0 && t < s.t0 && t >= s.t0 - DIP_OUT) v = Math.max(v, (t - (s.t0 - DIP_OUT)) / DIP_OUT)
  }
  return Math.min(1, Math.max(0, v))
}

/** 手持晃動：數個不同頻率的正弦疊加（可重現，不用亂數） */
function wobble(t: number, seed: number): number {
  return Math.sin(t * 0.83 + seed) * 0.55 + Math.sin(t * 1.71 + seed * 2.3) * 0.3 + Math.sin(t * 3.1 + seed * 0.7) * 0.15
}

/**
 * 取樣時間 t 的機位。aspect 為畫面寬高比：直向手機時加大 FOV，讓主體仍留在畫面中。
 * 回傳的 Vector3 為共用物件，呼叫端請立即使用或 clone。
 */
const OUT: CinePose = {
  pos: new THREE.Vector3(),
  look: new THREE.Vector3(),
  fov: 45,
  roll: 0,
  veil: 0,
  shot: null,
  shotIndex: 0,
  angle: null,
  angleIndex: 0,
  capOn: false,
  titleOn: false,
  endOn: false,
  focus: { x: 0, z: 0, wide: false },
}
export function cinePose(t: number, aspect = 16 / 9, reduced = false): CinePose {
  const tt = Math.max(t, SHOTS[0].t0)
  const k = angleIndexAt(tt)
  const sp = ANGLES[k]
  const a = sp.angle
  const i = sp.shot
  const s = SHOTS[i]
  const pr = prepared[k]
  const u = THREE.MathUtils.clamp((t - sp.t0) / (sp.t1 - sp.t0), 0, 1)
  const e = ease(a.ease, u)
  if (pr.pos) pr.pos.getPointAt(e, OUT.pos)
  else OUT.pos.copy(pr.p0)
  if (pr.look) pr.look.getPointAt(e, OUT.look)
  else OUT.look.copy(pr.l0)
  const sh = reduced ? 0 : (a.shake ?? 0)
  if (sh) {
    OUT.pos.x += wobble(t, 1.3) * sh
    OUT.pos.y += wobble(t, 4.1) * sh * 0.6
    OUT.pos.z += wobble(t, 7.7) * sh
    OUT.look.x += wobble(t * 0.8, 2.9) * sh * 1.6
    OUT.look.y += wobble(t * 0.8, 5.3) * sh
  }
  let fov = a.fov[0] + (a.fov[1] - a.fov[0]) * e
  // 以 16:9 為基準；畫面越窄（直向手機）就把垂直視角放大，維持差不多的水平取景
  if (aspect < 16 / 9) {
    const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * ((16 / 9) / aspect) ** 0.75)
    fov = Math.min(92, THREE.MathUtils.radToDeg(h))
  }
  OUT.fov = fov
  OUT.roll = a.roll ? THREE.MathUtils.degToRad(a.roll[0] + (a.roll[1] - a.roll[0]) * e) : 0
  OUT.angle = a
  OUT.angleIndex = k
  OUT.veil = veilAt(t)
  OUT.shot = s
  OUT.shotIndex = i
  OUT.capOn = !!s.cap && t >= s.t0 + 1.1 && t < s.t1 - 1.0
  OUT.titleOn = t >= TITLE_IN && t < TITLE_OUT
  OUT.endOn = t >= END_IN && t < END_OUT
  const high = OUT.pos.y - groundHeight(OUT.pos.x, OUT.pos.z) > 38
  const fx = high ? (OUT.pos.x + OUT.look.x) / 2 : OUT.look.x
  const fz = high ? (OUT.pos.z + OUT.look.z) / 2 : OUT.look.z
  OUT.focus.x = fx
  OUT.focus.z = fz
  OUT.focus.wide = high
  return OUT
}

/**
 * 鏡頭表指紋：預錄的導覽影片（public/tour/，scripts/record-tour.mjs）會把錄製當時的值記在
 * src/campus/tourVideo.json。改了鏡頭位置、時間或淡黑而沒有重錄時兩者不符，網站改用即時 3D
 * 播放，避免影片畫面與字幕、片頭片尾字卡的時間對不上。字幕文字（cap）不影響影片畫面，不列入。
 */
export const TIMELINE_KEY = fnv1a(
  // 數值先四捨五入到 0.1 mm：機位由三角函數算出，不同瀏覽器（甚至 Node 與 Chrome）最後一位小數會不同，
  // 不先取整，指紋就會因瀏覽器而異，Safari／Firefox 會永遠判定影片不符而改用即時 3D
  JSON.stringify({ total: CINE_TOTAL, intro: INTRO_DARK, dip: DIP_OUT, shots: SHOTS, angles: ANGLES }, (k, v) =>
    k === 'cap' ? undefined : typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v,
  ),
)

function fnv1a(s: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
