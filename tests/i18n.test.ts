import { execFileSync } from 'node:child_process'
import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import KEYS from '../src/i18n/keys.json'
import EN from '../src/i18n/en.json'
import JA from '../src/i18n/ja.json'
import ZH_CN from '../src/i18n/zh-CN.json'
import { LANGS, fill, parseLang } from '../src/i18n'
import { decodeResume, encodeResume } from '../src/i18n/resume'

const DICTS: Record<string, Record<string, string>> = { en: EN, ja: JA, 'zh-CN': ZH_CN }
const PH = /\{\w+\}/g
const TAG = /<\/?[a-zA-Z][^>]*>/g
const placeholders = (s: string) => (s.match(PH) ?? []).sort()
const tags = (s: string) => s.match(TAG) ?? []

describe('介面翻譯字典（src/i18n/*.json）', () => {
  it('keys.json 與原始碼中的 t()/tk() 一致（改了文字要執行 pnpm i18n）', () => {
    expect(() => execFileSync('node', ['scripts/i18n-extract.mjs', '--check'], { stdio: 'pipe' })).not.toThrow()
  })
  for (const [lang, dict] of Object.entries(DICTS)) {
    it(`${lang}：每個字串都有翻譯，沒有多餘項目`, () => {
      const missing = KEYS.filter(k => typeof dict[k] !== 'string' || !dict[k].trim())
      const extra = Object.keys(dict).filter(k => !KEYS.includes(k))
      expect(missing).toEqual([])
      expect(extra).toEqual([])
    })
    it(`${lang}：保留 {參數} 與 HTML 標籤`, () => {
      const bad = KEYS.filter(k => JSON.stringify(placeholders(k)) !== JSON.stringify(placeholders(dict[k])) || JSON.stringify(tags(k)) !== JSON.stringify(tags(dict[k])))
      expect(bad).toEqual([])
    })
  }
  it('各語系保留遊戲專名「世新GTA1」', () => {
    expect(KEYS).toContain('世新GTA1')
    for (const dict of Object.values(DICTS)) expect(dict['世新GTA1']).toBe('世新GTA1')
  })
  it('英文與日文不殘留未翻譯的繁體中文（專名除外）', () => {
    // 允許在譯文中保留的原文（遊戲名、實體招牌、刊物名）
    const allow = /世新GTA1|舍我樓|新聞人電子報|新聞人/g
    const han = /[\u4e00-\u9fff]/
    const leftEn = KEYS.filter(k => han.test(EN[k as keyof typeof EN].replace(allow, '')))
    expect(leftEn).toEqual([])
    // 日文本來就用漢字：只檢查沒有整段照抄原文（短的建築代號、名稱可相同）
    const same = KEYS.filter(k => k.replace(PH, '').length > 12 && JA[k as keyof typeof JA] === k)
    expect(same).toEqual([])
  })
  it('簡體字典沒有殘留常見繁體字', () => {
    const trad = /[們這個樓學與從點開關機體畫導覽說設]/
    expect(KEYS.filter(k => trad.test(ZH_CN[k as keyof typeof ZH_CN]))).toEqual([])
  })
})

describe('語言解析與參數', () => {
  it('四種語言', () => {
    expect(LANGS.map(l => l.id)).toEqual(['zh-TW', 'zh-CN', 'en', 'ja'])
  })
  it('網址 ?lang= 接受常見寫法', () => {
    expect(parseLang('en')).toBe('en')
    expect(parseLang('EN-us')).toBe('en')
    expect(parseLang('ja')).toBe('ja')
    expect(parseLang('jp')).toBe('ja')
    expect(parseLang('zh-CN')).toBe('zh-CN')
    expect(parseLang('zh-Hans')).toBe('zh-CN')
    expect(parseLang('zh-TW')).toBe('zh-TW')
    expect(parseLang('zh-hant')).toBe('zh-TW')
    expect(parseLang('fr')).toBeNull()
    expect(parseLang('')).toBeNull()
    expect(parseLang(null)).toBeNull()
  })
  it('fill 套入參數，未提供的參數原樣保留', () => {
    expect(fill('已調整 {n} 個物件', { n: 3 })).toBe('已調整 3 個物件')
    expect(fill('{a} 與 {b}', { a: 'x' })).toBe('x 與 {b}')
  })
})

describe('依存檔語言翻譯（模擬瀏覽器 localStorage）', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.resetModules()
  })
  const load = async (saved: string, search = '') => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem: () => saved, setItem: () => {} })
    vi.stubGlobal('location', { search })
    return import('../src/i18n')
  }
  it('英文：翻譯、插值、查不到顯示原文', async () => {
    const m = await load('en')
    expect(m.lang).toBe('en')
    expect(m.t('設定')).toBe('Settings')
    expect(m.t('目前 {w}×{h}・{fps} FPS', { w: 1280, h: 720, fps: 60 })).toBe(EN['目前 {w}×{h}・{fps} FPS'].replace('{w}', '1280').replace('{h}', '720').replace('{fps}', '60'))
    expect(m.t('字典裡沒有的字串')).toBe('字典裡沒有的字串')
  })
  it('網址 ?lang= 優先於存檔', async () => {
    const m = await load('en', '?lang=ja')
    expect(m.lang).toBe('ja')
    expect(m.t('設定')).toBe(JA['設定'])
  })
  it('存檔是無效值時用繁體中文', async () => {
    const m = await load('klingon')
    expect(m.lang).toBe('zh-TW')
    expect(m.t('設定')).toBe('設定')
  })
})

describe('切換語言後還原位置（src/i18n/resume.ts）', () => {
  const snap = {
    mode: 'overview' as const,
    pos: { x: 12.5, z: -40 },
    yaw: 1.2,
    pitch: -0.3,
    floorY: 18.4,
    camPos: new THREE.Vector3(1, 200, 3),
    target: new THREE.Vector3(4, 5, 6),
    fov: 50,
  }
  it('編碼後解碼得到相同的模式與視角', () => {
    const r = decodeResume(encodeResume({ started: true, panel: true, snap }, 1000), 2000)!
    expect(r.started).toBe(true)
    expect(r.panel).toBe(true)
    expect(r.snap!.mode).toBe('overview')
    expect(r.snap!.pos).toEqual(snap.pos)
    expect(r.snap!.camPos.toArray()).toEqual([1, 200, 3])
    expect(r.snap!.target.toArray()).toEqual([4, 5, 6])
    expect(r.snap!.fov).toBe(50)
  })
  it('導覽模式的視角存成步行', () => {
    const r = decodeResume(encodeResume({ started: true, panel: false, snap: { ...snap, mode: 'tour' } }, 0), 1)!
    expect(r.snap!.mode).toBe('walk')
  })
  it('過期、格式錯誤或數值異常時不還原', () => {
    expect(decodeResume(encodeResume({ started: true, panel: true, snap }, 0), 10 * 60 * 1000)).toBeNull()
    expect(decodeResume('not json')).toBeNull()
    expect(decodeResume(null)).toBeNull()
    const broken = JSON.parse(encodeResume({ started: true, panel: true, snap }, 0))
    broken.snap.yaw = 'x'
    const r = decodeResume(JSON.stringify(broken), 1)!
    expect(r.started).toBe(true)
    expect(r.snap).toBeNull()
  })
})
