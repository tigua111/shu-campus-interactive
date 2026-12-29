import * as THREE from 'three'
import { groundHeight } from './data'
import { scenes } from './tourCast'
import { tk } from '../i18n'

/**
 * 電影感自動導覽的時間軸（約 2 分 50 秒，與配樂 tour-theme.mp3 同長）。
 *
 * 每個地點由 2～4 個「角度」組成：地點之間以「淡黑」或「直切」轉場，同一地點的角度之間直切。
 * 每個角度以一個穩定機位或多個機位關鍵點與注視點描述，取樣時用 centripetal Catmull-Rom 曲線串起來，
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
  /** Pan in sensor widths during a locked-off optical zoom. */
  pan?: number
  zoom?: number
}
/** 一個地點：可由多個角度組成 */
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

// 以光學變焦和偏軸取景保持主體淨空，避開臨路樹幹與屋簷。
// 圖書館由館名、紅色空橋到館門；80 秒接圓桌。與行人共用同一條秒數時間軸。
export const SHOTS: Shot[] = [
  { id: 'aerial', t0: 5, t1: 17.0, enter: 'dip', fadeIn: 1.8, angles: [
    { dur: 6.5, pos: [[-20.3, 208.7, 242.65]], look: [[-89.82, 19.76, 55.37]], fov: [50, 50], zoom: 1.16, pan: -1, ease: 'soft' },
    { dur: 5.5, pos: [[-280, 95, 156]], look: [[-224, 27, 78]], fov: [49, 49], zoom: 1.23, pan: 1, ease: 'soft' },
  ] },
  { id: 'street', t0: 17, t1: 28.0, enter: 'dip', angles: [
    { dur: 4, pos: [[-268, 43, 80]], look: [[-241, 39, 63]], fov: [58, 58], zoom: 1.11, pan: 1, ease: 'soft' },
    { dur: 3.5, pos: [[-277.11, 67.94, 124.11]], look: [[-222.45, 29.82, 78.69]], fov: [45, 45], zoom: 0.87, pan: 1, ease: 'soft' },
    { dur: 3.5, pos: [[-218.8, 53.15, 146.55]], look: [[-212.47, 41.33, 94.57]], fov: [47, 47], zoom: 1.13, pan: -1, ease: 'soft' },
  ] },
  { id: 'gate', t0: 28, t1: 38, enter: 'dip', angles: [
    { dur: 4, pos: [[-267.42, 50.89, 94.91]], look: [[-227.66, 29.43, 81.89]], fov: [44, 44], zoom: 1.17, pan: 1, ease: 'soft' },
    { dur: 6, pos: [[-241.89, 27.62, 94.59]], look: [[-223.43, 29.22, 78.38]], fov: [51, 51], zoom: 1.15, pan: 0, ease: 'soft' },
  ] },
  { id: 'tunnel', t0: 38, t1: 47, enter: 'cut', angles: [
    { dur: 5, pos: [[-220.4, 28.35, 75.68]], look: [[-189.6, 29.9, 48.58]], fov: [56, 56], zoom: 1.13, pan: 0, ease: 'soft', inside: true },
    { dur: 4, pos: [[-203.52, 29.77, 60.81]], look: [[-185.47, 30.88, 44.96]], fov: [56, 56], zoom: 1.1, pan: 0, ease: 'soft', inside: true },
  ] },
  { id: 'exit', t0: 47, t1: 54, enter: 'cut', angles: [
    { dur: 4, pos: [[-171.4, 34.98, 32.04]], look: [[-149.34, 29.81, 17.82]], fov: [58, 58], zoom: 1.18, pan: 1, ease: 'soft' },
    { dur: 3, pos: [[-142, 30, 20]], look: [[-129, 28, 3]], fov: [62, 62], zoom: 1.1, pan: 1, ease: 'soft' },
  ] },
  { id: 'shops', t0: 54, t1: 70.0, enter: 'cut', angles: [
    { dur: 5.5, pos: [[-135, 28, 13]], look: [[-126, 27, 1]], fov: [64, 64], zoom: 1.14, pan: 0, ease: 'soft', inside: true },
    { dur: 4.5, pos: [[-130.63, 28.05, 10.46]], look: [[-134.97, 28.67, 6.65]], fov: [67, 67], zoom: 1.1, pan: 1, ease: 'soft', inside: true },
    { dur: 3.0, pos: [[-128.154, 27.7, -3.279]], look: [[-124, 27.4, -4]], fov: [67, 67], zoom: 1.16, pan: -1, ease: 'soft', inside: true },
    { dur: 3.0, pos: [[-123.586, 27.7, -3.133]], look: [[-117, 27.6, -8]], fov: [70, 70], zoom: 0.89, pan: 1, ease: 'soft', inside: true },
  ] },
  { id: 'library', t0: 70, t1: 80.0, enter: 'dip', angles: [
    { dur: 4.5, pos: [[-112, 48, -32]], look: [[-109, 54, -52]], fov: [45, 45], zoom: 1.36, pan: -1, ease: 'soft', inside: true },
    { dur: 2.5, pos: [[-108, 39.67, -42.46]], look: [[-112.2, 39.5, -49]], fov: [52, 52], zoom: 1.2, pan: 0, ease: 'soft', inside: true },
    { dur: 3.0, pos: [[-109.9, 39.59, -46.6]], look: [[-112.7, 39.45, -51.4]], fov: [49, 49], zoom: 1.28, pan: 0, ease: 'soft', inside: true },
  ] },
  { id: 'speech', t0: 80, t1: 90.0, enter: 'dip', angles: [
    { dur: 4.5, pos: [[-77, 25, -21]], look: [[-86, 24, -40]], fov: [61, 61], zoom: 1.08, pan: 1, ease: 'soft' },
    { dur: 5.5, pos: [[-80, 24.8, -24]], look: [[-83, 24.5, -34]], fov: [54, 54], zoom: 1.14, pan: 1, ease: 'soft' },
  ] },
  { id: 'shewo', t0: 90, t1: 101.0, enter: 'dip', angles: [
    { dur: 5.5, pos: [[-66, 73, -68]], look: [[-1, 51, -43]], fov: [45, 45], zoom: 1.2, pan: 1, ease: 'soft' },
    { dur: 5.5, pos: [[-45, 55, -43.5]], look: [[-1, 57.6, -43]], fov: [33, 33], zoom: 1.14, pan: -1, ease: 'soft' },
  ] },
  { id: 'plaza', t0: 101, t1: 111, enter: 'dip', angles: [
    { dur: 4, pos: [[83.71, 72.03, 45.68]], look: [[78.62, 21.99, -20.56]], fov: [49, 49], zoom: 1.16, pan: 1, ease: 'soft' },
    { dur: 6, pos: [[84.4, 22.65, -17]], look: [[86, 22.12, 4]], fov: [50, 50], zoom: 1.12, pan: 1, ease: 'soft' },
  ] },
  { id: 'auditorium', t0: 111, t1: 122.0, enter: 'dip', angles: [
    { dur: 5.5, pos: [[79, 22.97, -8.5]], look: [[109, 25.7, -14]], fov: [55, 55], zoom: 1.1, pan: 0, ease: 'soft' },
    { dur: 5.5, pos: [[172.06, 74, 59.54]], look: [[117.1, 25.01, -14]], fov: [48, 48], zoom: 1.2, pan: -1, ease: 'soft' },
  ] },
  { id: 'field', t0: 122, t1: 133.0, enter: 'dip', angles: [
    { dur: 5.5, pos: [[180, 20.5, -26]], look: [[204, 19.6, -21]], fov: [51, 51], zoom: 1.2, pan: 1, ease: 'soft' },
    { dur: 5.5, pos: [[197.65, 111.99, -34.29]], look: [[206, 18.03, -14]], fov: [51, 51], zoom: 0.85, pan: -1, ease: 'soft' },
  ] },
  { id: 'comm', t0: 133, t1: 144.0, enter: 'dip', angles: [
    { dur: 4.5, pos: [[207.84, 44.02, -30.19]], look: [[263.91, 30.05, -4.57]], fov: [48, 48], zoom: 1.19, pan: 1, ease: 'soft' },
    { dur: 3.5, pos: [[296, 20.15, 7.4]], look: [[281, 22.2, 4]], fov: [54, 54], zoom: 1.25, pan: -1, ease: 'soft' },
    { dur: 3.0, pos: [[317.54, 84.02, 65]], look: [[261.02, 23.93, -5]], fov: [45, 45], zoom: 1.12, pan: -1, ease: 'soft' },
  ] },
  { id: 'management', t0: 144, t1: 154, enter: 'dip', angles: [
    { dur: 4, pos: [[201.04, 73.01, 155.98]], look: [[173.9, 14.54, 214]], fov: [45, 45], zoom: 1.15, pan: -1, ease: 'soft' },
    { dur: 6, pos: [[181, 14.75, 195.8]], look: [[175.3, 15.38, 211.5]], fov: [55, 55], zoom: 1.06, pan: 0, ease: 'soft' },
  ] },
  { id: 'finale', t0: 154, t1: 169.5, enter: 'dip', fadeIn: 0.9, angles: [
    { dur: 5.5, pos: [[150, 190, 170]], look: [[60, 22, 30]], fov: [50, 50], zoom: 0.84, pan: 1, ease: 'soft' },
    { dur: 10.0, pos: [[66, 340, 260]], look: [[14, 20, 45]], fov: [52, 52], zoom: 0.76, pan: -1, ease: 'soft' },
  ] },
]

export const TITLE = { kicker: 'SHIH HSIN UNIVERSITY', title: tk('世新大學'), sub: tk('一座依山而建的校園') }
export const END_CARD = { title: tk('世新大學・漫遊校園'), sub: tk('從前校門，一路走到傳播大廈 C 棟') }

export interface CinePose {
  pos: THREE.Vector3
  look: THREE.Vector3
  fov: number
  roll: number
  shift: number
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
  shift: 0,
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
  OUT.shift = 0
  if (a.zoom) {
    const from = Math.max(1, 1 / a.zoom), to = Math.max(1, a.zoom)
    const z = from + (to - from) * e
    const scale = 1.025 * z
    OUT.shift = reduced ? 0 : (a.pan ?? 0) * (scale - 1) * 0.72 * (a.zoom > 1 ? 1 : -1)
    fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) / scale))
  }
  OUT.fov = fov
  OUT.roll = a.roll ? THREE.MathUtils.degToRad(a.roll[0] + (a.roll[1] - a.roll[0]) * e) : 0
  OUT.angle = a
  OUT.angleIndex = k
  OUT.veil = veilAt(t)
  OUT.shot = s
  OUT.shotIndex = i
  OUT.capOn = false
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
  JSON.stringify({ total: CINE_TOTAL, intro: INTRO_DARK, dip: DIP_OUT, cast: scenes, shots: SHOTS, angles: ANGLES }, (k, v) =>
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
