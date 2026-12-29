import * as THREE from 'three'
import themeUrl from '../assets/tour-theme.mp3?url'
import { CINE_TOTAL, END_CARD, INTRO_DARK, TIMELINE_KEY, TITLE, cinePose } from './cinema'
import TOUR_VIDEO from './tourVideo.json'
import type { Explorer, ExplorerSnapshot } from './explorer'
import { FilmGrade } from './filmGrade'
import type { CampusWorld } from './world'
import { CinemaOverlay } from '../ui/cinemaOverlay'
import { renderSplit } from './depthSplit'
import { VideoPreloader } from './tourPreload'

/** 退出後要去哪裡：back 回到進入前的模式；walk／overview 直接切到該模式；reset 回校門口步行 */
export type CineExit = 'back' | 'walk' | 'overview' | 'reset'
/** 這次導覽實際的播放方式：video＝播放預錄影片；live＝即時 3D 繪製 */
export type TourSource = 'video' | 'live'
type Phase = 'idle' | 'play' | 'leave' | 'reveal'

const LEAVE_DUR = 0.45
const REVEAL_DUR = 0.75
const MUSIC_VOL = 0.85
/** 預錄影片（scripts/record-tour.mjs 產生，放在 public/tour/）：影片時間 = 時間軸時間 */
const VIDEO_FILES = { hd: 'tour/tour-1080.mp4', sd: 'tour/tour-720.mp4' }
const VIDEO_TYPE = 'video/mp4; codecs="avc1.640028, mp4a.40.2"'
/** 緩衝超過這麼久才顯示「影片載入中…」 */
const LOADING_AFTER = 0.6
/**
 * 開場淡黑結束後這麼久還沒有第一格畫面（伺服器沒回應、網路卡住但瀏覽器沒有回報錯誤）就改為即時 3D，
 * 不讓訪客一直看著黑畫面。影片開始播放之後的緩衝只顯示「影片載入中…」，不會切換。
 */
const FIRST_FRAME_LIMIT = 15

/**
 * 預錄影片可用：tourVideo.json 有版本（已錄製），且錄製時的鏡頭表指紋與目前相同。
 * 版本（影片內容雜湊）加在網址後面（?v=），換新影片時瀏覽器與伺服器快取不會拿到舊檔。
 */
const VIDEO_MATCH = !!TOUR_VIDEO.version && TOUR_VIDEO.timeline === TIMELINE_KEY
if (TOUR_VIDEO.version && !VIDEO_MATCH) console.warn('導覽影片與目前的鏡頭表不符（改了鏡頭但沒有重錄 pnpm record），自動導覽改用即時 3D 播放')

let canVideo: boolean | undefined
/** 有可用的導覽影片，且瀏覽器能播放 H.264／AAC 的 MP4（幾乎所有現行瀏覽器都可以） */
function canPlayVideo(): boolean {
  if (canVideo === undefined) {
    try {
      canVideo = VIDEO_MATCH && document.createElement('video').canPlayType(VIDEO_TYPE) !== ''
    } catch {
      canVideo = false
    }
  }
  return canVideo
}

export interface CinemaTourOptions {
  renderer: THREE.WebGLRenderer
  world: CampusWorld
  explorer: Explorer
  host: HTMLElement
  coarse: boolean
  reduced: boolean
  /** 是否播放配樂（設定面板的「導覽配樂」） */
  music: boolean
  /** 這次導覽是否優先播放預錄影片（設定面板「導覽播放」；網址加 ?tour=live 可強制即時 3D） */
  preferVideo: () => boolean
  /** 影片版本：hd＝1080p、sd＝720p */
  videoVariant: () => 'hd' | 'sd'
  /** 還原進入前狀態後呼叫，交給 main 依 to 切換模式 */
  exited: (to: CineExit) => void
  /** 右上齒輪：打開設定面板 */
  settings: (anchor: HTMLElement) => void
  /** 配樂開關或可否播放改變（設定面板顯示用） */
  musicState: (on: boolean, available: boolean) => void
  /** 播放方式改變（開始導覽、影片無法播放而改為即時 3D） */
  sourceState?: (src: TourSource, fallback: boolean) => void
  /** 瀏覽器開啟「節省數據」：不預先下載導覽影片 */
  saveData?: () => boolean
  /** 導覽影片預先下載的狀態或進度改變（設定面板顯示用） */
  preloadState?: () => void
}

/**
 * 電影感自動導覽：
 * 按下「自動導覽」→ 畫面暗下、上下黑邊滑入 → 依 cinema.ts 的鏡頭表運鏡（約 2 分 50 秒）＋電影調色＋器樂配樂＋文字字幕
 * → 片尾淡黑後自動退出；左上「退出導覽」或 Esc 可隨時退出，回到原本的操作模式與位置。
 *
 * 播放方式：
 * - video（預設）：播放預錄好的同一段導覽影片（含調色與配樂）。導覽期間 3D 完全不繪製，只剩影片硬體解碼，
 *   舊電腦、手機也流暢。字幕、字卡、黑邊、按鈕與進度線仍由網頁依影片時間疊上。影片無法載入或播放時，
 *   自動改為即時 3D，從同一秒接續。
 * - live：即時繪製 3D（畫質、幀率依設定面板）。
 */
export class CinemaTour {
  phase: Phase = 'idle'
  /** 時間軸目前時間（秒） */
  t = 0
  /** 這次導覽的播放方式 */
  source: TourSource = 'live'
  /** 這次導覽原本要播影片，但影片無法播放而改為即時 3D */
  fellBack = false
  /** 測試用：凍結時間軸（截圖逐鏡檢查） */
  hold = false
  /** 測試用：取景覆寫（找機位用；null 時依時間軸） */
  scout: { pos: [number, number, number]; look: [number, number, number]; fov: number } | null = null
  /** 測試用：導覽中實際繪製 3D 的次數（影片播放時應維持不變） */
  liveFrames = 0
  /** 導覽影片預先下載（打開網站、場景載入完成後開始，見 preloadVideo） */
  readonly preload = new VideoPreloader()
  /** 這次導覽播放的是已預先下載的本機影片 */
  videoLocal = false
  readonly overlay: CinemaOverlay
  private snap: ExplorerSnapshot | null = null
  private exitTo: CineExit = 'back'
  private phaseT = 0
  private veilFrom = 0
  private veilNow = 0
  private grade?: FilmGrade
  private audio?: HTMLAudioElement
  private ctx?: AudioContext
  private gain?: GainNode
  private musicOn: boolean
  private musicOk = true
  private syncT = 0
  private size = { w: 1, h: 1, pr: 1 }
  private readonly entry = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 70 }
  // 影片播放
  private video?: HTMLVideoElement
  /** 影片畫面已顯示（蓋住 3D） */
  private videoOn = false
  /** 這次播放影片已經出現過畫面（之後的停頓只是緩衝） */
  private videoShown = false
  /** 開場淡黑用的時鐘（影片還沒開始走時也讓畫面先暗下） */
  private entryT = 0
  private waitT = 0
  private heldVideo = false
  private retryT = 0
  /** 影片還沒載入資訊時要跳到的時間（載入後套用） */
  private pendingSeek: number | null = null

  constructor(private readonly o: CinemaTourOptions) {
    this.musicOn = o.music
    this.preload.onChange = () => o.preloadState?.()
    this.overlay = new CinemaOverlay(o.host, TITLE, END_CARD, {
      exit: () => this.exit('back'),
      settings: anchor => o.settings(anchor),
    })
    document.addEventListener('visibilitychange', () => {
      if (!this.active) return
      if (this.source === 'video') {
        const v = this.video
        if (!v) return
        if (document.hidden) v.pause()
        else if (!this.hold) this.playVideo()
        return
      }
      if (!this.audio || this.phase !== 'play') return
      if (document.hidden) this.audio.pause()
      else if (this.musicOn) void this.audio.play().catch(() => undefined)
    })
  }

  /** 鏡頭由導覽控制中（含退出前的淡黑） */
  get active(): boolean {
    return this.phase === 'play' || this.phase === 'leave'
  }
  get playing(): boolean {
    return this.phase === 'play'
  }
  /** 導覽結束後要回到的狀態（進入導覽前的模式與視角；沒在導覽時為 null） */
  get returnSnapshot(): ExplorerSnapshot | null {
    return this.active ? this.snap : null
  }
  get musicEnabled(): boolean {
    return this.musicOn
  }

  /** 開始導覽（必須在使用者點擊／按鍵的事件中呼叫，影片與音樂才能有聲播放） */
  start(): void {
    if (this.phase === 'play' || this.phase === 'leave') return
    if (this.phase === 'reveal') this.overlay.hide()
    const { explorer, world } = this.o
    this.snap = explorer.snapshot()
    const cam = explorer.camera
    this.entry.pos.copy(cam.position)
    this.entry.quat.copy(cam.quaternion)
    this.entry.fov = cam.fov
    explorer.setMode('tour')
    this.t = 0
    this.entryT = 0
    this.waitT = 0
    this.retryT = 0
    this.pendingSeek = null
    this.fellBack = false
    this.veilNow = 0
    this.phase = 'play'
    this.exitTo = 'back'
    this.syncT = 0
    document.body.classList.add('is-cine')
    world.setGuides(false)
    this.overlay.setProgress(0)
    this.overlay.setVeil(0)
    this.overlay.setLoading(false)
    this.overlay.show(true)
    this.source = this.o.preferVideo() && canPlayVideo() ? 'video' : 'live'
    // 設定為「影片」但這個版本沒有可用影片（或瀏覽器不支援）：改用即時 3D，設定面板會說明
    this.fellBack = this.o.preferVideo() && this.source === 'live'
    if (this.source === 'video') this.startVideo()
    else {
      this.ensureGrade()
      this.startMusic(0)
    }
    this.o.sourceState?.(this.source, false)
  }

  /** 退出導覽：先淡黑，再還原到進入前的模式（或 to 指定的模式） */
  exit(to: CineExit = 'back'): void {
    if (this.phase !== 'play') return
    this.exitTo = to
    this.phase = 'leave'
    this.phaseT = 0
    this.veilFrom = this.veilNow
    this.overlay.setLoading(false)
    if (this.source === 'live') this.fadeMusic(0, LEAVE_DUR)
  }

  /** 測試／除錯用：跳到時間軸某一秒 */
  seek(t: number): void {
    if (this.phase !== 'play') return
    this.t = Math.max(0, Math.min(CINE_TOTAL - 0.05, t))
    if (this.source === 'video' && this.video) {
      this.entryT = INTRO_DARK
      this.pendingSeek = this.t
      return
    }
    if (this.audio && this.audio.readyState >= 1) this.audio.currentTime = Math.min(this.t, (this.audio.duration || CINE_TOTAL) - 0.05)
  }

  /** 導覽中切換播放方式（設定面板）：從目前這一秒接續 */
  setSource(src: TourSource): void {
    if (this.phase !== 'play' || src === this.source) return
    if (src === 'video') {
      if (!canPlayVideo()) return
      this.stopMusic()
      this.source = 'video'
      this.fellBack = false
      this.entryT = INTRO_DARK
      const at = this.t
      this.startVideo()
      this.pendingSeek = at
    } else {
      this.source = 'live'
      this.stopVideo()
      this.entryT = INTRO_DARK
      this.ensureGrade()
      this.startMusic(this.t)
    }
    this.o.sourceState?.(this.source, false)
  }

  /**
   * 背景預先下載這次會播放的導覽影片（main 在場景載入完成後、設定改變時呼叫；導覽結束後也會續傳）。
   * 導覽進行中不動作；播放方式為「即時 3D」、沒有可用影片或瀏覽器開啟「節省數據」時不下載（並中止進行中的下載）。
   */
  preloadVideo(): void {
    if (this.phase === 'play' || this.phase === 'leave') return
    if (!this.o.preferVideo() || !canPlayVideo() || this.o.saveData?.()) {
      this.preload.abort()
      return
    }
    const variant = this.o.videoVariant()
    this.preload.load(this.videoUrl(variant), TOUR_VIDEO.files[variant].bytes)
  }

  /** 導覽影片的網址（版本加在 ?v=，換新影片時快取不會拿到舊檔） */
  private videoUrl(variant: 'hd' | 'sd'): string {
    return new URL(`${VIDEO_FILES[variant]}?v=${TOUR_VIDEO.version}`, document.baseURI).href
  }

  /** 導覽影片的實際解析度（尚未載入時為 0） */
  get videoSize(): { w: number; h: number } {
    return { w: this.video?.videoWidth ?? 0, h: this.video?.videoHeight ?? 0 }
  }

  resize(w: number, h: number, pixelRatio: number): void {
    this.size = { w, h, pr: pixelRatio }
    this.fitVideo()
    if (this.grade) {
      this.grade.setSamples(this.samples())
      this.grade.setSize(w, h, pixelRatio)
    }
  }

  update(dt: number): void {
    if (this.phase === 'idle') return
    if (this.phase === 'reveal') {
      this.phaseT += dt
      const f = Math.min(1, this.phaseT / REVEAL_DUR)
      this.overlay.setVeil(1 - f * f * (3 - 2 * f))
      if (f >= 1) {
        this.overlay.hide()
        this.phase = 'idle'
      }
      return
    }
    // play / leave：時間軸前進（影片播放時以影片時間為準）
    const video = this.source === 'video' ? this.video : undefined
    if (video) this.advanceVideo(dt, video)
    else {
      if (!this.hold) this.t = Math.min(CINE_TOTAL, this.t + dt)
      if (this.phase === 'play') this.syncMusic(dt)
    }
    const aspect = this.size.w / Math.max(1, this.size.h)
    const p = cinePose(this.t, aspect, this.o.reduced)
    let veil: number
    if (video) {
      // 影片裡已有鏡頭間的淡黑；這裡只負責開場（目前畫面→全黑）與影片還沒出現前的全黑
      veil = this.videoOn ? 0 : this.t < INTRO_DARK ? p.veil : 1
    } else {
      this.poseCamera(p)
      veil = this.scout ? 0 : p.veil
    }
    if (this.phase === 'leave') {
      this.phaseT += dt
      const f = Math.min(1, this.phaseT / LEAVE_DUR)
      veil = Math.max(veil, this.veilFrom + (1 - this.veilFrom) * f)
      if (video) video.volume = Math.max(0, 1 - f)
      if (f >= 1) {
        this.overlay.setVeil(1)
        this.finish()
        return
      }
    }
    this.veilNow = veil
    this.overlay.setVeil(veil)
    this.overlay.setTitle(p.titleOn && this.phase === 'play')
    this.overlay.setEnd(p.endOn && this.phase === 'play')
    this.overlay.setCaption(p.shot?.cap, p.capOn && this.phase === 'play' && !this.scout)
    this.overlay.setProgress(this.t / CINE_TOTAL)
    this.overlay.setLoading(!!video && this.phase === 'play' && this.waitT > LOADING_AFTER)
    if (this.phase === 'play' && this.t >= CINE_TOTAL) {
      // 片尾已全黑：直接還原
      this.exitTo = 'back'
      this.phase = 'leave'
      this.phaseT = LEAVE_DUR
      this.veilFrom = 1
      this.fadeMusic(0, 0.2)
    }
  }

  /** 以電影調色濾鏡算圖（導覽中取代一般 renderer.render）；影片播放時不畫 3D（畫布停在進入前最後一格，被黑幕與影片蓋住） */
  render(elapsed: number): void {
    if (this.source === 'video') return
    this.liveFrames++
    const strength = Math.min(1, this.t / INTRO_DARK)
    if (this.grade) this.grade.render(elapsed, strength)
    else renderSplit(this.o.renderer, this.o.world.scene, this.o.explorer.camera)
  }

  private poseCamera(p: ReturnType<typeof cinePose>): void {
    const cam = this.o.explorer.camera
    if (this.t < INTRO_DARK) {
      // 開場暗下的這一秒維持原本畫面（之後全黑期間先擺好第一個鏡頭，讓著色器預先編譯）
      cam.position.copy(this.entry.pos)
      cam.quaternion.copy(this.entry.quat)
      this.setFov(this.entry.fov)
    } else if (this.scout) {
      cam.position.set(...this.scout.pos)
      cam.up.set(0, 1, 0)
      cam.lookAt(...this.scout.look)
      this.setFov(this.scout.fov)
    } else {
      cam.position.copy(p.pos)
      cam.up.set(0, 1, 0)
      cam.lookAt(p.look)
      if (p.roll) cam.rotateZ(p.roll)
      this.setFov(p.fov)
    }
    const sc = this.scout
    if (sc) this.o.world.setShadowFocus(sc.look[0], sc.look[2], sc.pos[1] - sc.look[1] > 30)
    else this.o.world.setShadowFocus(p.focus.x, p.focus.z, p.focus.wide)
  }

  private finish(): void {
    const { explorer, world } = this.o
    this.stopMusic()
    this.stopVideo()
    if (this.snap) explorer.restore(this.snap)
    this.snap = null
    world.setGuides(true)
    document.body.classList.remove('is-cine')
    this.overlay.setCaption(null, false)
    this.overlay.setTitle(false)
    this.overlay.setEnd(false)
    this.overlay.setLoading(false)
    this.overlay.show(false)
    this.phase = 'reveal'
    this.phaseT = 0
    this.o.exited(this.exitTo)
    // 導覽前沒下載完（被中止）：續傳，下次導覽就能直接播放
    this.preloadVideo()
  }

  private setFov(f: number): void {
    const cam = this.o.explorer.camera
    if (Math.abs(cam.fov - f) < 0.01) return
    cam.fov = f
    cam.updateProjectionMatrix()
  }

  /**
   * 濾鏡的多重取樣：像素比 ≥ 1.75（超取樣，邊緣已經夠平滑）或超過 2K 像素量時改 2×，
   * 避免 4K 時半浮點緩衝 ×4 取樣吃掉太多顯示記憶體。
   */
  private samples(): number {
    const px = this.size.w * this.size.h * this.size.pr * this.size.pr
    const base = this.o.coarse ? 2 : 4
    return this.size.pr >= 1.75 || px > 2560 * 1440 * 1.05 ? Math.min(base, 2) : base
  }

  private ensureGrade(): void {
    if (this.grade) return
    try {
      this.grade = new FilmGrade(this.o.renderer, this.o.world.scene, this.o.explorer.camera, this.samples())
      this.grade.setSize(this.size.w, this.size.h, this.size.pr)
    } catch (err) {
      // 少數裝置不支援浮點渲染目標：退回無濾鏡（仍有黑邊與字幕）
      console.warn('電影濾鏡無法啟用', err)
      this.grade = undefined
    }
  }

  // ─── 影片播放 ───────────────────────────────────────
  private ensureVideo(): HTMLVideoElement {
    if (this.video) return this.video
    const v = document.createElement('video')
    v.className = 'cine-video'
    v.playsInline = true
    v.setAttribute('playsinline', '')
    v.setAttribute('webkit-playsinline', '')
    v.setAttribute('disablepictureinpicture', '')
    v.setAttribute('disableremoteplayback', '')
    v.setAttribute('aria-hidden', 'true')
    v.controls = false
    v.preload = 'none' // 影片由 preloadVideo 預先下載；沒下載完時，開始導覽才邊下載邊播放
    v.addEventListener('error', () => this.videoFailed('error'))
    this.overlay.mountMedia(v)
    this.video = v
    this.fitVideo()
    return v
  }

  /** 寬於 16:9 的畫面填滿（上下由黑邊遮住）；較窄的畫面（直向手機、4:3 平板）完整顯示不裁切 */
  private fitVideo(): void {
    this.video?.classList.toggle('is-fit', this.size.w / Math.max(1, this.size.h) < 16 / 9 - 0.02)
  }

  private setVideoOn(on: boolean): void {
    if (on) this.videoShown = true
    if (on === this.videoOn) return
    this.videoOn = on
    this.video?.classList.toggle('is-on', on)
  }

  private startVideo(): void {
    const v = this.ensureVideo()
    const net = this.videoUrl(this.o.videoVariant())
    // 已預先下載完成：直接播放本機影片。還沒下載完：中止預先下載，改為邊下載邊播放（不讓兩條下載互搶頻寬；
    // 已下載的部分通常留在瀏覽器快取，可以接著用），導覽結束後再續傳
    const local = this.preload.ready(net)
    if (!local) this.preload.abort()
    this.videoLocal = !!local
    const want = local ?? net
    if (v.src !== want) v.src = want
    v.preload = 'auto'
    v.muted = !this.musicOn
    v.volume = 1
    this.setVideoOn(false)
    this.videoShown = false
    this.heldVideo = false
    try {
      if (v.currentTime > 0) v.currentTime = 0
    } catch {
      /* 尚未載入：從頭播放 */
    }
    this.o.musicState(this.musicOn, true)
    this.playVideo()
  }

  private playVideo(): void {
    const v = this.video
    if (!v || this.source !== 'video' || !this.active) return
    void v.play().catch((err: DOMException) => {
      if (this.source !== 'video' || !this.active) return
      if (err?.name === 'NotAllowedError' && !v.muted) {
        // 瀏覽器不允許有聲自動播放：先靜音播放（可在設定面板打開配樂）
        v.muted = true
        this.o.musicState(false, true)
        void v.play().catch(() => this.videoFailed('play'))
      } else if (err?.name === 'NotSupportedError') this.videoFailed('unsupported')
      // AbortError（播放被暫停或換來源打斷）不處理
    })
  }

  /** 影片時間驅動時間軸；影片還沒開始走時，開場淡黑照常進行，之後在全黑中等待影片 */
  private advanceVideo(dt: number, v: HTMLVideoElement): void {
    if (this.pendingSeek !== null) {
      if (v.readyState < 1) {
        // 等影片載入長度資訊才能跳轉：時間軸先停在原處（全黑等待）
        this.setVideoOn(false)
        this.waitT += dt
        if (!this.videoShown && this.waitT > FIRST_FRAME_LIMIT) this.videoFailed('timeout')
        return
      }
      try {
        v.currentTime = this.pendingSeek
      } catch {
        /* 忽略 */
      }
      this.pendingSeek = null
    }
    if (this.hold) {
      if (!v.paused) v.pause()
      this.heldVideo = true
      if (v.readyState >= 2) this.setVideoOn(true)
      return
    }
    if (this.heldVideo) {
      this.heldVideo = false
      this.playVideo()
    }
    this.entryT = Math.min(INTRO_DARK, this.entryT + dt)
    const vt = v.ended ? CINE_TOTAL : v.currentTime
    this.t = Math.min(CINE_TOTAL, Math.max(this.entryT, vt))
    if (this.entryT >= INTRO_DARK && v.readyState >= 2) this.setVideoOn(true)
    const waiting = this.entryT >= INTRO_DARK && !v.ended && (v.readyState < 3 || v.seeking || v.paused)
    this.waitT = waiting ? this.waitT + dt : 0
    if (waiting && !this.videoShown && v.readyState < 2 && this.waitT > FIRST_FRAME_LIMIT) {
      this.videoFailed('timeout')
      return
    }
    // 影片停住（例如切回分頁後沒有自動續播）：每 1.5 秒再試一次播放
    if (waiting && v.paused && !document.hidden && this.phase === 'play') {
      this.retryT += dt
      if (this.retryT > 1.5) {
        this.retryT = 0
        this.playVideo()
      }
    } else this.retryT = 0
  }

  /** 影片無法載入或播放：改為即時 3D，從目前這一秒接續 */
  private videoFailed(why: string): void {
    if (this.source !== 'video' || !this.active) return
    console.warn('導覽影片無法播放，改為即時 3D', why, this.video?.error?.code)
    this.source = 'live'
    this.fellBack = true
    this.pendingSeek = null
    this.stopVideo()
    if (why === 'timeout' && this.video) {
      // 停止仍在進行的下載，頻寬留給即時 3D；之後切回影片會重新設定來源
      this.video.removeAttribute('src')
      this.video.load()
    }
    this.entryT = INTRO_DARK
    this.ensureGrade()
    if (this.phase === 'play') this.startMusic(this.t)
    this.o.sourceState?.('live', true)
  }

  private stopVideo(): void {
    const v = this.video
    this.setVideoOn(false)
    this.waitT = 0
    if (!v) return
    v.pause()
    v.volume = 1
  }

  // ─── 配樂（即時 3D 時使用；影片播放時配樂在影片音軌裡） ─────────
  private startMusic(at: number): void {
    if (!this.audio) {
      const a = new Audio(themeUrl)
      a.preload = 'auto'
      a.loop = false
      a.addEventListener('error', () => {
        this.musicOk = false
        this.o.musicState(false, false)
      })
      this.audio = a
      try {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (AC) {
          this.ctx = new AC()
          this.gain = this.ctx.createGain()
          this.ctx.createMediaElementSource(a).connect(this.gain).connect(this.ctx.destination)
        }
      } catch {
        this.ctx = undefined
        this.gain = undefined
      }
    }
    const a = this.audio
    void this.ctx?.resume().catch(() => undefined)
    a.muted = !this.musicOn
    try {
      a.currentTime = at
    } catch {
      /* 尚未載入時無法設定，播放時從頭開始（之後由 syncMusic 對時） */
    }
    if (this.gain && this.ctx) {
      this.gain.gain.cancelScheduledValues(this.ctx.currentTime)
      this.gain.gain.setValueAtTime(0, this.ctx.currentTime)
      this.gain.gain.linearRampToValueAtTime(MUSIC_VOL, this.ctx.currentTime + 1.2)
    } else a.volume = MUSIC_VOL
    this.o.musicState(this.musicOn, this.musicOk)
    if (this.musicOk) void a.play().catch(() => undefined)
  }

  private fadeMusic(to: number, dur: number): void {
    if (!this.audio) return
    if (this.gain && this.ctx) {
      const g = this.gain.gain
      const now = this.ctx.currentTime
      g.cancelScheduledValues(now)
      g.setValueAtTime(g.value, now)
      g.linearRampToValueAtTime(to, now + dur)
    } else if (to === 0) this.audio.volume = 0.3
  }

  private stopMusic(): void {
    if (!this.audio) return
    this.audio.pause()
    try {
      this.audio.currentTime = 0
    } catch {
      /* 忽略 */
    }
  }

  /** 設定面板的配樂開關：導覽中立即生效，未播放時記住給下次導覽 */
  setMusicEnabled(on: boolean): void {
    this.musicOn = on
    if (this.source === 'video' && this.video) {
      this.video.muted = !on
      this.o.musicState(this.musicOn, true)
      return
    }
    if (this.audio) {
      this.audio.muted = !this.musicOn
      if (this.musicOn && this.phase === 'play' && this.audio.paused) {
        void this.ctx?.resume().catch(() => undefined)
        this.audio.currentTime = Math.min(this.t, (this.audio.duration || CINE_TOTAL) - 0.05)
        void this.audio.play().catch(() => undefined)
      }
    }
    this.o.musicState(this.musicOn, this.musicOk)
  }

  /**
   * 配樂與畫面對時：配樂正常播放時以它為時鐘，畫面時間每幀小幅追上（差距 < 1 秒，肉眼看不出）；
   * 配樂卡住（緩衝）或差太多時，改把配樂拉回畫面時間。
   */
  private syncMusic(dt: number): void {
    const a = this.audio
    if (!a || this.hold || a.paused || a.seeking || a.readyState < 3) return
    if (this.t >= (a.duration || CINE_TOTAL) - 0.3) return
    const diff = a.currentTime - this.t
    this.syncT += dt
    if (Math.abs(diff) < 1) this.t += diff * Math.min(1, dt * 1.5)
    else if (this.syncT > 1) {
      this.syncT = 0
      a.currentTime = this.t
    }
  }

  /** 測試用狀態 */
  debug() {
    const p = cinePose(this.t)
    const v = this.video
    return {
      phase: this.phase,
      t: this.t,
      shot: p.shot?.id ?? '',
      source: this.source,
      music: this.musicOn,
      audioPaused: this.audio ? this.audio.paused : null,
      audioTime: this.audio ? this.audio.currentTime : null,
      grade: !!this.grade,
      liveFrames: this.liveFrames,
      fellBack: this.fellBack,
      video: v
        ? { on: this.videoOn, src: v.currentSrc || v.src, time: v.currentTime, paused: v.paused, muted: v.muted, ready: v.readyState, w: v.videoWidth, h: v.videoHeight, fit: v.classList.contains('is-fit') }
        : null,
      loading: this.waitT > LOADING_AFTER,
      local: this.videoLocal,
      preload: this.preload.info(),
    }
  }
}
