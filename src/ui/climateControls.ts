import type { ClimatePrefs, ClimateState } from '../campus/climateClock'
import '../styles/climate.css'

type Season = ClimatePrefs['season']
type Weather = ClimatePrefs['weather']
type Time = ClimatePrefs['time']

type ClimateGear = HTMLElement & { title: string }

const SEASONS: readonly Season[] = ['auto', 'spring', 'summer', 'autumn', 'winter']
const WEATHERS: readonly Weather[] = ['auto', 'sunny', 'cloudy', 'rain', 'storm', 'snow']
const TIMES: readonly Time[] = ['auto', 'dawn', 'day', 'dusk', 'night']

const SEASON_LABEL: Record<Season, string> = {
  auto: '自動',
  spring: '春',
  summer: '夏',
  autumn: '秋',
  winter: '冬',
}

const WEATHER_LABEL: Record<Weather, string> = {
  auto: '自動',
  sunny: '大晴天',
  cloudy: '陰天',
  rain: '雨天',
  storm: '暴雨',
  snow: '下雪',
}

const TIME_LABEL: Record<Time, string> = {
  auto: '自動',
  dawn: '黎明',
  day: '白天',
  dusk: '黃昏',
  night: '夜間',
}

const PHASE_LABEL: Record<ClimateState['phase'], string> = {
  dawn: '黎明',
  day: '白天',
  dusk: '黃昏',
  night: '夜間',
}

const taiwanClock = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const taiwanDate = new Intl.DateTimeFormat('zh-TW', {
  timeZone: 'Asia/Taipei',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function taiwanTime(date: Date): string {
  return taiwanClock.format(date).replace(/^24:/, '00:')
}

function taiwanDay(date: Date): string {
  const parts = taiwanDate.formatToParts(date)
  const value = (type: string): string => parts.find(part => part.type === type)?.value ?? ''
  return `${value('year')}/${value('month')}/${value('day')}`
}

/**
 * 時間、四季與天氣控制：掛入既有 .setp 設定面板，不另建 HUD。
 * ClimateState 由外部時鐘／天氣模擬器推送；本元件只顯示狀態並回傳偏好變更。
 */
export class ClimateControls {
  readonly root: HTMLElement
  private readonly clockEl: HTMLElement
  private readonly phaseEl: HTMLElement
  private readonly dateEl: HTMLElement
  private readonly seasonEl: HTMLElement
  private readonly weatherEl: HTMLElement
  private readonly sourceEl: HTMLElement
  private readonly resetBtn: HTMLButtonElement
  private readonly change: (prefs: ClimatePrefs) => void
  private readonly gears: ClimateGear[]
  private prefs: ClimatePrefs
  private state: ClimateState | null = null

  constructor(prefs: ClimatePrefs, change: (p: ClimatePrefs) => void) {
    const panel = document.querySelector<HTMLElement>('.setp')
    if (!panel) throw new Error('ClimateControls requires an existing .setp settings panel')

    this.change = change
    this.prefs = { ...prefs }
    this.gears = Array.from(document.querySelectorAll<ClimateGear>('[data-settings], [data-cine-settings]'))

    const root = document.createElement('section')
    root.className = 'climate-controls'
    root.setAttribute('aria-label', '時間、四季與天氣')
    root.innerHTML = `
      <div class="climate-head">
        <strong>時間・四季・天氣</strong>
        <button type="button" class="climate-reset" data-climate-reset>還原自動</button>
      </div>
      <div class="climate-summary" data-climate-summary role="status" aria-live="polite">
        <div class="climate-summary-main">
          <strong class="climate-clock" data-climate-clock>--:--</strong>
          <span class="climate-phase" data-climate-phase>即時</span>
        </div>
        <div class="climate-facts">
          <span data-climate-date>----</span><i aria-hidden="true">·</i><span data-climate-season-now>季節待更新</span><i aria-hidden="true">·</i><span data-climate-weather-now>遊戲・待更新</span>
        </div>
      </div>
      <p class="climate-source" data-climate-source>時間／日期：臺灣時間；天氣：遊戲模擬（非氣象局即時資料）</p>
      <div class="climate-row">
        <span class="climate-label" id="climate-time-label">時間</span>
        <div class="climate-seg" data-climate-group="time" role="group" aria-labelledby="climate-time-label">
          ${TIMES.map(value => `<button type="button" data-climate-time="${value}" aria-pressed="false">${TIME_LABEL[value]}</button>`).join('')}
        </div>
      </div>
      <div class="climate-row">
        <span class="climate-label" id="climate-season-label">四季</span>
        <div class="climate-seg" data-climate-group="season" role="group" aria-labelledby="climate-season-label">
          ${SEASONS.map(value => `<button type="button" data-climate-season="${value}" aria-pressed="false">${SEASON_LABEL[value]}</button>`).join('')}
        </div>
      </div>
      <div class="climate-row">
        <span class="climate-label" id="climate-weather-label">天氣</span>
        <div class="climate-seg" data-climate-group="weather" role="group" aria-labelledby="climate-weather-label">
          ${WEATHERS.map(value => `<button type="button" data-climate-weather="${value}" aria-pressed="false">${WEATHER_LABEL[value]}</button>`).join('')}
        </div>
      </div>`

    const stat = panel.querySelector<HTMLElement>('.setp-row')
    if (stat) panel.insertBefore(root, stat)
    else panel.append(root)
    this.root = root
    this.clockEl = root.querySelector<HTMLElement>('[data-climate-clock]')!
    this.phaseEl = root.querySelector<HTMLElement>('[data-climate-phase]')!
    this.dateEl = root.querySelector<HTMLElement>('[data-climate-date]')!
    this.seasonEl = root.querySelector<HTMLElement>('[data-climate-season-now]')!
    this.weatherEl = root.querySelector<HTMLElement>('[data-climate-weather-now]')!
    this.sourceEl = root.querySelector<HTMLElement>('[data-climate-source]')!
    this.resetBtn = root.querySelector<HTMLButtonElement>('[data-climate-reset]')!

    root.querySelectorAll<HTMLButtonElement>('[data-climate-time]').forEach(button => {
      button.addEventListener('click', () => this.select('time', button.dataset.climateTime as Time))
    })
    root.querySelectorAll<HTMLButtonElement>('[data-climate-season]').forEach(button => {
      button.addEventListener('click', () => this.select('season', button.dataset.climateSeason as Season))
    })
    root.querySelectorAll<HTMLButtonElement>('[data-climate-weather]').forEach(button => {
      button.addEventListener('click', () => this.select('weather', button.dataset.climateWeather as Weather))
    })
    this.resetBtn.addEventListener('click', () => this.reset())

    this.renderSummary()
    this.syncPrefs()
  }

  /** 由外部時鐘／天氣模擬器每次狀態變更時呼叫。 */
  update(state: ClimateState, prefs: ClimatePrefs): void {
    this.state = state
    this.prefs = { ...prefs }
    this.renderSummary()
    this.syncPrefs()
  }

  private select<K extends keyof ClimatePrefs>(key: K, value: ClimatePrefs[K]): void {
    if (this.prefs[key] === value) return
    const next: ClimatePrefs = { ...this.prefs, [key]: value }
    this.prefs = next
    this.syncPrefs()
    this.change(next)
  }

  private reset(): void {
    if (this.prefs.time === 'auto' && this.prefs.season === 'auto' && this.prefs.weather === 'auto') return
    const next: ClimatePrefs = { ...this.prefs, time: 'auto', season: 'auto', weather: 'auto' }
    this.prefs = next
    this.syncPrefs()
    this.change(next)
  }

  private syncPrefs(): void {
    this.root.querySelectorAll<HTMLButtonElement>('[data-climate-time]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.climateTime === this.prefs.time))
    })
    this.root.querySelectorAll<HTMLButtonElement>('[data-climate-season]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.climateSeason === this.prefs.season))
    })
    this.root.querySelectorAll<HTMLButtonElement>('[data-climate-weather]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.climateWeather === this.prefs.weather))
    })
    this.resetBtn.disabled = this.prefs.time === 'auto' && this.prefs.season === 'auto' && this.prefs.weather === 'auto'
  }

  private renderSummary(): void {
    const state = this.state
    const now = new Date()
    const clock = state?.clock ?? taiwanTime(now)
    const phase = state ? PHASE_LABEL[state.phase] : '即時'
    const season = state ? `${SEASON_LABEL[state.season]}季` : '季節待更新'
    const weather = state ? WEATHER_LABEL[state.weather] : '遊戲・待更新'

    this.clockEl.textContent = clock
    this.phaseEl.textContent = phase
    this.dateEl.textContent = taiwanDay(now)
    this.seasonEl.textContent = season
    this.weatherEl.textContent = weather
    this.sourceEl.textContent = (this.prefs.time === 'auto' ? '同步臺灣時間' : '固定時段預覽') + ' · 自動天氣每 30 分鐘模擬一次'

    if (state) {
      const tooltip = `設定｜${clock}・${season}・${weather}`
      this.gears.forEach(gear => {
        gear.title = tooltip
      })
    }
  }
}
