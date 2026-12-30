import * as THREE from 'three'
import rallyCallUrl from '../assets/rally-call.mp3'
import type { Explorer } from './explorer'
import { inAdminLobby } from './adminAccess'
import { RALLY_CALL, RALLY_SPOT } from './storyProps'
import { voiceBus } from './sfx'

/** 靠近言論廣場抗議組時的文字與聲音範圍（公尺）。 */
export const RALLY_RADIUS = 18
export const RALLY_ADMIN_LINE = 'Boss正在斂財 敬請期待。'

export function rallyDistance(x: number, z: number): number {
  return Math.hypot(x - RALLY_SPOT.x, z - RALLY_SPOT.z)
}

/**
 * 言論廣場抗議事件的非侵入式控制器。
 *
 * `storyProps.ts` 已建立原有三人組、後方看板與圍觀者；此控制器不再複製
 * 那些 mesh，只把現役群組保持可見，並提供主程式可直接掛入的提示／語音生命週期。
 * 語音只接到遊戲 voiceBus，且同一段喊話至少相隔 8 秒。
 */
export class RallyEvent {
  private readonly rallyRoot: THREE.Object3D | null
  private readonly posterRoot: THREE.Object3D | null
  private readonly message: HTMLElement
  private readonly bufferCache = new Map<BaseAudioContext, Promise<AudioBuffer>>()
  private voice: AudioBufferSourceNode | null = null
  private voiceSerial = 0
  private nextVoiceAt = 0
  private time = 0

  constructor(
    scene: THREE.Scene,
    private readonly e: Explorer,
    ui: HTMLElement,
    private readonly voiceEnabled: () => boolean,
  ) {
    this.rallyRoot = scene.getObjectByName('obj:yanlun-protest') ?? null
    this.posterRoot = scene.getObjectByName('obj:yanlun-poster') ?? null
    // main 可傳入專用 HTMLElement；用子節點避免清空既有 HUD 內容。
    this.message = ui.querySelector<HTMLElement>('[data-rally-event]') ?? this.makeMessage(ui)
    this.message.hidden = true
    this.message.setAttribute('role', 'status')
    this.message.setAttribute('aria-live', 'polite')
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopVoice()
    })
  }

  update(dt: number, active: boolean, paused: boolean): void {
    this.time += Math.max(0, dt)
    if (!active || paused || document.hidden) {
      this.hideMessage()
      this.stopVoice()
      return
    }

    // storyProps 是現役場景的唯一造景來源；若有其他系統暫時隱藏它，事件恢復可見。
    if (this.rallyRoot) this.rallyRoot.visible = true
    if (this.posterRoot) this.posterRoot.visible = true
    if (!this.voiceEnabled() && this.voice) this.stopVoice()

    const rallyNear = this.e.mode === 'walk' && rallyDistance(this.e.pos.x, this.e.pos.z) <= RALLY_RADIUS
    const inAdmin = this.e.mode === 'walk' && inAdminLobby(this.e.pos.x, this.e.pos.z, this.e.debugState().feet)
    if (inAdmin) {
      this.showMessage(RALLY_ADMIN_LINE)
      this.stopVoice()
      return
    }
    if (!rallyNear) {
      this.hideMessage()
      this.stopVoice()
      return
    }

    this.showMessage(RALLY_CALL)
    if (this.time >= this.nextVoiceAt && !this.voice && this.voiceEnabled()) {
      this.playVoice()
    }
  }

  private makeMessage(host: HTMLElement): HTMLElement {
    const el = host.ownerDocument.createElement('div')
    el.dataset.rallyEvent = 'true'
    el.className = 'rally-event'
    el.style.position = 'absolute'
    el.style.left = '50%'
    el.style.bottom = '18%'
    el.style.transform = 'translateX(-50%)'
    el.style.maxWidth = 'min(90vw, 34rem)'
    el.style.padding = '0.55rem 1rem'
    el.style.borderRadius = '0.45rem'
    el.style.background = 'rgba(18, 22, 27, 0.86)'
    el.style.color = '#fff8e6'
    el.style.font = '700 1.05rem/1.4 sans-serif'
    el.style.textAlign = 'center'
    el.style.pointerEvents = 'none'
    el.style.zIndex = '20'
    host.append(el)
    return el
  }

  private showMessage(text: string): void {
    if (this.message.textContent !== text) this.message.textContent = text
    this.message.hidden = false
  }

  private hideMessage(): void {
    this.message.hidden = true
  }

  private stopVoice(): void {
    this.voiceSerial++
    const source = this.voice
    this.voice = null
    if (source) {
      try { source.stop() } catch { /* 已結束的 AudioBufferSourceNode */ }
    }
  }

  private playVoice(): void {
    const bus = voiceBus()
    if (!bus || !this.voiceEnabled() || document.hidden) return
    this.nextVoiceAt = this.time + 8
    const serial = ++this.voiceSerial
    const ctx = bus.context
    let request = this.bufferCache.get(ctx)
    if (!request) {
      request = fetch(rallyCallUrl)
        .then(response => {
          if (!response.ok) throw new Error('Rally voice unavailable')
          return response.arrayBuffer()
        })
        .then(bytes => ctx.decodeAudioData(bytes))
      this.bufferCache.set(ctx, request)
    }
    request.then(buffer => {
      if (serial !== this.voiceSerial || !this.voiceEnabled() || document.hidden || voiceBus() !== bus) return
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = buffer
      gain.gain.value = 0.86
      source.connect(gain).connect(bus)
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        if (this.voice === source) this.voice = null
      }
      this.voice = source
      source.start()
    }).catch(() => {
      // 音檔失敗只抑制本次播放，不讓每幀重試；下一次冷卻後仍可恢復。
      if (serial === this.voiceSerial) this.voice = null
    })
  }
}
