import { FPS_CAPS, QUALITIES, TOUR_PLAYS, type FpsCap, type QualityId, type RenderSettings, type TourPlay } from '../campus/renderSettings'
import { LANGS, lang, t, type Lang } from '../i18n'

export interface SettingsPanelActions {
  /** 畫質或幀率改變（已寫回 settings 物件） */
  change: (s: RenderSettings) => void
  /** 浮動地標名稱開關 */
  landmarkNames: (on: boolean) => void
  /** 配樂開關 */
  music: (on: boolean) => void
  /** NPC 語音開關 */
  voice: (on: boolean) => void
  /** 自動導覽播放方式（影片／即時 3D） */
  tour: (t: TourPlay) => void
  /** 介面語言（會保留目前位置並重新整理頁面） */
  lang: (l: Lang) => void
}

/** 齒輪圖示（currentColor，供導覽右上角與模式列共用） */
export const GEAR_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" d="M10.3 2.8h3.4l.5 2.6c.6.2 1.2.5 1.7.9l2.5-.9 1.7 2.9-2 1.8c.1.6.1 1.3 0 1.9l2 1.8-1.7 2.9-2.5-.9c-.5.4-1.1.7-1.7.9l-.5 2.6h-3.4l-.5-2.6c-.6-.2-1.2-.5-1.7-.9l-2.5.9-1.7-2.9 2-1.8c-.1-.6-.1-1.3 0-1.9l-2-1.8 1.7-2.9 2.5.9c.5-.4 1.1-.7 1.7-.9z"/><circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>'

/**
 * 設定面板（掛在 body，導覽中與一般介面共用）：介面語言、地標文字、NPC 語音、配樂開關、導覽播放方式、幀率上限、畫質。
 * 從哪個齒輪打開就貼在那個按鈕旁邊；點面板外、Esc 或 × 關閉。
 */
export class SettingsPanel {
  readonly root: HTMLElement
  private anchor: HTMLElement | null = null
  private readonly musicBtn: HTMLButtonElement
  private readonly namesBtn: HTMLButtonElement
  private readonly voiceBtn: HTMLButtonElement
  private readonly stat: HTMLElement
  private readonly note: HTMLElement
  private noteText = ''
  /** 面板上顯示的導覽播放方式（網址 ?tour= 暫時覆寫時與存檔值不同） */
  private tourShown: TourPlay

  constructor(
    host: HTMLElement,
    private readonly s: RenderSettings,
    private readonly actions: SettingsPanelActions,
  ) {
    const el = document.createElement('div')
    el.className = 'setp'
    el.hidden = true
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-label', t('設定'))
    el.innerHTML = `
      <div class="setp-head"><strong>${t('設定')}</strong><button type="button" class="setp-x" data-setp-close aria-label="${t('關閉設定')}">×</button></div>
      <div class="setp-row setp-row-lang">
        <span class="setp-lab" id="setp-lang">${t('語言')}${lang === 'en' ? '' : '<small lang="en">Language</small>'}</span>
        <div class="setp-seg setp-langs" role="group" aria-labelledby="setp-lang">
          ${LANGS.map(l => `<button type="button" data-set-lang="${l.id}" lang="${l.html}">${l.label}</button>`).join('')}
        </div>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-names">${t('顯示地標文字')}</span>
        <button type="button" class="setp-switch" data-set-names role="switch" aria-labelledby="setp-names"><i aria-hidden="true"></i><span></span></button>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-voice">${t('NPC 語音')}</span>
        <button type="button" class="setp-switch" data-set-voice role="switch" aria-checked="true" aria-labelledby="setp-voice"><i aria-hidden="true"></i><span></span></button>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-music">${t('導覽配樂')}</span>
        <button type="button" class="setp-switch" data-set-music role="switch" aria-checked="true" aria-labelledby="setp-music"><i aria-hidden="true"></i><span>${t('開')}</span></button>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-tour">${t('導覽播放')}</span>
        <div class="setp-seg" role="group" aria-labelledby="setp-tour">
          ${TOUR_PLAYS.map(t => `<button type="button" data-set-tour="${t.id}">${t.label}</button>`).join('')}
        </div>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-fps">${t('幀率')}</span>
        <div class="setp-seg" role="group" aria-labelledby="setp-fps">
          ${FPS_CAPS.map(f => `<button type="button" data-set-fps="${f}" aria-label="${f} FPS">${f}</button>`).join('')}
        </div>
      </div>
      <div class="setp-row">
        <span class="setp-lab" id="setp-q">${t('畫質')}</span>
        <div class="setp-seg" role="group" aria-labelledby="setp-q">
          ${QUALITIES.map(q => `<button type="button" data-set-quality="${q.id}">${q.label}</button>`).join('')}
        </div>
      </div>
      <p class="setp-stat" data-setp-stat aria-live="off">　</p>
      <p class="setp-note" data-setp-note hidden></p>`
    host.appendChild(el)
    this.root = el
    this.musicBtn = el.querySelector('[data-set-music]')!
    this.namesBtn = el.querySelector('[data-set-names]')!
    this.voiceBtn = el.querySelector('[data-set-voice]')!
    this.stat = el.querySelector('[data-setp-stat]')!
    this.note = el.querySelector('[data-setp-note]')!
    this.tourShown = s.tour

    this.namesBtn.addEventListener('click', () => {
      this.actions.landmarkNames(!this.s.landmarkNames)
      this.sync()
    })
    this.voiceBtn.addEventListener('click', () => {
      this.actions.voice(!this.s.voice)
      this.sync()
    })
    this.musicBtn.addEventListener('click', () => {
      const on = this.musicBtn.getAttribute('aria-checked') !== 'true'
      this.actions.music(on)
    })
    el.querySelectorAll<HTMLButtonElement>('[data-set-lang]').forEach(b =>
      b.addEventListener('click', () => {
        const l = b.dataset.setLang as Lang
        if (l === lang) return
        el.querySelectorAll<HTMLButtonElement>('[data-set-lang]').forEach(x => {
          x.setAttribute('aria-pressed', String(x === b))
          x.disabled = true
        })
        this.actions.lang(l)
      }),
    )
    el.querySelectorAll<HTMLButtonElement>('[data-set-tour]').forEach(b =>
      b.addEventListener('click', () => {
        const t = b.dataset.setTour as TourPlay
        this.s.tour = t
        this.tourShown = t
        this.sync()
        this.actions.tour(t)
      }),
    )
    el.querySelectorAll<HTMLButtonElement>('[data-set-fps]').forEach(b =>
      b.addEventListener('click', () => {
        this.s.fps = Number(b.dataset.setFps) as FpsCap
        this.sync()
        this.actions.change(this.s)
      }),
    )
    el.querySelectorAll<HTMLButtonElement>('[data-set-quality]').forEach(b =>
      b.addEventListener('click', () => {
        this.s.quality = b.dataset.setQuality as QualityId
        this.sync()
        this.actions.change(this.s)
      }),
    )
    el.querySelector('[data-setp-close]')!.addEventListener('click', () => this.close())
    el.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        this.close()
      }
    })
    // 點面板外（不含打開它的齒輪）就關閉
    document.addEventListener(
      'pointerdown',
      e => {
        if (el.hidden) return
        const t = e.target as Node
        if (el.contains(t) || this.anchor?.contains(t)) return
        this.close(false)
        // 點場景收起面板時，不要同時鎖定游標、出拳或敲車。
        if (e.pointerType === 'mouse' && t instanceof HTMLCanvasElement && t.id === 'game') e.stopPropagation()
      },
      true,
    )
    window.addEventListener('resize', () => this.place())
    this.sync()
    this.setMusic(s.music, true)
  }

  get open(): boolean {
    return !this.root.hidden
  }

  toggle(anchor: HTMLElement): void {
    if (this.open && this.anchor === anchor) this.close()
    else this.show(anchor)
  }

  show(anchor: HTMLElement): void {
    if (this.anchor && this.anchor !== anchor) this.anchor.setAttribute('aria-expanded', 'false')
    this.anchor = anchor
    anchor.setAttribute('aria-expanded', 'true')
    this.sync()
    this.root.hidden = false
    this.place()
    ;(this.root.querySelector<HTMLElement>('[aria-pressed="true"], [data-set-music]') ?? this.root).focus({ preventScroll: true })
  }

  /** 關閉；returnFocus 時把焦點還給齒輪 */
  close(returnFocus = true): void {
    if (this.root.hidden) return
    this.root.hidden = true
    const a = this.anchor
    a?.setAttribute('aria-expanded', 'false')
    if (returnFocus && a && a.isConnected && a.offsetParent !== null) a.focus({ preventScroll: true })
  }

  /** 顯示目前生效的導覽播放方式 */
  showTour(t: TourPlay): void {
    this.tourShown = t
    this.sync()
  }

  setMusic(on: boolean, available: boolean): void {
    this.musicBtn.setAttribute('aria-checked', String(on && available))
    this.musicBtn.disabled = !available
    this.musicBtn.querySelector('span')!.textContent = available ? (on ? t('開') : t('關')) : t('無法播放')
  }

  /** 狀態列（實際解析度、FPS）與提醒文字 */
  setStatus(text: string, note = ''): void {
    if (this.stat.textContent !== text) this.stat.textContent = text
    if (note !== this.noteText) {
      this.noteText = note
      this.note.textContent = note
      this.note.hidden = !note
      this.place()
    }
  }

  private sync(): void {
    this.namesBtn.setAttribute('aria-checked', String(this.s.landmarkNames))
    this.namesBtn.querySelector('span')!.textContent = this.s.landmarkNames ? t('開') : t('關')
    this.voiceBtn.setAttribute('aria-checked', String(this.s.voice))
    this.voiceBtn.querySelector('span')!.textContent = this.s.voice ? t('開') : t('關')
    this.root.querySelectorAll<HTMLButtonElement>('[data-set-fps]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.setFps) === this.s.fps)))
    this.root.querySelectorAll<HTMLButtonElement>('[data-set-quality]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setQuality === this.s.quality)))
    this.root.querySelectorAll<HTMLButtonElement>('[data-set-tour]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.setTour === this.tourShown)))
    this.root.querySelectorAll<HTMLButtonElement>('[data-set-lang]').forEach(b => {
      if (!b.disabled) b.setAttribute('aria-pressed', String(b.dataset.setLang === lang))
    })
  }

  /** 貼在齒輪下方、右緣對齊；下方放不下就往上移，矮螢幕可捲動 */
  private place(): void {
    if (this.root.hidden || !this.anchor) return
    const a = this.anchor.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const st = this.root.style
    st.maxHeight = `${vh - 16}px`
    const w = this.root.offsetWidth
    const h = this.root.offsetHeight
    const right = Math.max(8, Math.min(vw - a.right, vw - w - 8))
    // 模式列在畫面下方（手機直向）時改往上開
    const below = a.bottom + 8
    let top = a.top > vh / 2 ? a.top - 8 - h : below
    top = Math.max(8, Math.min(top, vh - h - 8))
    st.right = `${right}px`
    st.top = `${top}px`
  }
}
