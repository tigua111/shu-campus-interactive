// 部署後自我檢查：node scripts/deploy-check.mjs <網站網址> [截圖資料夾]
//
//   node scripts/deploy-check.mjs https://campus3d.example.edu.tw/
//   IGNORE_HTTPS_ERRORS=1 node scripts/deploy-check.mjs https://測試主機/campus3d/   （自簽憑證的測試機）
//
// 第一次使用前需要：pnpm install、pnpm exec playwright install chromium
// 檢查項目：
//   1. HTTP：首頁、程式、樣式、字型、圖示、version.json 的狀態碼、MIME 類型、快取、壓縮與安全標頭；
//      網址少了結尾斜線時是否自動導向；自動導覽影片（tour/*.mp4）的 MIME 類型與分段下載（Range）。
//   2. 瀏覽器：開啟網站、按「開始」進入步行模式，記錄 JavaScript 錯誤、內容安全政策（CSP）違規、
//      對其他網站的連線，並截圖。
// 結果：FAIL 代表網站無法正常使用；WARN 代表可以使用但建議調整伺服器設定。
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const arg = process.argv[2]
if (!arg || !/^https?:\/\//.test(arg)) {
  console.error('用法：node scripts/deploy-check.mjs <網站網址，例如 https://campus3d.example.edu.tw/> [截圖資料夾]')
  process.exit(2)
}
const base = new URL(arg.replace(/[^/]*\.html?$/i, '').replace(/\/?$/, '/'))
const outDir = process.argv[3] || 'shots/deploy-check'
const insecure = process.env.IGNORE_HTTPS_ERRORS === '1'
if (insecure) process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

const results = []
const report = (level, item, detail = '') => {
  results.push({ level, item, detail })
  console.log(`${level.padEnd(4)}  ${item}${detail ? ` — ${detail}` : ''}`)
}

async function head(url, opts = {}) {
  const res = await fetch(url, { redirect: 'manual', headers: { 'Accept-Encoding': 'gzip, br', ...(opts.headers || {}) } })
  const body = opts.body ? await res.text() : (await res.arrayBuffer(), '')
  return { status: res.status, h: res.headers, body }
}

const EXPECT_TYPE = { html: 'text/html', js: 'javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png', json: 'application/json' }

try {
  // ── 1. HTTP 檢查 ──
  const index = await head(base, { body: true })
  if (index.status !== 200) {
    report('FAIL', '首頁', `HTTP ${index.status}（${base}）`)
    throw new Error('stop')
  }
  report('OK', '首頁', `HTTP 200，${index.h.get('content-type')}`)
  const sec = {
    'x-content-type-options': 'X-Content-Type-Options',
    'content-security-policy': 'Content-Security-Policy',
    'referrer-policy': 'Referrer-Policy',
  }
  for (const [k, name] of Object.entries(sec)) {
    if (index.h.get(k)) report('OK', `安全標頭 ${name}`, index.h.get(k).slice(0, 90))
    else report('WARN', `安全標頭 ${name}`, '未設定（建議加上，見 deploy/ 範例）')
  }
  const cc = index.h.get('cache-control') || ''
  if (/no-cache|max-age=0|no-store/.test(cc)) report('OK', '首頁快取', cc)
  else report('WARN', '首頁快取', `${cc || '未設定'}（建議 no-cache，更新版本後訪客才會立即拿到新版）`)

  const refs = new Set()
  for (const m of index.body.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) refs.add(m[1])
  refs.add('./version.json')
  for (const ref of refs) {
    const url = new URL(ref, base)
    const r = await head(url)
    const ext = url.pathname.split('.').pop()
    const type = r.h.get('content-type') || ''
    if (r.status !== 200) {
      report(ref === './version.json' ? 'WARN' : 'FAIL', ref, `HTTP ${r.status}`)
      continue
    }
    const want = EXPECT_TYPE[ext]
    if (want && !type.includes(want)) report(ext === 'js' || ext === 'css' ? 'FAIL' : 'WARN', ref, `MIME 類型為「${type || '未設定'}」，應為 ${want}`)
    const enc = r.h.get('content-encoding') || ''
    const cache = r.h.get('cache-control') || r.h.get('expires') || '未設定'
    const note = `${type}；快取 ${cache}${enc ? `；壓縮 ${enc}` : ''}`
    if ((ext === 'js' || ext === 'css') && !enc) report('WARN', ref, `${note}（未壓縮，建議開啟 gzip／br）`)
    else report('OK', ref, note)
  }
  const ver = await fetch(new URL('./version.json', base)).then(r => (r.ok ? r.json() : null)).catch(() => null)
  if (ver) report('OK', '版本', `${ver.name} ${ver.version}（原始碼 ${ver.commit}，建置 ${ver.builtAt}）`)

  // 自動導覽影片：要能邊下載邊播、可跳轉 → 伺服器須回 video/mp4 並支援 Range（HTTP 206）
  for (const name of ['tour-1080.mp4', 'tour-720.mp4']) {
    const ref = `./tour/${name}`
    const url = new URL(ref, base)
    const res = await fetch(url, { headers: { Range: 'bytes=0-1023' } }).catch(() => null)
    if (!res) {
      report('WARN', ref, '無法連線（自動導覽會改用即時 3D 播放）')
      continue
    }
    await res.arrayBuffer().catch(() => {})
    const type = res.headers.get('content-type') || ''
    if (res.status === 404) report('WARN', ref, '找不到檔案（自動導覽會改用即時 3D 播放；請確認 tour/ 資料夾有一併上傳）')
    else if (res.status === 206) {
      const total = (res.headers.get('content-range') || '').split('/')[1]
      const size = total && total !== '*' ? `${(Number(total) / 1024 / 1024).toFixed(1)} MB` : '大小未知'
      if (!type.includes('video/mp4')) report('WARN', ref, `MIME 類型為「${type || '未設定'}」，應為 video/mp4（部分瀏覽器會無法播放）`)
      else report('OK', ref, `${type}；支援分段下載（Range）；${size}`)
    } else if (res.status === 200) report('WARN', ref, `${type}；伺服器不支援分段下載（Range），影片要整個下載完才能跳轉，iPhone 可能無法播放`)
    else report('WARN', ref, `HTTP ${res.status}`)
  }

  if (base.pathname !== '/') {
    const noSlash = new URL(base)
    noSlash.pathname = base.pathname.replace(/\/$/, '')
    const r = await head(noSlash)
    const loc = r.h.get('location') || ''
    if (r.status >= 300 && r.status < 400 && /\/$/.test(new URL(loc, noSlash).pathname)) report('OK', '結尾斜線導向', `${noSlash.pathname} → ${new URL(loc, noSlash).pathname}`)
    else report('WARN', '結尾斜線導向', `${noSlash.pathname} 回應 HTTP ${r.status}（網址少了結尾斜線時應導向 ${base.pathname}）`)
  }

  // ── 2. 瀏覽器檢查 ──
  mkdirSync(outDir, { recursive: true })
  const args = ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader']
  const browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }))
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ignoreHTTPSErrors: insecure })
  await ctx.addInitScript(() => {
    window.__cspViolations = []
    document.addEventListener('securitypolicyviolation', e =>
      window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI || ''} ${e.sourceFile || ''}:${e.lineNumber || ''}`.trim()),
    )
  })
  const page = await ctx.newPage()
  const errors = []
  const external = new Set()
  page.on('pageerror', e => errors.push(`頁面錯誤：${e.message}`))
  page.on('console', m => m.type() === 'error' && errors.push(`console：${m.text()}`))
  page.on('requestfailed', r => errors.push(`載入失敗：${r.url()}（${r.failure()?.errorText}）`))
  page.on('request', r => {
    const u = new URL(r.url())
    if (/^https?:$/.test(u.protocol) && u.origin !== base.origin) external.add(u.origin)
  })
  const t0 = Date.now()
  await page.goto(base.href, { waitUntil: 'load', timeout: 120_000 })
  await page.waitForSelector('body.is-ready .start.is-open', { timeout: 180_000 })
  report('OK', '3D 場景載入', `${((Date.now() - t0) / 1000).toFixed(1)} 秒（無頭瀏覽器軟體繪圖，實機通常更快）`)
  await page.click('[data-start="walk"]')
  await page.waitForTimeout(3000)
  const state = await page.evaluate(() => ({ mode: window.__campus?.explorer?.mode, title: document.title }))
  if (state.mode === 'walk') report('OK', '開始導覽', `步行模式（頁面標題「${state.title}」）`)
  else report('FAIL', '開始導覽', `模式為 ${state.mode}`)
  await page.screenshot({ path: `${outDir}/deploy-check.png`, timeout: 120_000 })
  const csp = await page.evaluate(() => window.__cspViolations)
  if (csp.length) report('FAIL', '內容安全政策（CSP）', `${csp.length} 次違規：${[...new Set(csp)].slice(0, 5).join('；')}`)
  else report('OK', '內容安全政策（CSP）', '沒有違規')
  if (external.size) report('WARN', '對外連線', [...external].join('、'))
  else report('OK', '對外連線', '沒有連到其他網站（所有檔案都由本站提供）')
  if (errors.length) report('FAIL', 'JavaScript 錯誤', `${errors.length} 筆：${errors.slice(0, 5).join('；')}`)
  else report('OK', 'JavaScript 錯誤', '沒有')
  await browser.close()
  console.log(`截圖：${outDir}/deploy-check.png`)
} catch (e) {
  if (e.message !== 'stop') report('FAIL', '檢查中斷', e.message)
}
const fail = results.filter(r => r.level === 'FAIL').length
const warn = results.filter(r => r.level === 'WARN').length
console.log(`\n結果：${fail ? `FAIL ${fail} 項` : '通過'}${warn ? `，WARN ${warn} 項` : ''}`)
process.exit(fail ? 1 : 0)
