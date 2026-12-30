import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, FrameLimiter, FramePacer, RefreshMeter, loadSettings, presetCapped, presetRatio, saveSettings, videoVariant } from '../src/campus/renderSettings'

/** 模擬 rAF：螢幕 hz 跑 seconds 秒，回傳實際畫了幾幀 */
function simulate(hz: number, cap: number, seconds = 10, jitter = 0): number {
  const lim = new FrameLimiter()
  let n = 0
  const ticks = Math.round(hz * seconds)
  for (let i = 0; i < ticks; i++) {
    const j = jitter ? (i % 2 ? jitter : -jitter) : 0
    if (lim.tick(1 / hz + j, cap)) n++
  }
  return n / seconds
}

describe('畫質像素比 presetRatio', () => {
  it('自動畫質交給自適應解析度', () => {
    expect(presetRatio('auto', 1920, 1080, 8192)).toBeNull()
  })
  it('16:9 全螢幕剛好等於該解析度', () => {
    expect(presetRatio('2160', 1920, 1080, 8192)).toBeCloseTo(2, 6)
    expect(presetRatio('1080', 1920, 1080, 8192)).toBeCloseTo(1, 6)
    expect(presetRatio('2160', 1280, 720, 8192)).toBeCloseTo(3, 6)
    expect(presetRatio('720', 1920, 1080, 8192)).toBeCloseTo(2 / 3, 6)
  })
  it('其他比例維持相同像素總量', () => {
    const r = presetRatio('2160', 390, 844, 8192)!
    expect(390 * r * 844 * r).toBeCloseTo(3840 * 2160, -2)
  })
  it('長邊不超過顯示卡上限', () => {
    const r = presetRatio('2160', 1280, 720, 2048)!
    expect(1280 * r).toBeLessThanOrEqual(2048 + 1e-6)
    expect(presetCapped('2160', 1280, 720, 2048)).toBe(true)
    expect(presetCapped('2160', 1920, 1080, 8192)).toBe(false)
  })
})

describe('幀率上限 FrameLimiter', () => {
  it('螢幕更新率等於上限時每一幀都畫', () => {
    expect(simulate(60, 60)).toBeCloseTo(60, 0)
    expect(simulate(120, 120)).toBeCloseTo(120, 0)
  })
  it('螢幕較快時平均剛好是上限（144 Hz 上限 120 不會掉到 72）', () => {
    expect(simulate(120, 60)).toBeCloseTo(60, 0)
    expect(simulate(144, 120)).toBeGreaterThan(118)
    expect(simulate(144, 120)).toBeLessThan(122)
    expect(simulate(144, 60)).toBeGreaterThan(59)
    expect(simulate(144, 60)).toBeLessThan(61)
    expect(simulate(60, 30)).toBeCloseTo(30, 0)
    expect(simulate(240, 120)).toBeCloseTo(120, 0)
  })
  it('螢幕比上限慢時照螢幕速度畫', () => {
    expect(simulate(60, 120)).toBeCloseTo(60, 0)
  })
  it('有抖動（±1 ms）時仍穩定', () => {
    expect(simulate(60, 60, 10, 0.001)).toBeCloseTo(60, 0)
    const r = simulate(120, 60, 10, 0.001)
    expect(r).toBeGreaterThan(59)
    expect(r).toBeLessThan(61)
  })
  it('長時間停頓後不會連續補畫', () => {
    const lim = new FrameLimiter()
    expect(lim.tick(2, 60)).toBe(true)
    expect(lim.tick(0.004, 60)).toBe(false)
  })
})

describe('螢幕更新率估算 RefreshMeter', () => {
  it('取中位數並忽略長停頓', () => {
    const m = new RefreshMeter()
    expect(m.hz).toBe(0)
    for (let i = 0; i < 40; i++) m.push(i % 10 === 0 ? 0.5 : 1 / 120)
    expect(m.hz).toBe(120)
    for (let i = 0; i < 60; i++) m.push(1 / 59.94)
    expect(m.hz).toBe(60)
  })
})

/**
 * 模擬主迴圈：螢幕 hz、每次算圖耗時 cost 秒（算圖後下一個 rAF 要等到 vsync 對齊之後），
 * 第 probeAt 次 rAF 時打開設定面板（探測）。回傳 [估算的更新率, 實際畫面 FPS]。
 */
function pace(hz: number, cost: number, cap: number, probeAt = -1, ticks = 400): [number, number] {
  const p = new FramePacer()
  const v = 1 / hz
  let dt = v
  let drawn = 0
  let time = 0
  for (let i = 0; i < ticks; i++) {
    if (i === probeAt) p.probe()
    const draw = p.tick(dt, cap)
    if (draw) drawn++
    dt = draw ? Math.max(1, Math.ceil(cost / v - 1e-9)) * v : v
    time += dt
  }
  return [p.hz, drawn / time]
}

describe('主迴圈節拍 FramePacer', () => {
  it('顯示卡算不過來（60 Hz、每幀 40 ms）時仍回報 60 Hz，而不是 20 Hz', () => {
    const [hz, fps] = pace(60, 0.04, 120, 20)
    expect(hz).toBe(60)
    expect(fps).toBeLessThan(21)
  })
  it('沒有探測、每一幀都畫時不亂猜（回報 0）', () => {
    expect(pace(60, 0.04, 120)[0]).toBe(0)
  })
  it('上限低於螢幕時，空閒幀自然量到真正的更新率', () => {
    expect(pace(144, 0.002, 60)[0]).toBe(144)
    expect(pace(120, 0.004, 30)[0]).toBe(120)
  })
  it('120 Hz 螢幕、4K 每幀 30 ms：回報 120 Hz', () => {
    expect(pace(120, 0.03, 120, 50)[0]).toBe(120)
  })
  it('探測期間不畫，結束後恢復', () => {
    const p = new FramePacer()
    p.probe(3)
    const r = [0, 1, 2, 3, 4].map(() => p.tick(1 / 60, 60))
    expect(r).toEqual([false, false, false, true, true])
  })
})

describe('設定讀寫', () => {
  const mem = () => {
    const d = new Map<string, string>()
    return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => void d.set(k, v) }
  }
  it('沒有設定時用預設值（自動畫質、60 FPS、配樂與 NPC 語音開、導覽使用即時 3D）', () => {
    expect(DEFAULT_SETTINGS).toEqual({ quality: 'auto', fps: 60, landmarkNames: true, music: true, voice: true, tour: 'live' })
    expect(loadSettings(mem())).toEqual(DEFAULT_SETTINGS)
    const old = mem()
    old.setItem('shucampus.render', JSON.stringify({ tour: 'video', quality:'1080' }))
    expect(loadSettings(old)).toMatchObject({tour:'live',quality:'1080'})
    expect(loadSettings(mem(), true)).toEqual({ ...DEFAULT_SETTINGS, fps: 30 })
    expect(loadSettings(undefined)).toEqual(DEFAULT_SETTINGS)
  })
  it('存入後讀回相同值', () => {
    const st = mem()
    saveSettings({ quality: '2160', fps: 120, landmarkNames: false, music: false, voice: false, tour: 'live' }, st)
    expect(loadSettings(st)).toEqual({ quality: '2160', fps: 120, landmarkNames: false, music: false, voice: false, tour: 'live' })
  })
  it('舊存檔仍顯示地標名稱，關閉後改畫質不會重設開關', () => {
    const st = mem()
    st.setItem('shucampus.render', JSON.stringify({ music: false }))
    const old = loadSettings(st, true)
    expect(old.landmarkNames).toBe(true)
    saveSettings({ ...old, landmarkNames: false }, st)
    saveSettings({ ...loadSettings(st, true), quality: '720' }, st)
    expect(loadSettings(st, true)).toMatchObject({ landmarkNames: false, quality: '720', fps: 30, music: false })
  })
  it('地標開關忽略非布林值', () => {
    const st = mem()
    st.setItem('shucampus.render', JSON.stringify({ landmarkNames: 'false' }))
    expect(loadSettings(st).landmarkNames).toBe(true)
  })
  it('損毀或不合法的值退回預設', () => {
    const st = mem()
    st.setItem('shucampus.render', '{bad json')
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
    st.setItem('shucampus.render', JSON.stringify({ quality: '8k', fps: 999, music: 'yes', voice: 'yes', tour: 'vr' }))
    expect(loadSettings(st)).toEqual(DEFAULT_SETTINGS)
    st.setItem('shucampus.render', JSON.stringify({ quality: '1440' }))
    expect(loadSettings(st)).toEqual({ ...DEFAULT_SETTINGS, quality: '1440' })
  })
})

describe('導覽影片版本（videoVariant）', () => {
  it('畫質 720p 用 720p 影片；1080p 以上用 1080p 影片', () => {
    expect(videoVariant('720', false, 3840, false)).toBe('sd')
    expect(videoVariant('1080', true, 1280, true)).toBe('hd')
    expect(videoVariant('2160', false, 1920, false)).toBe('hd')
  })
  it('自動：桌機大螢幕用 1080p；觸控裝置、小螢幕或省流量用 720p', () => {
    expect(videoVariant('auto', false, 1920, false)).toBe('hd')
    expect(videoVariant('auto', false, 1366, false)).toBe('sd')
    expect(videoVariant('auto', true, 2778, false)).toBe('sd')
    expect(videoVariant('auto', false, 2560, true)).toBe('sd')
  })
})
