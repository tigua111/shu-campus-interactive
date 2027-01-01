import type { Explorer } from '../campus/explorer'
import type { Landmark } from '../campus/landmarks'
import { glyph, iconNotice } from './phoneIcons'
import { mountAlbum, storePhoto } from './phoneAlbum'
import { mountMap } from './phoneMap'
import { calculator, clock, notes, timeLabel } from './phoneTools'
import { mountPhoneHand } from './phoneHand'
import { mountRanks } from './phoneRanks'
import '../styles/phone.css'

const apps = {
  camera: ['相機','camera'], album: ['相簿','images'], map: ['校園地圖','map'],
  notes: ['備忘錄','notebook-pen'], calculator: ['計算機','calculator'], clock: ['時鐘','clock-3'],
  ranks: ['逃跑榜','timer'],
} as const
type App = keyof typeof apps | 'home'
interface PhoneHost {
  explorer: Explorer
  ready: () => boolean
  place: () => string
  go: (l: Landmark) => void
  resetLens: () => void
}

export class CampusPhone {
  private dialog = document.createElement('dialog')
  private trigger = document.createElement('button')
  private root: HTMLElement
  private snack: HTMLElement
  private route: App = 'home'
  private cleanup?: () => void
  private ticker = 0
  private toastTimer = 0
  private pending = false
  private saving = false
  private lastPhoto = ''
  get open() { return this.dialog.open }
  get takingPhoto() { return this.open && this.route === 'camera' }

  constructor(ui: HTMLElement, private host: PhoneHost) {
    const d = this.dialog
    this.trigger.className = 'ph-launch'
    this.trigger.title = '開啟手機（P）'
    this.trigger.setAttribute('aria-haspopup', 'dialog')
    this.trigger.innerHTML = `${glyph('smartphone')}手機 <kbd>P</kbd>`
    this.trigger.onclick = () => this.show()
    ui.append(this.trigger)
    d.className = 'ph-shell'
    d.setAttribute('aria-label', '校園手機')
    d.innerHTML = `<div class="ph-status" aria-hidden="true"><b></b><i></i><span>${glyph('signal')}${glyph('wifi')}${glyph('battery-full')}</span></div>
      <header class="ph-head"><button data-home aria-label="返回主畫面">${glyph('chevron-left')}</button><strong></strong><button data-hide aria-label="收起手機">${glyph('x')}</button></header>
      <div class="ph-screen" tabindex="-1"></div><button class="ph-bar" data-home aria-label="主畫面"></button><div class="ph-toast" role="status" hidden></div>`
    this.root = d.querySelector('.ph-screen')!
    this.snack = d.querySelector('.ph-toast')!
    mountPhoneHand(d)
    d.querySelectorAll<HTMLButtonElement>('[data-home]').forEach(b => b.onclick = () => this.back())
    d.querySelector<HTMLButtonElement>('[data-hide]')!.onclick = () => this.hide()
    d.oncancel = e => { e.preventDefault(); this.back() }
    d.onclick = e => {
      const b = d.getBoundingClientRect()
      if (e.target === d && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) this.hide()
    }
    d.append(document.createComment(iconNotice))
    document.body.append(d)
    // 穿過對話框的按鍵不能再觸發移動、道歉、出拳或電梯。
    d.onkeydown = e => e.stopPropagation()
    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || e.isComposing) return
      const editing = (e.target as HTMLElement)?.closest?.('input, textarea, select, [contenteditable]')
      if (this.open && e.code === 'Escape') {
        e.stopImmediatePropagation(); e.preventDefault()
        if (!e.repeat) this.back()
      } else if (e.code === 'KeyP' && !editing && (this.open || host.ready())) {
        e.stopImmediatePropagation(); e.preventDefault()
        if (!e.repeat) this.open ? this.hide() : this.show()
      } else if (this.takingPhoto && e.code === 'Space') {
        e.stopImmediatePropagation(); e.preventDefault()
        if (!e.repeat) this.shutter()
      } else if (this.open && !d.contains(e.target as Node)) e.stopImmediatePropagation()
    }, true)
    window.visualViewport?.addEventListener('resize', this.fit)
    window.visualViewport?.addEventListener('scroll', this.fit)
  }
  private fit = () => {
    const v = window.visualViewport
    if (!this.open || !v) return
    this.dialog.style.setProperty('--ph-vh', `${v.height}px`)
    this.dialog.style.setProperty('--ph-y', `${v.offsetTop}px`)
  }
  private show() {
    if (!this.host.ready() || this.open) return
    this.host.explorer.releaseControls()
    document.body.classList.add('ph-open')
    this.dialog.showModal(); this.fit(); this.visit('home')
    this.ticker = window.setInterval(this.time, 1000)
  }
  private time = () => {
    const now = new Date()
    this.dialog.querySelector('.ph-status b')!.textContent = this.route === 'home' ? 'SHU' : timeLabel(now,true)
    if (this.route === 'home') {
      this.root.querySelector('time')!.textContent = timeLabel(now,true)
      this.root.querySelector('.ph-date')!.textContent = now.toLocaleDateString('zh-TW',{timeZone:'Asia/Taipei',month:'long',day:'numeric',weekday:'long'})
    }
  }
  private hide() {
    this.cleanup?.(); this.cleanup = undefined
    clearInterval(this.ticker); clearTimeout(this.toastTimer)
    this.root.replaceChildren(); this.dialog.close()
    document.body.classList.remove('ph-open')
    this.trigger.blur(); this.host.explorer.releaseControls()
  }
  private back() { this.route === 'home' ? this.hide() : this.visit('home') }
  private visit(app: App) {
    this.cleanup?.(); this.cleanup = undefined
    const d = this.dialog, root = this.root
    this.snack.hidden = true
    this.route = app; d.dataset.app = app
    root.replaceChildren()
    d.querySelector('.ph-head strong')!.textContent = app === 'home' ? '' : apps[app][0]
    const e = this.host.explorer
    if (app === 'home') {
      root.innerHTML = `<div class="ph-home"><section><div class="ph-date"></div><time></time><div class="ph-location">${glyph('map-pin')}<span></span></div></section>
        <nav>${Object.entries(apps).map(([k,[name,icon]]) => `<button data-app-id="${k}"><i>${glyph(icon)}</i>${name}</button>`).join('')}</nav></div>`
      root.querySelector('.ph-location span')!.textContent = this.host.place()
      root.querySelectorAll<HTMLButtonElement>('[data-app-id]').forEach(b => b.onclick = () => this.visit(b.dataset.appId as App))
    } else if (app === 'camera') this.cleanup = this.viewfinder()
    else if (app === 'album') this.cleanup = mountAlbum(root, () => this.visit('camera'))
    else if (app === 'map') this.cleanup = mountMap(root, { ...e.pos, yaw: e.yaw }, l => { this.hide(); this.host.go(l) })
    else if (app === 'notes') notes(root, this.host.place())
    else if (app === 'calculator') this.cleanup = calculator(root)
    else if (app === 'ranks') this.cleanup = mountRanks(root)
    else this.cleanup = clock(root)
    this.time(); root.focus({preventScroll:true})
  }
  private toast(text: string) {
    this.snack.textContent = text; this.snack.hidden = false
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.snack.hidden = true, 2200)
  }
  private viewfinder() {
    const e = this.host.explorer, root = this.root, camera = e.camera
    const original = camera.zoom
    root.innerHTML = `<canvas class="ph-view" aria-label="世界相機取景窗"></canvas>
      <div class="ph-cam-top"><button aria-label="返回手機">${glyph('chevron-left')}手機</button><span></span><button aria-label="九宮格" aria-pressed="false">${glyph('grid-3x3')}</button></div>
      <div class="ph-zoom">${[1,2,3].map(n => `<button data-zoom="${n}" aria-pressed="${n === 1}">${n}×</button>`).join('')}</div>
      <div class="ph-controls"><button class="ph-preview" aria-label="查看相簿">${glyph('images')}</button><button class="ph-shutter" aria-label="拍照"></button><button class="ph-exit" aria-label="收起手機">${glyph('x')}</button></div>`
    root.querySelector('.ph-cam-top span')!.textContent = this.host.place()
    const view = root.querySelector<HTMLCanvasElement>('.ph-view')!
    const [back, grid] = root.querySelectorAll<HTMLButtonElement>('.ph-cam-top button')
    back.onclick = () => this.back()
    grid.onclick = () => grid.setAttribute('aria-pressed',String(view.classList.toggle('ph-grid')))
    const album = root.querySelector<HTMLButtonElement>('.ph-preview')!
    album.onclick = () => this.visit('album')
    root.querySelector<HTMLButtonElement>('.ph-exit')!.onclick = () => this.hide()
    root.querySelector<HTMLButtonElement>('.ph-shutter')!.onclick = () => this.shutter()
    const zooms = root.querySelectorAll<HTMLButtonElement>('[data-zoom]')
    zooms.forEach(btn => btn.onclick = () => {
      zooms.forEach(b => b.setAttribute('aria-pressed',String(b === btn)))
      camera.zoom = Number(btn.dataset.zoom); camera.updateProjectionMatrix(); this.host.resetLens()
    })
    let x = 0, y = 0
    view.onpointerdown = p => {
      if (!p.isPrimary) return
      view.setPointerCapture(p.pointerId); x = p.clientX; y = p.clientY
    }
    view.onpointermove = p => {
      if (!view.hasPointerCapture(p.pointerId)) return
      const k = (p.pointerType === 'touch' ? .005 : .003) / camera.zoom
      e.addLook((p.clientX-x)*k,(p.clientY-y)*k)
      camera.rotation.set(e.pitch, e.yaw, 0, 'YXZ')
      x = p.clientX; y = p.clientY
    }
    return () => {
      if (this.lastPhoto) URL.revokeObjectURL(this.lastPhoto)
      this.lastPhoto = ''
      this.pending = false; camera.zoom = original; camera.updateProjectionMatrix(); this.host.resetLens()
    }
  }
  private shutter() {
    if (this.saving || this.pending) return
    this.pending = true
    this.root.querySelector('.ph-shutter')?.setAttribute('aria-busy','true')
  }
  // WebGL 預設會在合成後清除畫布；只能在 render 完成的同一幀讀取，不開永久繪圖緩衝。
  rendered(canvas: HTMLCanvasElement) {
    this.paintViewfinder(canvas)
    if (!this.pending) return
    this.pending = false; this.saving = true
    const place = this.host.place()
    const view = this.root.querySelector('.ph-view')
    view?.animate?.([{filter:'brightness(2.8)'}, {filter:'brightness(1)'}], 180)
    const progress = window.setTimeout(() => {
      if (view?.isConnected) { this.snack.textContent = '正在儲存照片…'; this.snack.hidden = false }
    }, 650)
    const done = async (photo: Blob | null) => {
      try {
        if (!photo) throw Error('empty')
        const result = await storePhoto(photo, place)
        if (this.lastPhoto) URL.revokeObjectURL(this.lastPhoto)
        const preview = this.root.querySelector<HTMLElement>('.ph-preview')
        if (preview) {
          this.lastPhoto = URL.createObjectURL(photo)
          preview.style.backgroundImage = `url(${this.lastPhoto})`
        }
        if (this.open) {
          this.toast(result.persistent ? '已存入相簿' : '照片僅暫存，請到相簿下載')
        }
      } catch { if (this.open) this.toast('拍照失敗，請再試一次') }
      finally { clearTimeout(progress); this.saving = false; this.root.querySelector('.ph-shutter')?.removeAttribute('aria-busy') }
    }
    try { canvas.toBlob(done,'image/jpeg',.94) } catch { void done(null) }
  }

  private paintViewfinder(source: HTMLCanvasElement) {
    if (!this.open || this.route !== 'camera') return
    const view = this.root.querySelector<HTMLCanvasElement>('.ph-view')
    if (!view) return
    const rect = view.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1 || source.width < 1 || source.height < 1) return
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
    const width = Math.max(1, Math.round(rect.width * ratio))
    const height = Math.max(1, Math.round(rect.height * ratio))
    if (view.width !== width || view.height !== height) {
      view.width = width
      view.height = height
    }
    const context = view.getContext('2d', { alpha: false })
    if (!context) return
    const sourceRatio = source.width / source.height
    const viewRatio = width / height
    let sx = 0
    let sy = 0
    let sw = source.width
    let sh = source.height
    if (sourceRatio > viewRatio) {
      sw = source.height * viewRatio
      sx = (source.width - sw) / 2
    } else if (sourceRatio < viewRatio) {
      sh = source.width / viewRatio
      sy = (source.height - sh) / 2
    }
    try {
      context.drawImage(source, sx, sy, sw, sh, 0, 0, width, height)
      if (view.classList.contains('ph-grid')) {
        context.strokeStyle = '#ffffff80'
        context.lineWidth = Math.max(1, ratio)
        context.beginPath()
        context.moveTo(width / 3, 0); context.lineTo(width / 3, height)
        context.moveTo(width * 2 / 3, 0); context.lineTo(width * 2 / 3, height)
        context.moveTo(0, height / 3); context.lineTo(width, height / 3)
        context.moveTo(0, height * 2 / 3); context.lineTo(width, height * 2 / 3)
        context.stroke()
      }
    } catch {
      // WebGL context 正在重建時略過一幀，下一幀會自動補上。
    }
  }
}
