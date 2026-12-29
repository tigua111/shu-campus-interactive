import '../styles/access.css'
import { lang } from '../i18n'
import { sfx, unlockAudio } from '../campus/sfx'
import type { Explorer } from '../campus/explorer'
import type { Landing } from '../campus/accessWalk'
import { libraryDoor, libraryExits, libraryInside, libraryOutside, libraryBlocked, libraryFloor, setLibraryInside } from '../campus/librarySix'
import { campusLifts, liftCabin, liftBlocked, liftFloor, setCabinVisible } from '../campus/campusLifts'

const text = {
  'zh-TW': { enter: '進入圖書館六樓', exit: '離開圖書館', hint: '圖書館 6F · 到樓梯口按 F 或點提示離開', ride: '搭乘', choose: '選擇樓層', here: '目前', leave: '走出電梯', going: '前往', arrived: '抵達' },
  'zh-CN': { enter: '进入图书馆六楼', exit: '离开图书馆', hint: '图书馆 6F · 到楼梯口按 F 或点提示离开', ride: '搭乘', choose: '选择楼层', here: '当前', leave: '走出电梯', going: '前往', arrived: '到达' },
  en: { enter: 'Enter library · 6F', exit: 'Leave library', hint: 'Library 6F · Press F or tap the prompt at the stairs to leave', ride: 'Enter', choose: 'Select a floor', here: 'Here', leave: 'Exit lift', going: 'Going to', arrived: 'Arrived at' },
  ja: { enter: '図書館6階に入る', exit: '図書館を出る', hint: '図書館 6F · 階段で F キーまたはボタンで退出', ride: '乗る', choose: '行き先を選択', here: '現在階', leave: '降りる', going: '移動中', arrived: '到着' },
}[lang]

type Lift = typeof campusLifts[number]
type Stop = Lift['stops'][number] & { doorX?: number; doorZ?: number; radius?: number }
type Trip = { lift: Lift; stop: Stop }
type Action = 'enter' | 'exit' | Trip
const room = { blocked: libraryBlocked, surface: libraryFloor }
const cabin = { blocked: liftBlocked, surface: liftFloor }
const liftName = (lift: Lift) => lang.startsWith('zh') ? lift.name : `${lang === 'ja' ? 'エレベーター' : 'Lift'} ${campusLifts.indexOf(lift) + 1}`

export class CampusAccess {
  private prompt = document.createElement('button')
  private panel = document.createElement('dialog')
  private trip?: Trip
  private timer?: number
  private library = false
  private previous = ''
  get inCabin() { return !!this.trip }
  get inside() { return this.library || this.inCabin }

  constructor(private explorer: Explorer, private active: () => boolean,
    private changed: (message?: string) => void) {
    explorer.accessBlocked = (x, z, feet, radius) => libraryBlocked(x, z, feet, radius) || liftBlocked(x, z, feet, radius)
    this.prompt.className = 'visit-action'
    this.prompt.hidden = true
    this.prompt.innerHTML = '<kbd>F</kbd><span></span>'
    this.prompt.onclick = () => this.use()
    this.panel.className = 'lift-controls'
    this.panel.setAttribute('aria-labelledby', 'lift-title')
    this.panel.oncancel = e => { e.preventDefault(); this.leave() }
    document.body.append(this.prompt, this.panel)
    window.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
      if (this.trip) {
        if (e.code === 'Tab' || e.code === 'Space' || e.code === 'Enter') {
          e.stopImmediatePropagation()
          return
        }
        e.stopImmediatePropagation()
        e.preventDefault()
        if (e.repeat) return
        if (e.code === 'Escape' || e.code === 'KeyF') this.leave()
        const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]
        if (digit) {
          const stop = this.trip?.lift.stops.find(s => s.label.match(/\d+/)?.[0] === digit)
          if (stop) this.select(stop)
        }
      } else if (e.code === 'KeyF' && !e.repeat && this.use()) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    }, true)
  }

  private nearby(): Action | undefined {
    const e = this.explorer
    if (!this.active() || e.mode !== 'walk' || e.locked || e.airborne || this.inCabin) return
    const { x, z } = e.pos, y = e.debugState().floor
    const near = (p: Landing, radius: number) => Math.abs(y - p.y) < 1.05 && Math.hypot(p.x - x, p.z - z) < radius
    if (this.library) return libraryExits.some(p => near(p, 1.9)) ? 'exit' : undefined
    if (near(libraryDoor, 2.2)) return 'enter'
    for (const lift of campusLifts) for (const stop of lift.stops) {
      if (Math.abs(stop.y - y) > .85) continue
      const { doorX = stop.x, doorZ = stop.z, radius = 2.3 } = stop as Stop
      if (Math.hypot(doorX - x, doorZ - z) > radius) continue
      // Reject the opposite side of the shaft even at the right elevation.
      if ((x - doorX) * (stop.x - doorX) + (z - doorZ) * (stop.z - doorZ) < -.15) continue
      return { lift, stop }
    }
  }

  update() {
    const next = this.nearby()
    const value = !next ? '' : typeof next === 'string' ? text[next] : `${text.ride} ${liftName(next.lift)} · ${next.stop.label}`
    if (value === this.previous) return
    this.previous = value
    this.prompt.hidden = !value
    this.prompt.lastElementChild!.textContent = value
    document.body.classList.toggle('visit-near', !!value)
  }

  private arrive(point: Landing, message?: string) {
    this.explorer.arriveAt(point, this.library ? room : this.inCabin ? cabin : undefined)
    if (this.inside) document.body.classList.remove('index-open')
    document.body.classList.toggle('visit-inside', this.inside)
    document.body.classList.toggle('visit-cabin', this.inCabin)
    this.changed(message)
    this.update()
  }

  private use() {
    const action = this.nearby()
    if (!action) return false
    unlockAudio()
    if (action === 'exit') this.leave()
    else if (action === 'enter') {
      this.library = true
      setLibraryInside(true)
      this.arrive(libraryInside, text.hint)
    } else {
      if (document.pointerLockElement) document.exitPointerLock()
      this.trip = action
      setCabinVisible(true)
      this.arrive(liftCabin)
      this.panel.innerHTML = `<header><b></b><span></span></header><h2 id="lift-title" aria-live="polite">${text.choose}</h2><section></section><button class="lift-out">${text.leave}</button>`
      this.panel.querySelector('b')!.textContent = liftName(action.lift)
      this.panel.querySelector('span')!.textContent = `${text.here} ${action.stop.label}`
      const section = this.panel.querySelector('section')!
      for (const stop of [...action.lift.stops].sort((a, b) => a.y - b.y)) {
        const button = document.createElement('button')
        button.textContent = stop.label
        button.dataset.floor = stop.label
        button.setAttribute('aria-current', String(stop === action.stop))
        button.onclick = () => this.select(stop)
        section.append(button)
      }
      this.panel.querySelector<HTMLButtonElement>('.lift-out')!.onclick = () => this.leave()
      this.panel.showModal()
    }
    return true
  }

  private select(stop: Stop) {
    if (!this.trip || this.timer !== undefined) return
    if (stop === this.trip.stop) return this.leave()
    this.panel.querySelector('h2')!.textContent = `${text.going} ${stop.label}`
    this.panel.querySelectorAll<HTMLButtonElement>('section button').forEach(button => { button.disabled = true })
    this.timer = window.setTimeout(() => {
      this.leave(stop)
      sfx.ding()
    }, this.explorer.reducedMotion ? 0 : 600)
  }

  leave(destination?: Stop) {
    if (this.trip) {
      clearTimeout(this.timer)
      this.timer = undefined
      const { stop, lift } = this.trip
      this.trip = undefined
      this.panel.close()
      setCabinVisible(false)
      this.arrive(destination ?? stop, destination ? `${text.arrived} ${liftName(lift)} · ${destination.label}` : undefined)
    } else if (this.library) {
      this.library = false
      setLibraryInside(false)
      this.arrive(libraryOutside)
    }
  }
}
