/**
 * 切換介面語言需要重新整理頁面（地標名稱、說明等在載入時就決定語言）。
 * 重新整理前把「是否已離開開始畫面、目前模式與位置、設定面板是否開著」存進 sessionStorage，
 * 載入後讀取一次就刪掉，讓使用者回到原本的位置，而不是回到開始畫面或前校門。
 */
import * as THREE from 'three'
import type { ExplorerSnapshot } from '../campus/explorer'

export const RESUME_KEY = 'shu-campus-resume'
/** 超過這個時間（毫秒）就不再還原（例如分頁之後才被重新開啟） */
const MAX_AGE = 2 * 60 * 1000

export interface ResumeState {
  /** 已離開開始畫面 */
  started: boolean
  /** 重新整理後打開設定面板 */
  panel: boolean
  /** 原本的模式與視角（導覽中切換時是進入導覽前的狀態） */
  snap: ExplorerSnapshot | null
}

interface StoredSnap {
  mode: 'walk' | 'overview'
  pos: { x: number; z: number }
  yaw: number
  pitch: number
  floorY: number
  camPos: number[]
  target: number[]
  fov: number
}

const finite = (...v: unknown[]) => v.every(x => typeof x === 'number' && Number.isFinite(x))
const vec3 = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && finite(...v)

export function encodeResume(s: ResumeState, now = Date.now()): string {
  const snap: StoredSnap | null = s.snap
    ? {
        mode: s.snap.mode === 'overview' ? 'overview' : 'walk',
        pos: { x: s.snap.pos.x, z: s.snap.pos.z },
        yaw: s.snap.yaw,
        pitch: s.snap.pitch,
        floorY: s.snap.floorY,
        camPos: s.snap.camPos.toArray(),
        target: s.snap.target.toArray(),
        fov: s.snap.fov,
      }
    : null
  return JSON.stringify({ v: 1, at: now, started: s.started, panel: s.panel, snap })
}

export function decodeResume(raw: string | null, now = Date.now()): ResumeState | null {
  if (!raw) return null
  let o: Record<string, unknown>
  try {
    o = JSON.parse(raw)
  } catch {
    return null
  }
  if (!o || typeof o !== 'object' || o.v !== 1 || !finite(o.at)) return null
  const age = now - (o.at as number)
  if (age < 0 || age > MAX_AGE) return null
  let snap: ExplorerSnapshot | null = null
  const s = o.snap as StoredSnap | null
  if (
    s &&
    (s.mode === 'walk' || s.mode === 'overview') &&
    s.pos &&
    finite(s.pos.x, s.pos.z, s.yaw, s.pitch, s.floorY, s.fov) &&
    vec3(s.camPos) &&
    vec3(s.target)
  ) {
    snap = {
      mode: s.mode,
      pos: { x: s.pos.x, z: s.pos.z },
      yaw: s.yaw,
      pitch: s.pitch,
      floorY: s.floorY,
      camPos: new THREE.Vector3().fromArray(s.camPos),
      target: new THREE.Vector3().fromArray(s.target),
      fov: s.fov,
    }
  }
  return { started: o.started === true, panel: o.panel === true, snap }
}

export function saveResume(s: ResumeState): void {
  try {
    sessionStorage.setItem(RESUME_KEY, encodeResume(s))
  } catch {
    /* 無法保存時，重新整理後就從開始畫面開始 */
  }
}

/** 讀取並刪除（只還原一次） */
export function takeResume(): ResumeState | null {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY)
    sessionStorage.removeItem(RESUME_KEY)
    return decodeResume(raw)
  } catch {
    return null
  }
}

/** 重新載入；網址的 ?lang= 會蓋過剛選的語言，先拿掉 */
export function reloadWithoutLangParam(): void {
  const url = new URL(window.location.href)
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang')
    window.location.replace(url.href)
  } else {
    window.location.reload()
  }
}
