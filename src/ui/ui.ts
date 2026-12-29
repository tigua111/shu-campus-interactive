import { LANDMARKS, type Landmark } from '../campus/landmarks'
import type { Mode } from '../campus/explorer'
import { campusText } from '../campus/crowdLines'
import { GEAR_SVG } from './settingsPanel'
import { LANGS, lang, t, tk, type Lang } from '../i18n'

export const LOGO_SVG = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" fill="#a3122b"/><path d="M8 40V16h32v24H30V27a6 6 0 0 0-12 0v13Z" fill="#e7b9a6"/><rect x="6" y="11" width="36" height="5" fill="#fbf6ee"/></svg>`

export interface UiActions {
  start: (mode: Mode) => void
  /** 切換介面語言（開始畫面的語言列） */
  lang: (l: Lang) => void
  mode: (mode: Mode) => void
  landmark: (l: Landmark) => void
  reset: () => void
  touchMove: (x: number, y: number) => void
  touchLook: (dx: number, dy: number) => void
  jump: () => void
}

const SOURCES = [
  { title: tk('世新大學官方「校園導覽地圖」（建築編號 01–21 與相對位置）'), url: 'https://www.shu.edu.tw/SHU-Location.aspx' },
  { title: tk('世新大學「傳播大廈（C）」樓層資訊（新聞傳播學院、各系辦）'), url: 'https://www.shu.edu.tw/SHU-Building-C.aspx' },
  { title: tk('世新大學新聞稿：校門與世界大廈外觀照片（粉色石造拱門）'), url: 'https://www.shu.edu.tw/' },
  { title: tk('新聞人電子報：操場跑道、大禮堂與步道照片'), url: 'https://www.newspeople.com.tw/' },
  { title: tk('中央社訊息平台：舍我樓、校園廣場與設施照片'), url: 'https://www.cna.com.tw/postwrite/chi/381537' },
]

export class Ui {
  readonly root: HTMLElement
  private readonly caption: HTMLElement
  private readonly where: HTMLElement
  private readonly toastEl: HTMLElement
  private readonly hint: HTMLElement
  private toastTimer = 0
  readonly minimapCanvas: HTMLCanvasElement

  constructor(root: HTMLElement, private readonly actions: UiActions) {
    this.root = root
    const route = LANDMARKS.filter(l => l.onRoute)
    const others = LANDMARKS.filter(l => !l.onRoute)
    const item = (l: Landmark) => `<li><button type="button" data-lm="${l.num}" class="${l.num === '19' ? 'is-goal' : ''}"><b>${l.num}</b><span>${l.name}</span></button></li>`
    root.innerHTML = `
      <section class="start is-open" data-screen="start">
        <div class="start-card">
          <div class="start-main">
          <div class="start-logo">${LOGO_SVG}</div>
          <p class="eyebrow">SHIH HSIN UNIVERSITY · INTERACTIVE EDITION</p>
          <h1>${t('世新大學・漫遊校園')}</h1>
          <p class="lede">${t('從木柵路上的粉色石造拱門出發，穿過山洞隧道、言論廣場與舍我樓，經過大禮堂與操場，一路走到新聞傳播學院所在的<strong>傳播大廈 C 棟</strong>。')}</p>
          </div>
          <div class="start-side">
          <p class="disclaimer">${t('概念模型｜非精密測繪或正式路線指引')}<br>${t('互動版｜遊戲人物與情節純屬虛構')}</p>
          <div class="start-actions">
            <button type="button" class="btn primary" data-start="walk">${t('從前校門開始步行')}</button>
            <button type="button" class="btn" data-start="tour">${t('自動導覽')}</button>
            <button type="button" class="btn" data-start="overview">${t('俯瞰全校')}</button>
          </div>
          <p class="keys-hint"><span class="keys-desk">${t('<kbd>W A S D</kbd> 或方向鍵移動・拖曳或點擊畫面後移動滑鼠環顧・<kbd>Shift</kbd> 快走・<kbd>空白鍵</kbd> 跳躍・手機用左下搖桿與右側拖曳')}</span><span class="keys-touch">${t('左半邊拖曳＝搖桿移動（推到底快走）・右半邊拖曳＝環顧・右側「跳」按鈕跳躍・建議橫向並開全螢幕')}</span></p>
          <div class="start-langs" role="group" aria-label="${t('語言')}${lang === 'en' ? '' : ' / Language'}">
            ${LANGS.map(l => `<button type="button" data-start-lang="${l.id}" lang="${l.html}" aria-pressed="${l.id === lang}">${l.label}</button>`).join('')}
          </div>
          </div>
        </div>
      </section>
      <header class="brand">
        <span class="brand-logo">${LOGO_SVG}</span>
        <div><strong>${t('世新大學・漫遊校園')}</strong><em>${t('概念模型｜非精密測繪或正式路線指引')}</em></div>
      </header>
      <nav class="modes" aria-label="${t('模式')}">
        <button type="button" data-mode="walk" class="is-active">${t('步行')}</button>
        <button type="button" data-mode="overview">${t('俯瞰')}</button>
        <button type="button" data-mode="tour">${t('自動導覽')}</button>
        <span class="sep"></span>
        <button type="button" data-fullscreen hidden>${t('全螢幕')}</button>
        <button type="button" data-open="help">${t('說明')}</button>
        <button type="button" data-open="sources">${t('來源')}</button>
        <button type="button" class="modes-gear" data-settings aria-label="${t('設定（畫質、幀率、導覽配樂、語言）')}" title="${t('設定')}" aria-haspopup="dialog" aria-expanded="false">${GEAR_SVG}</button>
      </nav>
      <button type="button" class="index-toggle" data-toggle-index>${t('地標')}</button>
      <aside class="index" aria-label="${t('地標索引')}">
        <h2>${t('主動線<small>前校門 → 傳播 C</small>')}</h2>
        <ol>${route.map(item).join('')}</ol>
        <h2>${t('其他建築')}</h2>
        <ol>${others.map(item).join('')}</ol>
        <button type="button" class="btn small" data-reset>${t('回到前校門')}</button>
      </aside>
      <div class="where" aria-live="polite"></div>
      <div class="caption" aria-live="polite"></div>
      <div class="minimap-wrap"><canvas class="minimap" aria-label="${t('小地圖，點擊可移動到該處')}"></canvas><span>${t('小地圖・點擊可移動')}</span></div>
      <div class="crosshair"></div>
      <div class="hint"></div>
      <div class="touch"><div class="touch-stick"><i></i></div><button type="button" class="touch-jump" aria-label="${t('跳躍')}">${t('跳')}</button></div>
      <div class="toast" role="status"></div>
      <section class="modal" data-modal="help" role="dialog" aria-label="${t('操作說明')}">
        <div class="modal-card">
          <h2>${t('操作說明')}</h2>
          <table>
            <tr><th>${campusText('greet')}</th><td>${campusText('hint')}</td></tr>
            <tr><th>${t('互動劇情')}</th><td>${t('警衛對話按 1、2、3 選擇，空白鍵繼續。靠近專車按左鍵，電梯前按 F；手機請點畫面上的動作鈕。')}</td></tr>
            <tr><th>${t('移動')}</th><td>${t('<kbd>W A S D</kbd> 或方向鍵；按住 <kbd>Shift</kbd> 快走')}</td></tr>
            <tr><th>${t('跳躍')}</th><td>${t('<kbd>空白鍵</kbd>（手機按畫面右側的「跳」）；可跳上長椅、花盒，越過紅龍柱；頭頂有雨棚或天花板時會撞到')}</td></tr>
            <tr><th>${t('環顧')}</th><td>${t('點擊畫面鎖定滑鼠後移動，或按住滑鼠拖曳；<kbd>Esc</kbd> 釋放滑鼠')}</td></tr>
            <tr><th>${t('手機')}</th><td>${t('建議橫向遊玩。左半邊拖曳＝搖桿移動（推到底快走），右半邊拖曳＝環顧，右側「跳」按鈕跳躍')}</td></tr>
            <tr><th>${t('全螢幕')}</th><td>${t('按右上「全螢幕」（手機會一併鎖定橫向）；iPhone Safari 不支援網頁全螢幕，請按分享 →「加入主畫面」，從主畫面圖示開啟即為全螢幕')}</td></tr>
            <tr><th>${t('模式')}</th><td>${t('<kbd>1</kbd> 步行・<kbd>2</kbd> 俯瞰・<kbd>3</kbd> 自動導覽・<kbd>R</kbd> 回到前校門')}</td></tr>
            <tr><th>${t('自動導覽')}</th><td>${t('跟著學生走過校門、隧道、商店街與圖書館，欣賞校園配樂導覽（約 2 分 50 秒，無語音）；按左上「退出導覽」或 <kbd>Esc</kbd> 隨時回到原本的步行或俯瞰模式，右上齒輪可開關配樂、調整幀率與畫質')}</td></tr>
            <tr><th>${t('畫面設定')}</th><td>${t('按右上齒輪：畫質（自動、720p、1080p、2K、4K）、幀率上限（30、60、120 FPS）、導覽配樂開關與介面語言（繁體中文、简体中文、English、日本語）；設定會記在這台裝置的瀏覽器。實際幀率受螢幕更新率限制，2K／4K 需要效能較好的顯示卡')}</td></tr>
            <tr><th>${t('俯瞰')}</th><td>${t('拖曳旋轉、右鍵或雙指平移、滾輪或雙指縮放')}</td></tr>
            <tr><th>${t('跳轉')}</th><td>${t('點選左側地標索引，或點擊右下小地圖上的位置')}</td></tr>
          </table>
          <p class="note">${t('地面上的<span class="swatch route"></span>紅磚色步道與白色箭頭是主動線，粉紅光柱是終點傳播大廈 C 棟入口。')}</p>
          <button type="button" class="btn primary" data-close>${t('知道了')}</button>
        </div>
      </section>
      <section class="modal" data-modal="sources" role="dialog" aria-label="${t('參考來源與範圍')}">
        <div class="modal-card">
          <h2>${t('參考來源與作品範圍')}</h2>
          <p>${t('本作是<strong>概念模型</strong>：建築輪廓與步道位置取自 OpenStreetMap 並以國土測繪中心正射影像核對，樓層數依世新官網；外牆顏色、屋頂（太陽能板、斜屋頂、玻璃天窗）、招牌與附屬構造依作者於 2025-12、2026-10 實地拍攝的校園空拍與地面影片判讀。樓高與坡度為近似值，<strong>非精密測繪，也不是正式路線指引</strong>。')}</p>
          <p>${t('範圍：前校門（01）經隧道、言論廣場（06）、舍我樓（12・13）、學校廣場（14）、大禮堂（17）與操場（18），到新聞傳播學院所在的傳播大廈 C 棟（19）；周邊建築以簡化量體呈現。')}</p>
          <ul>${SOURCES.map(s => `<li><a href="${s.url}" target="_blank" rel="noopener">${t(s.title)}</a></li>`).join('')}</ul>
          <p class="note">${t('言論廣場南側（原廣電大樓 B 位置）依 2026-10 空拍呈現為施工中鷹架。照片與影片僅作為造型與配色參考，場景中沒有使用任何照片貼圖；所有建築、材質與招牌皆以程式化幾何繪製。自動導覽的配樂是以 AI 音樂生成工具製作的原創器樂（無人聲），沒有使用他人的曲目。')}</p>
          <p class="note">${t('地圖資料：本作含有來自 <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap 貢獻者</a>的資料，依<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">開放資料庫授權條款（ODbL）</a>提供；鄰近建物位置參考內政部國土測繪中心臺灣通用電子地圖，並以其正射影像核對。程式元件：three.js（MIT License）、Sora 字型（SIL Open Font License 1.1）。')}</p>
          <button type="button" class="btn primary" data-close>${t('關閉')}</button>
        </div>
      </section>`
    this.caption = root.querySelector('.caption')!
    this.where = root.querySelector('.where')!
    this.toastEl = root.querySelector('.toast')!
    this.hint = root.querySelector('.hint')!
    this.minimapCanvas = root.querySelector('.minimap')!
    // 手機橫向時模式列要讓出左上品牌區與右上「地標」按鈕；各語言文字長度不同，依實際寬度預留（CSS 變數）
    const reserve = () => {
      const w = (sel: string) => `${root.querySelector<HTMLElement>(sel)?.offsetWidth ?? 0}px`
      document.documentElement.style.setProperty('--brand-w', w('.brand'))
      document.documentElement.style.setProperty('--brand-h', `${root.querySelector<HTMLElement>('.brand')?.offsetHeight ?? 0}px`)
      document.documentElement.style.setProperty('--index-toggle-w', w('.index-toggle'))
    }
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(reserve)
      root.querySelectorAll('.brand, .index-toggle').forEach(e => ro.observe(e))
    }
    reserve()

    root.querySelectorAll<HTMLButtonElement>('[data-start]').forEach(b =>
      b.addEventListener('click', () => {
        this.skipStart()
        actions.start(b.dataset.start as Mode)
      }),
    )
    root.querySelectorAll<HTMLButtonElement>('[data-start-lang]').forEach(b =>
      b.addEventListener('click', () => {
        const l = b.dataset.startLang as Lang
        if (l === lang) return
        root.querySelectorAll<HTMLButtonElement>('[data-start-lang]').forEach(x => {
          x.setAttribute('aria-pressed', String(x === b))
          x.disabled = true
        })
        actions.lang(l)
      }),
    )
    root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => b.addEventListener('click', () => actions.mode(b.dataset.mode as Mode)))
    root.querySelectorAll<HTMLButtonElement>('[data-lm]').forEach(b =>
      b.addEventListener('click', () => {
        const l = LANDMARKS.find(x => x.num === b.dataset.lm)!
        actions.landmark(l)
        if (window.innerWidth < 760) document.body.classList.remove('index-open')
      }),
    )
    root.querySelectorAll<HTMLButtonElement>('[data-open]').forEach(b => b.addEventListener('click', () => this.openModal(b.dataset.open!)))
    root.querySelectorAll<HTMLElement>('.modal').forEach(m => {
      m.addEventListener('click', e => {
        if (e.target === m || (e.target as HTMLElement).closest('[data-close]')) m.classList.remove('is-open')
      })
    })
    root.querySelector('[data-toggle-index]')!.addEventListener('click', () => document.body.classList.toggle('index-open'))
    root.querySelector('[data-reset]')!.addEventListener('click', () => actions.reset())
    window.addEventListener('keydown', e => {
      if (e.code === 'Escape') root.querySelectorAll('.modal.is-open').forEach(m => m.classList.remove('is-open'))
    })
    if (window.innerWidth >= 760) document.body.classList.add('index-open')
    this.setupTouch()
  }

  /** 關掉開始畫面、進入遊覽（點開始按鈕，或切換語言重新整理後直接回到原位） */
  skipStart(): void {
    this.root.querySelector('.start')?.classList.remove('is-open')
    document.body.classList.add('is-running')
  }

  get modalOpen(): boolean {
    return !!this.root.querySelector('.modal.is-open')
  }

  get started(): boolean {
    return document.body.classList.contains('is-running')
  }

  openModal(name: string): void {
    if (document.pointerLockElement) document.exitPointerLock()
    this.root.querySelector(`[data-modal="${name}"]`)?.classList.add('is-open')
  }


  setMode(mode: Mode): void {
    document.body.dataset.mode = mode
    this.root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(b => b.classList.toggle('is-active', b.dataset.mode === mode))
    if (mode === 'overview') {
      this.setHint(t('拖曳旋轉・滾輪縮放・點選地標可飛過去'))
      this.setCaption(null)
    } else this.setHint('')
  }

  setHint(text: string): void {
    this.hint.textContent = text
    this.hint.classList.toggle('is-open', !!text)
  }

  setWhere(text: string): void {
    if (this.where.textContent !== text) this.where.textContent = text
  }

  setCaption(l: Landmark | null): void {
    const key = l ? l.num : ''
    if (this.caption.dataset.key === key) return
    this.caption.dataset.key = key
    if (!l) {
      this.caption.classList.remove('is-open')
      return
    }
    this.caption.innerHTML = `<b>${l.num}</b><div><strong>${l.name}</strong><p>${l.desc}</p></div>`
    this.caption.classList.add('is-open')
  }

  setActiveLandmark(num: string | null): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-lm]').forEach(b => b.classList.toggle('is-here', b.dataset.lm === num))
  }

  toast(text: string, ms = 4200): void {
    this.toastEl.innerHTML = text
    this.toastEl.classList.add('is-open')
    window.clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('is-open'), ms)
  }

  private setupTouch(): void {
    const layer = this.root.querySelector<HTMLElement>('.touch')!
    const stick = layer.querySelector<HTMLElement>('.touch-stick')!
    const knob = stick.querySelector<HTMLElement>('i')!
    const radius = 54
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('has-touch')
    window.addEventListener('touchstart', () => document.body.classList.add('has-touch'), { once: true, passive: true })
    let stickId: number | null = null
    let lookId: number | null = null
    let origin = { x: 0, y: 0 }
    let last = { x: 0, y: 0 }
    const canvas = document.querySelector<HTMLCanvasElement>('#game')!
    const jumpBtn = layer.querySelector<HTMLButtonElement>('.touch-jump')!
    // 跳躍鈕：按下即跳（不等放開），並避免觸發點擊／縮放
    jumpBtn.addEventListener('pointerdown', e => {
      e.preventDefault()
      jumpBtn.classList.add('is-down')
      this.actions.jump()
    })
    const jumpUp = () => jumpBtn.classList.remove('is-down')
    jumpBtn.addEventListener('pointerup', jumpUp)
    jumpBtn.addEventListener('pointercancel', jumpUp)
    jumpBtn.addEventListener('pointerleave', jumpUp)
    jumpBtn.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'touch' || document.body.dataset.mode === 'overview') return
      if (e.clientX < window.innerWidth * 0.45 && stickId === null) {
        stickId = e.pointerId
        origin = { x: e.clientX, y: e.clientY }
        stick.style.left = `${e.clientX}px`
        stick.style.top = `${e.clientY}px`
        stick.classList.add('is-active')
      } else if (lookId === null) {
        lookId = e.pointerId
        last = { x: e.clientX, y: e.clientY }
      }
    })
    window.addEventListener('pointermove', e => {
      if (e.pointerId === stickId) {
        let dx = e.clientX - origin.x
        let dy = e.clientY - origin.y
        const len = Math.hypot(dx, dy)
        if (len > radius) {
          dx = (dx / len) * radius
          dy = (dy / len) * radius
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`
        this.actions.touchMove(dx / radius, -dy / radius)
      } else if (e.pointerId === lookId) {
        this.actions.touchLook((e.clientX - last.x) * 0.005, (e.clientY - last.y) * 0.005)
        last = { x: e.clientX, y: e.clientY }
      }
    })
    const end = (e: PointerEvent) => {
      if (e.pointerId === stickId) {
        stickId = null
        knob.style.transform = ''
        stick.classList.remove('is-active')
        this.actions.touchMove(0, 0)
      }
      if (e.pointerId === lookId) lookId = null
    }
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
}
