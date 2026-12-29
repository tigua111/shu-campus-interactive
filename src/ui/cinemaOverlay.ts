import type { CineCaption } from '../campus/cinema'
import { GEAR_SVG } from './settingsPanel'
import { t } from '../i18n'

export interface CinemaOverlayActions {
  exit: () => void
  /** 右上齒輪：打開設定面板（配樂、幀率、畫質） */
  settings: (anchor: HTMLElement) => void
}

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * 電影導覽的畫面層（與一般介面 #ui 分開，導覽時 #ui 整個隱藏）：
 * 上下電影黑邊、全畫面黑幕、片頭／片尾字卡、地點字幕、左上「退出導覽」、右上齒輪設定鈕與細進度線。
 * 以影片播放時，影片元素放在最底層（黑幕之下），其餘文字與按鈕照常疊在影片上。
 */
export class CinemaOverlay {
  readonly root: HTMLElement
  private readonly veil: HTMLElement
  private readonly cap: HTMLElement
  private readonly prog: HTMLElement
  private readonly gearBtn: HTMLButtonElement
  private readonly exitBtn: HTMLButtonElement
  private readonly live: HTMLElement
  private readonly loading: HTMLElement
  private loadingOn = false
  private capKey = ''
  private capOn = false
  private titleOn = false
  private endOn = false
  private veilVal = -1

  constructor(
    host: HTMLElement,
    title: { kicker: string; title: string; sub: string },
    end: { title: string; sub: string },
    actions: CinemaOverlayActions,
  ) {
    const el = document.createElement('div')
    el.className = 'cine'
    el.hidden = true
    // 導覽開始時焦點放在覆蓋層本身：空白鍵不會誤按到「退出導覽」，Tab 仍可移到按鈕
    el.tabIndex = -1
    el.setAttribute('role', 'region')
    el.setAttribute('aria-label', t('電影式自動導覽'))
    el.innerHTML = `
      <div class="cine-veil"></div>
      <p class="cine-loading" aria-hidden="true"><i></i>${t('影片載入中…')}</p>
      <section class="cine-title" aria-hidden="true">
        <p class="cine-kicker">${esc(title.kicker)}</p>
        <h2 class="cine-h">${esc(t(title.title))}</h2>
        <p class="cine-sub">${esc(t(title.sub))}</p>
      </section>
      <section class="cine-end" aria-hidden="true">
        <h2 class="cine-h">${esc(t(end.title))}</h2>
        <p class="cine-sub">${esc(t(end.sub))}</p>
        <p class="cine-fine">${t('概念模型｜非精密測繪或正式路線指引')}</p>
      </section>
      <div class="cine-cap" aria-hidden="true"><p class="cine-num"></p><h3 class="cine-cap-title"></h3><p class="cine-cap-text"></p></div>
      <div class="cine-bar cine-top">
        <button type="button" class="cine-exit" data-cine-exit>${t('退出導覽')}</button>
        <button type="button" class="cine-gear" data-cine-settings aria-label="${t('設定（配樂、幀率、畫質、語言）')}" title="${t('設定')}" aria-haspopup="dialog" aria-expanded="false">${GEAR_SVG}</button>
      </div>
      <div class="cine-bar cine-bottom">
        <span class="cine-note">${t('概念模型｜非精密測繪或正式路線指引')}</span>
        <i class="cine-prog" aria-hidden="true"><b></b></i>
      </div>
      <p class="sr-only" aria-live="polite"></p>`
    host.appendChild(el)
    this.root = el
    this.veil = el.querySelector('.cine-veil')!
    this.cap = el.querySelector('.cine-cap')!
    this.prog = el.querySelector('.cine-prog b')!
    this.gearBtn = el.querySelector('[data-cine-settings]')!
    this.exitBtn = el.querySelector('[data-cine-exit]')!
    this.live = el.querySelector('[aria-live]')!
    this.loading = el.querySelector('.cine-loading')!
    this.exitBtn.addEventListener('click', () => actions.exit())
    this.gearBtn.addEventListener('click', () => actions.settings(this.gearBtn))
    // 導覽中滑鼠／觸控點在畫面上不做任何事（避免誤觸其他控制）
    el.addEventListener('pointerdown', e => {
      if (!(e.target as HTMLElement).closest('button')) e.preventDefault()
    })
    this.layout()
    window.addEventListener('resize', () => this.layout())
  }

  /** 依畫面比例算黑邊高度：寬螢幕裁成接近 2.35:1，直向手機保留較細的黑邊 */
  private layout(): void {
    const w = window.innerWidth
    const h = window.innerHeight
    // 至少 32 px，矮的橫向手機上「退出導覽」與齒輪鈕才放得下
    const bar = Math.min(h * 0.13, Math.max(h * 0.075, 32, (h - w / 2.35) / 2))
    this.root.style.setProperty('--cine-bar', `${Math.round(bar)}px`)
  }

  /** 顯示覆蓋層並拉入黑邊（open = true）；收起黑邊（open = false） */
  show(on: boolean): void {
    if (on) {
      this.root.hidden = false
      this.layout()
      // 下一幀才加 class，讓黑邊有滑入動畫
      requestAnimationFrame(() => this.root.classList.add('is-open'))
      this.root.focus({ preventScroll: true })
    } else this.root.classList.remove('is-open')
  }
  hide(): void {
    this.root.classList.remove('is-open', 'cap-on', 'title-on', 'end-on', 'loading-on')
    this.root.hidden = true
    this.loadingOn = false
    this.capKey = ''
    this.capOn = this.titleOn = this.endOn = false
    this.veilVal = -1
  }

  /** 放入導覽影片（最底層，在黑幕之下） */
  mountMedia(media: HTMLElement): void {
    this.root.insertBefore(media, this.root.firstChild)
  }
  /** 影片緩衝中提示 */
  setLoading(on: boolean): void {
    if (on === this.loadingOn) return
    this.loadingOn = on
    this.root.classList.toggle('loading-on', on)
    this.loading.setAttribute('aria-hidden', String(!on))
    if (on) this.live.textContent = t('影片載入中')
  }

  setVeil(v: number): void {
    if (Math.abs(v - this.veilVal) < 0.004) return
    this.veilVal = v
    this.veil.style.opacity = v.toFixed(3)
  }
  setProgress(f: number): void {
    this.prog.style.transform = `scaleX(${Math.max(0, Math.min(1, f)).toFixed(4)})`
  }
  /** 右上齒輪鈕（設定面板貼齊用） */
  get gear(): HTMLButtonElement {
    return this.gearBtn
  }

  setCaption(cap: CineCaption | null | undefined, on: boolean): void {
    const key = cap ? cap.title : ''
    if (key && key !== this.capKey) {
      this.capKey = key
      ;(this.cap.querySelector('.cine-num') as HTMLElement).textContent = cap!.num
      ;(this.cap.querySelector('.cine-cap-title') as HTMLElement).textContent = t(cap!.title)
      ;(this.cap.querySelector('.cine-cap-text') as HTMLElement).textContent = t(cap!.text)
    }
    const show = on && !!cap
    if (show !== this.capOn) {
      this.capOn = show
      this.root.classList.toggle('cap-on', show)
      if (show) this.live.textContent = t('{title}：{text}', { title: t(cap!.title), text: t(cap!.text) })
    }
  }
  setTitle(on: boolean): void {
    if (on === this.titleOn) return
    this.titleOn = on
    this.root.classList.toggle('title-on', on)
  }
  setEnd(on: boolean): void {
    if (on === this.endOn) return
    this.endOn = on
    this.root.classList.toggle('end-on', on)
  }
}
