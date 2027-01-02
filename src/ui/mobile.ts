import { t } from '../i18n'
/**
 * 手機兼容外殼：
 * - 手機直向時建議改橫向遊玩（可選擇仍用直向）
 * - 轉成橫向後提供「進入全螢幕」（全螢幕後順便鎖定橫向）
 * - iPhone Safari 沒有網頁全螢幕 API：改說明「分享 → 加入主畫面」
 * - 右上模式列的「全螢幕」按鈕（桌機簡報也可用）
 * - 切到其他 App（或回主畫面、鎖螢幕）時瀏覽器會強制離開全螢幕；回來後跳出「回到全螢幕？」，點一下就恢復
 *   （網頁不能自己進入全螢幕，一定要使用者點一下）。自己按「離開全螢幕」或系統返回鍵退出則不會再問。
 */

type FsDocument = Document & {
  webkitFullscreenElement?: Element | null
  webkitFullscreenEnabled?: boolean
  webkitExitFullscreen?: () => Promise<void> | void
}
type FsElement = HTMLElement & {
  webkitRequestFullscreen?: (options?: FullscreenOptions) => Promise<void> | void
}
type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape') => Promise<void>
  unlock?: () => void
}

const PORTRAIT_OK = 'shucampus.portraitOk'
const FS_ASKED = 'shucampus.fsAsked'
/** 使用者想維持全螢幕（重新整理或分頁被系統回收後重開也記得） */
const FS_WANTED = 'shucampus.fsWanted'
/** 離開全螢幕前後這段時間內有切出頁面，就當作是被系統強制退出 */
const AWAY_WINDOW = 4000

const PHONE_SVG = `<svg viewBox="0 0 96 96" aria-hidden="true"><rect x="30" y="10" width="36" height="76" rx="8" fill="none" stroke="currentColor" stroke-width="5"/><rect x="42" y="16" width="12" height="3" rx="1.5" fill="currentColor"/><circle cx="48" cy="77" r="3.5" fill="currentColor"/></svg>`
const FS_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M8 18V8h10M30 8h10v10M40 30v10H30M18 40H8V30" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`
const SHARE_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" class="share-ico"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`

const store = {
  get(key: string): boolean {
    try {
      return sessionStorage.getItem(key) === '1'
    } catch {
      return false
    }
  },
  set(key: string): void {
    try {
      sessionStorage.setItem(key, '1')
    } catch {
      /* 無痕模式等情況：只在本次頁面有效 */
    }
  },
  remove(key: string): void {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* ignore */
    }
  },
}

export function fullscreenSupported(): boolean {
  const d = document as FsDocument
  const el = document.documentElement as FsElement
  return !!(d.fullscreenEnabled && el.requestFullscreen) || !!(d.webkitFullscreenEnabled && el.webkitRequestFullscreen)
}

export function isFullscreen(): boolean {
  const d = document as FsDocument
  return !!(d.fullscreenElement || d.webkitFullscreenElement)
}

/** 從主畫面圖示開啟（已經沒有網址列） */
export function isStandalone(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean }
  return !!nav.standalone || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches
}

export async function enterFullscreen(lockLandscape: boolean): Promise<boolean> {
  const el = document.documentElement as FsElement
  try {
    if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' })
    else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen()
    else return false
  } catch {
    return false
  }
  if (lockLandscape) {
    // Android Chrome 在全螢幕時可鎖定橫向；其他瀏覽器不支援就略過
    const o = screen.orientation as LockableOrientation | undefined
    try {
      await o?.lock?.('landscape')
    } catch {
      /* 不支援鎖定方向 */
    }
  }
  return true
}

export async function exitFullscreen(): Promise<void> {
  const d = document as FsDocument
  try {
    ;(screen.orientation as LockableOrientation | undefined)?.unlock?.()
  } catch {
    /* ignore */
  }
  try {
    if (d.exitFullscreen && d.fullscreenElement) await d.exitFullscreen()
    else if (d.webkitExitFullscreen && d.webkitFullscreenElement) await d.webkitExitFullscreen()
  } catch {
    /* ignore */
  }
}

export class MobileShell {
  private readonly touch = matchMedia('(pointer: coarse)').matches
  /** 手機（短邊 ≤ 600 px）才建議轉橫向；平板直向也很好操作 */
  private readonly phone = this.touch && Math.min(screen.width, screen.height) <= 600
  private readonly portraitMq = matchMedia('(orientation: portrait)')
  private readonly rotateEl: HTMLElement
  private readonly fsEl: HTMLElement
  private readonly fsBtn: HTMLButtonElement | null
  private resizeTimer = 0
  /** 使用者想維持全螢幕：進入全螢幕時記下；自己按「離開全螢幕」、系統返回鍵退出或回答「先不要」才清除 */
  private wantFs = store.get(FS_WANTED)
  /** 最近一次切出／切回頁面的時間（blur、visibilitychange、pagehide、pageshow） */
  private awayAt = -Infinity
  /** 剛按了「離開全螢幕」：這次退出是使用者自己要的 */
  private userExit = false
  /** 剛離開全螢幕、還在判斷是不是被系統強制退出（判斷完才決定要不要問） */
  private exitPending = false
  private exitTimer = 0

  constructor(
    root: HTMLElement,
    private readonly onResize: () => void,
  ) {
    this.rotateEl = document.createElement('section')
    this.rotateEl.className = 'rotate'
    this.rotateEl.setAttribute('role', 'dialog')
    this.rotateEl.setAttribute('aria-label', t('建議橫向遊玩'))
    this.rotateEl.innerHTML = `
      <div class="rotate-card">
        <div class="rotate-phone">${PHONE_SVG}</div>
        <h2>${t('建議橫向遊玩')}</h2>
        <p>${t('把手機轉成橫向，畫面更寬，左手搖桿、右手環顧也比較好操作。轉過來之後可以一鍵全螢幕。')}</p>
        <button type="button" class="btn" data-portrait-ok>${t('仍要直向遊玩')}</button>
      </div>`
    this.fsEl = document.createElement('section')
    this.fsEl.className = 'fsprompt'
    this.fsEl.setAttribute('role', 'dialog')
    this.fsEl.setAttribute('aria-label', t('全螢幕'))
    // 全螢幕詢問卡放在最上層（不放進 #ui）：電影導覽時 #ui 會隱藏，卡片仍要看得到
    root.append(this.rotateEl)
    document.body.append(this.fsEl)

    this.rotateEl.querySelector('[data-portrait-ok]')!.addEventListener('click', () => {
      store.set(PORTRAIT_OK)
      this.refresh()
    })
    this.fsEl.addEventListener('click', e => {
      const t = (e.target as HTMLElement).closest<HTMLElement>('[data-fs]')
      if (!t && e.target !== this.fsEl) return
      store.set(FS_ASKED)
      this.fsEl.classList.remove('is-open')
      if (t?.dataset.fs === 'go') void enterFullscreen(this.touch)
      else this.setWant(false) // 「先不要」或點背景：之後不再追著問
    })

    // 模式列的全螢幕按鈕：支援 API 的裝置都顯示；iPhone 觸控也顯示，按下改看「加入主畫面」說明
    this.fsBtn = root.querySelector<HTMLButtonElement>('[data-fullscreen]')
    if (this.fsBtn) {
      this.fsBtn.hidden = !(fullscreenSupported() || (this.touch && !isStandalone()))
      this.fsBtn.addEventListener('click', () => {
        if (isFullscreen()) {
          this.userExit = true
          this.setWant(false)
          void exitFullscreen()
        } else if (fullscreenSupported()) void enterFullscreen(this.touch)
        else this.showFsPrompt('button')
      })
    }

    const onChange = () => {
      if (isFullscreen()) {
        store.set(FS_ASKED)
        this.setWant(true)
        // 已經回到全螢幕：之前的切出紀錄作廢，之後沒有再切出就離開，一律當作使用者自己要離開
        this.awayAt = -Infinity
      } else if (this.userExit || !this.wantFs) this.setWant(false)
      else this.judgeExit()
      this.userExit = false
      document.body.classList.toggle('is-fullscreen', isFullscreen())
      if (this.fsBtn) this.fsBtn.textContent = isFullscreen() ? t('離開全螢幕') : t('全螢幕')
      this.refresh()
      this.kickResize()
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('webkitfullscreenchange', onChange)
    this.portraitMq.addEventListener?.('change', () => {
      this.refresh()
      this.kickResize()
    })
    window.addEventListener('orientationchange', () => this.kickResize())
    window.visualViewport?.addEventListener('resize', () => this.kickResize())
    window.addEventListener('resize', () => this.refresh())

    // 切出／切回頁面：記下時間，用來判斷全螢幕是不是被系統強制退出；切回來時看要不要問「回到全螢幕？」
    const away = () => {
      this.awayAt = performance.now()
    }
    const back = () => {
      away()
      this.refresh()
    }
    window.addEventListener('blur', away)
    window.addEventListener('pagehide', away)
    window.addEventListener('focus', back)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()))
    this.refresh()
  }

  private setWant(on: boolean): void {
    this.wantFs = on
    if (on) store.set(FS_WANTED)
    else store.remove(FS_WANTED)
  }

  /**
   * 離開了全螢幕，但不是按「離開全螢幕」：判斷是系統返回鍵（使用者自己要的），還是切到其他 App 被強制退出。
   * 切 App 時瀏覽器可能先退出全螢幕、稍後才觸發 blur／隱藏，也可能等切回來才回報，所以稍等一下再判斷。
   */
  private judgeExit(): void {
    const at = performance.now()
    this.exitPending = true
    window.clearTimeout(this.exitTimer)
    this.exitTimer = window.setTimeout(() => {
      this.exitPending = false
      if (isFullscreen()) return
      const forced = document.hidden || this.awayAt >= at - AWAY_WINDOW
      if (!forced) this.setWant(false)
      this.refresh()
    }, 1200)
  }

  get rotateOpen(): boolean {
    return this.rotateEl.classList.contains('is-open')
  }

  get fsPromptOpen(): boolean {
    return this.fsEl.classList.contains('is-open')
  }

  /** 依目前方向決定要顯示哪個提示 */
  private refresh(): void {
    const portrait = this.portraitMq.matches
    const rotate = this.phone && portrait && !store.get(PORTRAIT_OK)
    this.rotateEl.classList.toggle('is-open', rotate)
    document.body.classList.toggle('is-portrait-blocked', rotate)
    if (rotate) {
      this.fsEl.classList.remove('is-open')
      return
    }
    if (this.touch && !isFullscreen() && !isStandalone() && !document.hidden) {
      // 被系統強制離開全螢幕後切回來：問要不要回到全螢幕
      if (this.wantFs && !this.exitPending && fullscreenSupported()) this.showFsPrompt('resume')
      else if (!portrait && !this.wantFs && !store.get(FS_ASKED)) this.showFsPrompt('first')
    }
    if (isFullscreen()) this.fsEl.classList.remove('is-open')
  }

  private showFsPrompt(kind: 'first' | 'button' | 'resume'): void {
    if (this.fsPromptOpen) {
      // 已開著第一次的詢問卡時改成「回到全螢幕？」的文字
      if (kind !== 'resume' || this.fsEl.dataset.kind === 'resume') return
    }
    this.fsEl.dataset.kind = kind
    if (kind === 'resume') {
      this.fsEl.innerHTML = `
        <div class="fs-card">
          <span class="fs-icon">${FS_SVG}</span>
          <h2>${t('回到全螢幕？')}</h2>
          <p>${t('剛才切換到其他 App，瀏覽器自動離開了全螢幕。點一下就能回到全螢幕，繼續遊玩。')}</p>
          <div class="fs-actions">
            <button type="button" class="btn primary" data-fs="go">${t('回到全螢幕')}</button>
            <button type="button" class="btn" data-fs="later">${t('先不要')}</button>
          </div>
        </div>`
    } else if (fullscreenSupported()) {
      this.fsEl.innerHTML = `
        <div class="fs-card">
          <span class="fs-icon">${FS_SVG}</span>
          <h2>${kind === 'button' ? t('進入全螢幕') : t('已切換為橫向')}</h2>
          <p>${t('進入全螢幕可隱藏網址列與工具列，整個螢幕都是校園。隨時可按右上「離開全螢幕」或系統返回鍵退出；切到其他 App 再回來時，點一下就能回到全螢幕。')}</p>
          <div class="fs-actions">
            <button type="button" class="btn primary" data-fs="go">${t('進入全螢幕')}</button>
            <button type="button" class="btn" data-fs="later">${t('先不要')}</button>
          </div>
        </div>`
    } else {
      this.fsEl.innerHTML = `
        <div class="fs-card">
          <span class="fs-icon">${FS_SVG}</span>
          <h2>${t('想要全螢幕？')}</h2>
          <p>${t('iPhone 的 Safari 不支援網頁全螢幕。點 Safari 的分享鈕 {icon} →「加入主畫面」，之後從主畫面的「世新GTA1」圖示開啟，就會隱藏網址列、以整個螢幕橫向遊玩。', { icon: SHARE_SVG })}</p>
          <div class="fs-actions">
            <button type="button" class="btn primary" data-fs="ok">${t('知道了')}</button>
          </div>
        </div>`
    }
    this.fsEl.classList.add('is-open')
  }

  /** 轉向後部分瀏覽器（尤其 iOS）的視窗尺寸晚一點才更新：分次重算 */
  private kickResize(): void {
    this.onResize()
    window.clearTimeout(this.resizeTimer)
    this.resizeTimer = window.setTimeout(() => {
      this.onResize()
      this.resizeTimer = window.setTimeout(() => this.onResize(), 400)
    }, 180)
  }
}
