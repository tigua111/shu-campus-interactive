import { t } from '../i18n'
/**
 * 畫面設定（畫質、幀率、導覽配樂、NPC 語音、導覽播放方式）：存在 localStorage，全站共用（步行、俯瞰、電影導覽）。
 * 這裡只放純邏輯（換算與限幀），套用到 renderer 的部分在 main.ts。
 */

export type QualityId = 'auto' | '720' | '1080' | '1440' | '2160'
export type FpsCap = 30 | 60 | 120
/** 自動導覽播放方式：video＝播放預先錄好的影片（舊電腦也流暢）；live＝即時 3D 繪製（畫質、幀率依設定） */
export type TourPlay = 'video' | 'live'

export interface RenderSettings {
  quality: QualityId
  fps: FpsCap
  /** 步行與俯瞰的浮動地標是否顯示名稱，關閉時仍保留編號 */
  landmarkNames: boolean
  /** 電影導覽是否播放配樂 */
  music: boolean
  /** NPC 對話是否播放語音 */
  voice: boolean
  /** 電影導覽的播放方式 */
  tour: TourPlay
}

export interface QualityOption {
  id: QualityId
  label: string
  /** 目標解析度（auto 為 0） */
  w: number
  h: number
}

export const QUALITIES: readonly QualityOption[] = [
  { id: 'auto', label: t('自動'), w: 0, h: 0 },
  { id: '720', label: '720p', w: 1280, h: 720 },
  { id: '1080', label: '1080p', w: 1920, h: 1080 },
  { id: '1440', label: '2K', w: 2560, h: 1440 },
  { id: '2160', label: '4K', w: 3840, h: 2160 },
]
export const FPS_CAPS: readonly FpsCap[] = [30, 60, 120]
export const TOUR_PLAYS: readonly { id: TourPlay; label: string }[] = [
  { id: 'live', label: t('即時 3D') },
]
export const DEFAULT_SETTINGS: Readonly<RenderSettings> = { quality: 'auto', fps: 60, landmarkNames: true, music: true, voice: true, tour: 'live' }

const KEY = 'shucampus.render'

type Store = Pick<Storage, 'getItem' | 'setItem'>
const defaultStore = (): Store | undefined => {
  try {
    return window.localStorage
  } catch {
    return undefined
  }
}

/** 讀取設定；沒有、損毀或值不合法時用預設值 */
export function loadSettings(store: Store | undefined = defaultStore(), mobile = false): RenderSettings {
  const s: RenderSettings = { ...DEFAULT_SETTINGS, fps: mobile ? 30 : DEFAULT_SETTINGS.fps }
  try {
    const raw = store?.getItem(KEY)
    if (!raw) return s
    const v = JSON.parse(raw) as Partial<RenderSettings>
    if (QUALITIES.some(q => q.id === v.quality)) s.quality = v.quality as QualityId
    if (FPS_CAPS.includes(v.fps as FpsCap)) s.fps = v.fps as FpsCap
    if (typeof v.landmarkNames === 'boolean') s.landmarkNames = v.landmarkNames
    if (typeof v.music === 'boolean') s.music = v.music
    if (typeof v.voice === 'boolean') s.voice = v.voice
    if (TOUR_PLAYS.some(t => t.id === v.tour)) s.tour = v.tour as TourPlay
  } catch {
    /* 損毀的設定：用預設值 */
  }
  return s
}

export function saveSettings(s: RenderSettings, store: Store | undefined = defaultStore()): void {
  try {
    store?.setItem(KEY, JSON.stringify({ quality: s.quality, fps: s.fps, landmarkNames: s.landmarkNames, music: s.music, voice: s.voice, tour: s.tour }))
  } catch {
    /* 無痕模式或儲存空間已滿：只在這次開啟有效 */
  }
}

/**
 * 導覽影片要用哪個版本：hd＝1080p（約 2.5 倍檔案大小）、sd＝720p。
 * 畫質選 720p 時一律 sd；選 1080p 以上一律 hd；「自動」時桌機且螢幕實際像素寬（長邊）超過 1400 才用 hd，
 * 手機／平板（觸控）或開啟「省流量」時用 sd。
 */
export function videoVariant(quality: QualityId, coarse: boolean, screenLongPx: number, saveData: boolean): 'hd' | 'sd' {
  if (quality === '720') return 'sd'
  if (quality !== 'auto') return 'hd'
  return !coarse && !saveData && screenLongPx > 1400 ? 'hd' : 'sd'
}

export function qualityOption(id: QualityId): QualityOption {
  return QUALITIES.find(q => q.id === id) ?? QUALITIES[0]
}

/**
 * 固定畫質要用的像素比（auto 回傳 null，交給自適應解析度）。
 * 讓繪圖緩衝的像素總數等於該解析度：16:9 全螢幕時剛好是 1920×1080、3840×2160；
 * 其他比例（直向手機、瀏覽器分頁）維持相同像素量。長邊不超過顯示卡上限 maxDim。
 */
export function presetRatio(id: QualityId, w: number, h: number, maxDim: number): number | null {
  const q = qualityOption(id)
  if (!q.w) return null
  const cw = Math.max(1, w)
  const ch = Math.max(1, h)
  const r = Math.sqrt((q.w * q.h) / (cw * ch))
  const cap = maxDim / Math.max(cw, ch)
  return Math.max(0.25, Math.min(r, cap, 8))
}

/** 固定畫質是否被顯示卡上限截斷 */
export function presetCapped(id: QualityId, w: number, h: number, maxDim: number): boolean {
  const q = qualityOption(id)
  if (!q.w) return false
  return Math.sqrt((q.w * q.h) / (Math.max(1, w) * Math.max(1, h))) > maxDim / Math.max(1, w, h) + 1e-6
}

/**
 * 限制幀率：每次 requestAnimationFrame 都呼叫 tick，回傳這一次要不要畫。
 * 累積器保留餘數，所以螢幕 144 Hz、上限 120 時平均仍是 120 FPS（不會掉到 72）。
 */
export class FrameLimiter {
  private acc = 0
  tick(dt: number, fps: number): boolean {
    const interval = 1 / fps
    this.acc += Math.max(0, dt)
    // 容許 2 ms 誤差：螢幕剛好等於上限時每一幀都畫
    if (this.acc < interval - 0.002) return false
    // 餘數最多保留半個間隔：長時間停頓（切頁、卡頓）後不會連續補畫好幾幀
    this.acc = Math.max(-interval / 2, Math.min(this.acc - interval, interval / 2))
    return true
  }
  reset(): void {
    this.acc = 0
  }
}

/** 由 requestAnimationFrame 間隔估算螢幕更新率（取中位數，忽略切頁等長停頓） */
export class RefreshMeter {
  private readonly s: number[] = []
  push(dt: number): void {
    if (!(dt > 0.002 && dt < 0.1)) return
    this.s.push(dt)
    if (this.s.length > 48) this.s.shift()
  }
  get hz(): number {
    if (this.s.length < 8) return 0
    const a = [...this.s].sort((x, y) => x - y)
    return Math.round(1 / a[a.length >> 1])
  }
}

/**
 * 主迴圈節拍：限幀＋估算螢幕更新率。
 * 更新率只用「上一次 rAF 沒有算圖」之後的間隔估算：顯示卡算不過來時（例如 4K），有算圖的間隔
 * 會被拉長，直接拿來估會把「算圖慢」誤判成「螢幕只有 30 Hz」。幀率上限低於螢幕時本來就有
 * 空閒幀；probe() 可以再空跑幾次 rAF 探測（畫面停在上一幀，例如打開設定面板時）。
 */
export class FramePacer {
  private readonly limiter = new FrameLimiter()
  private readonly meter = new RefreshMeter()
  private idlePrev = false
  private probeLeft = 0
  /** dt：與上一次 rAF 的間隔（秒）；回傳這一次要不要畫 */
  tick(dt: number, fps: number): boolean {
    if (this.idlePrev) this.meter.push(dt)
    if (this.probeLeft > 0) {
      this.probeLeft--
      this.idlePrev = true
      return false
    }
    const draw = this.limiter.tick(dt, fps)
    this.idlePrev = !draw
    return draw
  }
  /** 接下來空跑 n 次 rAF 量測螢幕更新率 */
  probe(n = 9): void {
    this.probeLeft = Math.max(this.probeLeft, n)
  }
  /** 改幀率上限時重設累積器 */
  reset(): void {
    this.limiter.reset()
  }
  /** 估算的螢幕更新率（Hz）；樣本不足時為 0 */
  get hz(): number {
    return this.meter.hz
  }
}
