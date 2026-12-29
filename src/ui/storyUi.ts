import { t, tk } from '../i18n'

/**
 * 與 legacy 劇情控制端相容的 DOM 介面：底部對話框（打字效果、三選一）、
 * 死亡畫面（復活鈕）、字幕、敲車時的損壞程度與準星、手機動作鈕，
 * 以及 3D 場景中的提示標籤。
 *
 * 劇情常數仍由 legacy Story 端傳入；這裡只負責顯示與翻譯，不改變 onChoice、
 * onAdvance、onRevive、onAction 的呼叫契約。
 */

const STORY_I18N_KEYS = new Set([
  tk('點一下或按空白鍵繼續'),
  tk('復活'),
  tk('警衛'),
  tk('您好，世新大學為封閉校園，請出示學生證。'),
  tk('提供學生證'),
  tk('我沒有學生證'),
  tk('神麼破學校還要看學生證'),
  tk('好，你是世新的學生，進去吧。'),
  tk('抱歉，你可能是記者，我不能讓你進去拍。'),
  tk('趕快結束自己，這世界已無你存在的必要了。'),
  tk('世新大學解決了你。'),
  tk('董事會專車'),
  tk('按下左鍵砸車'),
  tk('有錢不買adobe買豪車。'),
  tk('按Ｆ前往各系系辦'),
  tk('噢抱歉，我忘記世新沒系辦'),
  tk('荒謬世新大學！'),
  tk('還我試拍檔期！'),
  tk('還我試拍檔期！！'),
  tk('荒謬世新大學！！'),
  tk('警衛不讓你進去。再走近校門可以重新對話。'),
  tk('你拿出了錘子。對準車子按左鍵敲下去。'),
  tk('<b>你：</b>有錢不買adobe買豪車。'),
  tk('你：'),
  tk('車頂'),
  tk('車柱'),
  tk('前保險桿'),
  tk('後保險桿'),
  tk('引擎蓋'),
  tk('後車廂'),
  tk('葉子板'),
  tk('車門'),
  tk('車牌'),
  tk('水箱護罩'),
  tk('輪胎'),
  tk('車身'),
  tk('保險桿'),
  tk('凹陷'),
  tk('玻璃龜裂'),
  tk('玻璃碎裂！'),
  tk('破裂'),
  tk('掉了！'),
  tk('鏗！'),
  tk('彈回來了'),
  tk('爆胎！'),
  tk('損壞程度'),
  tk('連擊'),
  tk('已報廢'),
  tk('警報大作！'),
  tk('開始冒煙了！'),
  tk('起火了！'),
  tk('董事會專車 全毀！'),
  tk('敲'),
  tk('砸車'),
  tk('Ｆ'),
])

const STORY_TOKEN_RE = /車頂|車柱|前保險桿|後保險桿|引擎蓋|後車廂|葉子板|車門|車牌|水箱護罩|輪胎|車身|保險桿|玻璃碎裂！|玻璃龜裂|警報大作！|開始冒煙了！|董事會專車 全毀！|損壞程度|已報廢|連擊|凹陷|破裂|掉了！|鏗！|彈回來了|爆胎！|董事會專車|有錢不買adobe買豪車。|神麼破學校還要看學生證|你：/g

function storyText(src: string): string {
  const direct = t(src)
  if (direct !== src || STORY_I18N_KEYS.has(src)) return direct
  return src.replace(STORY_TOKEN_RE, token => t(token))
}

/** 打字音效屬於 StoryUI 的呈現層；沒有音訊權限或 API 時安靜略過。 */
type AudioContextConstructor = new () => AudioContext
let blipAudio: AudioContext | null = null
function blip(): void {
  try {
    const globals = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextConstructor }
    const Ctor = (globals.AudioContext as unknown as AudioContextConstructor | undefined) ?? globals.webkitAudioContext
    if (!Ctor) return
    const ctx = blipAudio ?? (blipAudio = new Ctor())
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined)
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(620, now)
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.045)
    gain.gain.setValueAtTime(0.035, now)
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05)
    osc.connect(gain).connect(ctx.destination)
    osc.start(now)
    osc.stop(now + 0.055)
  } catch {
    // 瀏覽器封鎖自動播放時不影響對話功能。
  }
}

export class StoryUI {
  onChoice: (i: number) => void = () => undefined
  onAdvance: () => void = () => undefined
  onRevive: () => void = () => undefined
  onAction: () => void = () => undefined
  private readonly dlg: HTMLElement
  private readonly nameEl: HTMLElement
  private readonly textEl: HTMLElement
  private readonly choicesEl: HTMLElement
  private readonly nextEl: HTMLElement
  private readonly death: HTMLElement
  private readonly flash: HTMLElement
  private readonly sub: HTMLElement
  private readonly hud: HTMLElement
  private readonly cross: HTMLElement
  private readonly act: HTMLButtonElement
  private readonly impactEl: HTMLElement
  private readonly marker: HTMLElement
  private readonly bannerEl: HTMLElement
  private readonly hudText: HTMLElement
  private readonly hudBar: HTMLElement
  private readonly host: HTMLElement
  private bannerTimer = 0
  private typing: { text: string; i: number; timer: number; done: () => void } | null = null
  private subTimer = 0
  choicesOpen = false

  constructor(host: HTMLElement) {
    const el = (cls: string, tag = 'div') => {
      const e = document.createElement(tag)
      e.className = cls
      return e
    }
    this.dlg = el('sd')
    this.dlg.setAttribute('role', 'dialog')
    this.dlg.setAttribute('aria-live', 'polite')
    this.nameEl = el('sd-name')
    this.textEl = el('sd-text')
    this.choicesEl = el('sd-choices')
    this.nextEl = el('sd-next')
    this.nextEl.textContent = storyText('點一下或按空白鍵繼續')
    this.dlg.append(this.nameEl, this.textEl, this.choicesEl, this.nextEl)
    this.dlg.addEventListener('click', e => {
      if ((e.target as HTMLElement).closest('button')) return
      this.advance()
    })
    this.flash = el('sflash')
    this.death = el('sdead')
    this.death.innerHTML = `<div class="sdead-in"><h2 data-death-title></h2><button type="button" class="btn primary" data-revive>${storyText('復活')}</button></div>`
    this.death.querySelector('[data-revive]')!.addEventListener('click', () => this.onRevive())
    this.sub = el('ssub')
    this.hud = el('shud')
    this.hudText = el('shud-t', 'span')
    const bar = el('shud-bar', 'i')
    this.hudBar = el('', 'b')
    bar.append(this.hudBar)
    this.hud.append(this.hudText, bar)
    this.impactEl = el('simpact')
    this.marker = el('shit')
    this.marker.innerHTML = '<i></i><i></i><i></i><i></i>'
    this.bannerEl = el('sbanner')
    this.host = host
    this.cross = el('scross')
    this.act = el('sact', 'button') as HTMLButtonElement
    this.act.type = 'button'
    this.act.addEventListener('pointerdown', e => {
      e.preventDefault()
      e.stopPropagation()
      this.onAction()
    })
    host.append(this.impactEl, this.flash, this.dlg, this.sub, this.hud, this.cross, this.marker, this.bannerEl, this.act, this.death)
  }

  get dialogOpen(): boolean {
    return this.dlg.classList.contains('is-open')
  }
  get deathOpen(): boolean {
    return this.death.classList.contains('is-open')
  }
  get isTyping(): boolean {
    return !!this.typing
  }

  /** 顯示一句台詞（逐字打出）；回傳打完時的 Promise。 */
  say(name: string, text: string): Promise<void> {
    this.finishTyping(false)
    this.dlg.classList.add('is-open')
    document.body.classList.add('is-story')
    this.nameEl.textContent = storyText(name)
    this.textEl.textContent = ''
    this.choicesEl.innerHTML = ''
    this.choicesOpen = false
    this.nextEl.hidden = true
    return new Promise(resolve => {
      const translated = storyText(text)
      const state = { text: translated, i: 0, timer: 0, done: resolve }
      this.typing = state
      state.timer = window.setInterval(() => {
        state.i++
        this.textEl.textContent = translated.slice(0, state.i)
        if (state.i % 2 === 0) blip()
        if (state.i >= translated.length) this.finishTyping(true)
      }, 38)
    })
  }
  private finishTyping(resolve: boolean): void {
    const state = this.typing
    if (!state) return
    clearInterval(state.timer)
    this.textEl.textContent = state.text
    this.typing = null
    // 被新台詞打斷時也要結束舊的 Promise（劇情以序號判斷是否已過期）。
    void resolve
    state.done()
  }
  /** 點擊／空白鍵：打字中則直接顯示全文，否則交給劇情決定下一步。 */
  advance(): void {
    if (this.typing) this.finishTyping(true)
    else if (!this.choicesOpen) this.onAdvance()
  }
  showNext(on: boolean): void {
    this.nextEl.hidden = !on
  }
  choices(list: string[]): void {
    this.choicesEl.innerHTML = ''
    this.choicesOpen = true
    this.nextEl.hidden = true
    list.forEach((text, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.className = 'sd-choice'
      b.dataset.choice = String(i + 1)
      b.innerHTML = `<b>${i + 1}</b><span></span>`
      b.querySelector('span')!.textContent = storyText(text)
      b.addEventListener('click', e => {
        e.stopPropagation()
        this.onChoice(i + 1)
      })
      this.choicesEl.append(b)
    })
    ;(this.choicesEl.firstElementChild as HTMLButtonElement | null)?.focus({ preventScroll: true })
  }
  hideDialog(): void {
    this.finishTyping(false)
    this.dlg.classList.remove('is-open')
    document.body.classList.remove('is-story')
    this.choicesOpen = false
    this.choicesEl.innerHTML = ''
  }
  /** 槍口閃光後的整片紅白閃。 */
  flashScreen(): void {
    this.flash.classList.remove('is-on')
    void this.flash.offsetWidth
    this.flash.classList.add('is-on')
  }
  showDeath(title: string): void {
    this.death.querySelector('[data-death-title]')!.textContent = storyText(title)
    this.death.classList.add('is-open')
    ;(this.death.querySelector('[data-revive]') as HTMLButtonElement).focus({ preventScroll: true })
  }
  setDying(k: number): void {
    this.death.style.setProperty('--dying', String(k))
    this.death.classList.toggle('is-dying', k > 0)
  }
  hideDeath(): void {
    this.death.classList.remove('is-open', 'is-dying')
    this.death.style.setProperty('--dying', '0')
  }
  subtitle(html: string, ms = 2600): void {
    this.sub.innerHTML = storyText(html)
    this.sub.classList.add('is-open')
    clearTimeout(this.subTimer)
    this.subTimer = window.setTimeout(() => this.sub.classList.remove('is-open'), ms)
  }
  /** 敲車 HUD：文字＋損壞進度條（pct 0–100；達 80% 轉紅閃爍）。 */
  setHud(text: string | null, pct?: number): void {
    this.hud.classList.toggle('is-open', !!text)
    if (text) this.hudText.textContent = storyText(text)
    if (pct !== undefined) {
      const v = Math.max(0, Math.min(100, pct))
      this.hudBar.style.width = `${v}%`
      this.hud.classList.toggle('is-hot', v >= 50)
      this.hud.classList.toggle('is-crit', v >= 80)
    }
  }
  /** 重新觸發 CSS 動畫。 */
  private retrigger(e: HTMLElement, cls: string): void {
    e.classList.remove(cls)
    void e.offsetWidth
    e.classList.add(cls)
  }
  /** 打擊回饋：畫面邊緣白閃、準星命中標記、HUD 彈跳。 */
  impact(heavy: boolean): void {
    this.impactEl.classList.toggle('is-heavy', heavy)
    this.retrigger(this.impactEl, 'is-on')
    this.marker.classList.toggle('is-heavy', heavy)
    this.retrigger(this.marker, 'is-on')
    this.retrigger(this.hud, 'is-bump')
  }
  /** 準星旁跳出損壞數字（例：+14%）。 */
  popDamage(text: string, heavy: boolean): void {
    const e = document.createElement('div')
    e.className = 'spop' + (heavy ? ' is-heavy' : '')
    e.textContent = storyText(text)
    e.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 90)}px`)
    this.host.append(e)
    const done = () => e.remove()
    e.addEventListener('animationend', done, { once: true })
    // 減少動態效果時沒有動畫（不會觸發 animationend），改用計時移除；平常只是保險。
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.setTimeout(done, reduce ? 1000 : 4000)
  }
  /** 損壞里程碑的大字（警報大作、冒煙、起火、全毀）。 */
  banner(text: string): void {
    this.bannerEl.textContent = storyText(text)
    this.retrigger(this.bannerEl, 'is-on')
    clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => this.bannerEl.classList.remove('is-on'), 1900)
  }
  setCrosshair(on: boolean): void {
    this.cross.classList.toggle('is-open', on)
  }
  /** 手機動作鈕（靠近可互動物件時出現）。 */
  setAction(label: string | null): void {
    this.act.classList.toggle('is-open', !!label)
    if (label && this.act.textContent !== storyText(label)) this.act.textContent = storyText(label)
  }
}

/** 3D 場景提示標籤的 DOM 元素。 */
export function storyTag(text: string, cls = ''): HTMLElement {
  const e = document.createElement('div')
  e.className = 'stag ' + cls
  // legacy Story 會在泡泡／電梯回覆變更時直接寫入 element.textContent；
  // 以實例層 setter 保持原介面，同時讓後續更新也能翻譯。
  let raw = ''
  Object.defineProperty(e, 'textContent', {
    configurable: true,
    get: () => raw,
    set: (value: unknown) => {
      raw = String(value)
      e.replaceChildren(document.createTextNode(storyText(raw)))
    },
  })
  e.textContent = text
  return e
}
