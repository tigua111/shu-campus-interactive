import { t } from '../i18n'
import { appearance } from './crowdWear'
import type { Walker } from './crowdSim'
import { unlockAudio, voiceBus } from './sfx'
import cues from './voiceCues.json'

// Each file is a short collection of lines. Import URLs only; fetch on first use.
const urls = import.meta.glob<string>('../assets/npc-*.mp3', { eager: true, query: '?url', import: 'default' })
interface Cue { url: string; offset: number; seconds: number }
const voices = { m: new Map<string, Cue>(), f: new Map<string, Cue>(), tm: new Map<string, Cue>(), tf: new Map<string, Cue>() }
for (const [bank, lines] of Object.entries(cues)) {
  const cast = voices[bank.replace(/\d/g, '') as keyof typeof voices]
  const url = urls[`../assets/npc-${bank}.mp3`]
  // Subtitles are localized, but the dialogue track stays in Taiwanese Mandarin.
  for (const [text, [start, length]] of Object.entries(lines))
    cast.set(t(text), { url, offset: start / 1000, seconds: length / 1000 })
}

export function voiceCue(w: Pick<Walker, 'id' | 'role' | 'text'>) {
  const { female, teacher } = appearance(w.id, w.role, 0)
  const cast = teacher ? female ? 'tf' : 'tm' : female ? 'f' : 'm'
  return voices[cast].get(w.text)
}

export function voiceLevel(distance: number) {
  return 0.91 * Math.min(1, Math.max(0, (8 - distance) / 5.5)) ** 1.35
}

type Speaker = Pick<Walker, 'id' | 'role' | 'text' | 'conflict'>
interface Line {
  who: Speaker
  text: string
  level: number
  start: number
  seen: number
  audio?: AudioBufferSourceNode
  gain?: GainNode
  speech?: SpeechSynthesisUtterance
}

function speechEngine(): SpeechSynthesis | null {
  if (typeof window === 'undefined' || typeof window.speechSynthesis?.speak !== 'function') return null
  return window.speechSynthesis
}

export class CrowdVoice {
  private enabled = true
  private active: Line | null = null
  private readonly history = new Map<number, { text: string; time: number }>()
  private readonly cache = new Map<string, Promise<AudioBuffer>>()

  constructor() {
    const unlock = () => { if (this.enabled && !voiceBus()) unlockAudio() }
    // Include touchend for iOS and the initial walk-mode click before pointer lock.
    for (const event of ['click', 'touchend', 'keydown'])
      window.addEventListener(event, unlock, { capture: true, passive: true })
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop() })
    window.addEventListener('pagehide', () => this.stop())
  }
  enable(on: boolean) {
    this.enabled = on
    if (!on) this.stop()
  }
  stop() {
    const line = this.active
    this.active = null // also invalidates any fetch/decode still in progress
    if (line?.speech) {
      try { speechEngine()?.cancel() } catch { /* speech cancellation is optional */ }
    }
    if (!line?.audio || !line.gain) return
    const now = line.audio.context.currentTime
    line.gain.gain.setTargetAtTime(0, now, 0.006)
    line.audio.stop(now + 0.025)
  }
  private buffer(url: string, ctx: BaseAudioContext) {
    let data = this.cache.get(url)
    if (data) this.cache.delete(url)
    else {
      data = fetch(url).then(res => {
        if (!res.ok) throw new Error('Voice unavailable')
        return res.arrayBuffer()
      }).then(bytes => ctx.decodeAudioData(bytes))
      data.catch(() => { if (this.cache.get(url) === data) this.cache.delete(url) })
    }
    this.cache.set(url, data)
    if (this.cache.size > 4) this.cache.delete(this.cache.keys().next().value!)
    return data
  }
  /** The selected speech bubble is the only channel. Never queue a crowd of passers-by. */
  update(w: Speaker | null, distance: number, time: number) {
    const bus = voiceBus()
    if (!this.enabled || !bus || document.hidden) return this.stop()
    const level = voiceLevel(distance)
    const prev = this.active
    if (!w?.text || level <= 0.025) {
      // Leave a small grace period for the last syllable and brief camera movement.
      if (prev && (w || time - prev.seen > 0.28 || !prev.audio)) this.stop()
      return
    }
    if (prev?.who === w && prev.text === w.text) {
      prev.seen = time
      if (Math.abs(prev.level - level) > 0.015) {
        prev.level = level
        prev.gain?.gain.setTargetAtTime(level, bus.context.currentTime, 0.04)
      }
      return
    }
    const last = this.history.get(w.id)
    if (last?.text === w.text && time - last.time < 5) {
      if (prev && time - prev.seen > 0.28) this.stop()
      return
    }
    // Don't chop one reaction into three fragments during the short counter animation.
    if (prev && prev.who === w && w.conflict && prev.audio && time - prev.start < 1.25 && time - w.conflict.start > 0.1) return
    const cue = voiceCue(w)
    this.stop()
    const line: Line = { who: w, text: w.text, level, start: time, seen: time }
    this.active = line
    if (!cue?.url) {
      const speech = speechEngine()
      if (!speech || typeof window.SpeechSynthesisUtterance !== 'function') {
        this.active = null
        return
      }
      try {
        const utterance = new window.SpeechSynthesisUtterance(line.text)
        utterance.lang = 'zh-TW'
        utterance.rate = 1.06
        utterance.pitch = 1
        utterance.volume = Math.min(1, Math.max(0, line.level))
        line.speech = utterance
        utterance.onend = utterance.onerror = () => {
          if (this.active !== line) return
          this.active = null
          this.history.set(w.id, { text: line.text, time })
        }
        speech.speak(utterance)
      } catch {
        if (this.active === line) this.active = null
      }
      return
    }
    const ctx = bus.context
    this.buffer(cue.url, ctx).then(buffer => {
      if (this.active !== line) return
      if (document.hidden || !this.enabled || voiceBus() !== bus || w.text !== line.text) return this.stop()
      const source = ctx.createBufferSource(), gain = ctx.createGain()
      source.buffer = buffer
      gain.gain.value = line.level
      source.connect(gain).connect(bus)
      line.audio = source
      line.gain = gain
      source.onended = () => {
        source.disconnect()
        gain.disconnect()
        if (this.active === line) this.active = null
      }
      source.start(0, cue.offset, cue.seconds)
      this.history.set(w.id, { text: line.text, time })
    }).catch(() => {
      // A failed request must never block gameplay or retry on every frame.
      if (this.active === line) {
        this.active = null
        this.history.set(w.id, { text: line.text, time })
      }
    })
  }
}
