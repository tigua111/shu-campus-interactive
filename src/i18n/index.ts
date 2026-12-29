/**
 * 介面語言（繁體中文／简体中文／English／日本語）。
 *
 * - 原文（繁體中文）就是翻譯的 key：程式裡寫 t('繁體中文原文')，其他語言從 src/i18n/*.json 查表，查不到就顯示原文。
 * - 語言在載入時決定一次（網址 ?lang= → 本機記住的選擇 → 繁體中文）；切換語言會重新整理頁面，
 *   所以模組頂層的資料（地標名稱等）也可以直接呼叫 t()。
 * - 參數寫成 {名稱}：t('目前 {w}×{h}・{fps} FPS', { w, h, fps })。含 HTML 標籤的字串整段當 key，譯文保留同樣的標籤。
 * - tk('原文') 只標記「這段要翻譯」，原樣回傳；用在必須保留原文的資料（例如導覽鏡頭表的字幕會算進影片指紋），
 *   在顯示的地方再 t(值)。
 * - 新增或修改文字後執行 pnpm i18n 列出缺少的翻譯（scripts/i18n-extract.mjs），單元測試會檢查三份字典是否齊全。
 * - 場景裡的招牌、看板、路牌等「實體文字」照實際校園保留繁體中文，不翻譯。
 */
import en from './en.json'
import ja from './ja.json'
import zhCN from './zh-CN.json'

export type Lang = 'zh-TW' | 'zh-CN' | 'en' | 'ja'

export const LANGS: readonly { id: Lang; label: string; html: string }[] = [
  { id: 'zh-TW', label: '繁體中文', html: 'zh-Hant-TW' },
  { id: 'zh-CN', label: '简体中文', html: 'zh-Hans-CN' },
  { id: 'en', label: 'English', html: 'en' },
  { id: 'ja', label: '日本語', html: 'ja' },
]

export const LANG_KEY = 'shu-campus-lang'
const DICTS: Record<Exclude<Lang, 'zh-TW'>, Record<string, string>> = { en, ja, 'zh-CN': zhCN }

const isLang = (v: unknown): v is Lang => typeof v === 'string' && LANGS.some(l => l.id === v)

/** 網址 ?lang=en（也接受 zh-tw、zh-hans、jp 等寫法） */
export function parseLang(v: string | null | undefined): Lang | null {
  if (!v) return null
  const s = v.trim().toLowerCase()
  if (s === 'zh-tw' || s === 'zh-hant' || s === 'tw' || s === 'zh') return 'zh-TW'
  if (s === 'zh-cn' || s === 'zh-hans' || s === 'cn' || s === 'sc') return 'zh-CN'
  if (s === 'en' || s.startsWith('en-')) return 'en'
  if (s === 'ja' || s === 'jp' || s.startsWith('ja-')) return 'ja'
  return null
}

function detect(): Lang {
  try {
    const q = parseLang(new URLSearchParams(globalThis.location?.search ?? '').get('lang'))
    if (q) return q
  } catch {
    /* 非瀏覽器環境 */
  }
  try {
    const saved = globalThis.localStorage?.getItem(LANG_KEY)
    if (isLang(saved)) return saved
  } catch {
    /* 隱私模式等無法讀取 localStorage */
  }
  return 'zh-TW'
}

/** 目前語言（載入時決定，切換需重新整理） */
export const lang: Lang = detect()
const dict: Record<string, string> | undefined = lang === 'zh-TW' ? undefined : DICTS[lang]

/** 套入 {參數} */
export function fill(s: string, params?: Record<string, string | number>): string {
  if (!params) return s
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m))
}

/** 翻譯：原文（繁體中文）→ 目前語言；查不到就回原文 */
export function t(src: string, params?: Record<string, string | number>): string {
  return fill(dict?.[src] ?? src, params)
}

/** 只標記要翻譯（供 scripts/i18n-extract.mjs 擷取），原樣回傳 */
export function tk(src: string): string {
  return src
}


/** 記住語言選擇（下一次載入生效） */
export function saveLang(l: Lang): void {
  try {
    globalThis.localStorage?.setItem(LANG_KEY, l)
  } catch {
    /* 無法保存時只影響「下次開啟」 */
  }
}

/** <html lang> 與 document.title 等頁面層級文字 */
export function applyDocumentLang(): void {
  const info = LANGS.find(l => l.id === lang)!
  document.documentElement.lang = info.html
  document.documentElement.dataset.lang = lang
  if (lang === 'zh-TW') return
  // index.html 的標題、描述與畫布說明（scripts/i18n-extract.mjs 也會從 index.html 擷取）
  document.title = t(document.title)
  const desc = document.querySelector<HTMLMetaElement>('meta[name="description"]')
  if (desc) desc.content = t(desc.content)
  const app = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]')
  if (app) app.content = t(app.content)
  const canvas = document.querySelector<HTMLElement>('#game')
  const al = canvas?.getAttribute('aria-label')
  if (canvas && al) canvas.setAttribute('aria-label', t(al))
}
