// 介面語言 E2E：需先 pnpm build。
// 檢查 ?lang= 載入、開始畫面與設定面板的語言切換（重新整理後回到原本的模式、位置並重新打開設定面板）、
// 導覽中切換會回到進入導覽前的狀態，並輸出四種語言的截圖到 shots/i18n-*.png。
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4300 + Math.floor(Math.random() * 500)
const base = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('timed out'), 900_000)
function cleanup() {
  clearTimeout(guard)
  try {
    server.kill('SIGTERM')
  } catch {}
}
async function fail(msg) {
  console.error(`i18n: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
let last = null
function check(cond, msg) {
  if (!cond) throw new Error(`${msg}${last ? ` — state ${JSON.stringify(last)}` : ''}`)
  console.log(`  ok — ${msg}`)
}
async function waitForServer() {
  for (let i = 0; i < 60; i += 1) {
    try {
      if ((await fetch(base)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}
const shot = (page, name) => page.screenshot({ path: `${out}/i18n-${name}.png`, timeout: 120_000 })
const ready = page => page.waitForSelector('body.is-ready', { timeout: 180_000 })
const pose = page =>
  page.evaluate(() => {
    const { explorer, cinema } = window.__campus
    const c = explorer.camera.position
    return { mode: explorer.mode, x: explorer.pos.x, z: explorer.pos.z, yaw: explorer.yaw, cam: [c.x, c.y, c.z], cine: cinema.active }
  })
const info = page =>
  page.evaluate(() => ({
    gearVisible: document.querySelector('[data-settings]')?.offsetParent !== null,
    html: document.documentElement.lang,
    title: document.title,
    url: location.href,
    started: document.body.classList.contains('is-running'),
    startOpen: !!document.querySelector('.start.is-open'),
    panelOpen: !document.querySelector('.setp').hidden,
    pressed: document.querySelector('.setp [data-set-lang][aria-pressed="true"]')?.getAttribute('data-set-lang'),
    saved: localStorage.getItem('shu-campus-lang'),
    h1: document.querySelector('.start h1')?.textContent,
    walkBtn: document.querySelector('.modes [data-mode="walk"]')?.textContent,
    setTitle: document.querySelector('.setp-head strong')?.textContent,
  }))
const step = (page, frames, dt = 0.05) =>
  page.evaluate(([n, d]) => {
    const { explorer } = window.__campus
    for (let i = 0; i < n; i++) explorer.update(d)
  }, [frames, dt])
/** 點設定面板的語言，等頁面重新載入完成 */
async function pickLang(page, id) {
  last = null
  await Promise.all([page.waitForEvent('load', { timeout: 180_000 }), page.click(`.setp [data-set-lang="${id}"]`, { noWaitAfter: true, timeout: 120_000 })])
  await ready(page)
  await page.waitForTimeout(600)
}

try {
  await waitForServer()
  const args = ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader']
  browser = await chromium.launch({ args }).catch(() => chromium.launch({ args, channel: 'chrome' }))
  const errors = []
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))

  // 1. 網址 ?lang=en（tour=live：導覽用即時 3D，不等影片）
  await page.goto(`${base}?lang=en&tour=live`, { timeout: 180_000 })
  await ready(page)
  await page.waitForTimeout(800)
  let i = await info(page)
  check(i.html === 'en' && i.h1 === 'Shih Hsin University · Campus Walk' && /Campus Walk/.test(i.title), `?lang=en: <html lang=${i.html}>, start title “${i.h1}”, document title “${i.title}”`)
  check(i.startOpen && (await page.$$('.start-langs [data-start-lang]')).length === 4, 'start screen shows four language buttons')
  await shot(page, 'en-start')

  // 2. 開始畫面切換到日文：仍停在開始畫面
  await Promise.all([page.waitForEvent('load', { timeout: 180_000 }), page.click('.start-langs [data-start-lang="ja"]', { noWaitAfter: true })])
  await ready(page)
  await page.waitForTimeout(600)
  i = last = await info(page)
  check(i.html === 'ja' && i.saved === 'ja' && !/[?&]lang=/.test(i.url) && /tour=live/.test(i.url), `start-screen switch → ja (saved, ?lang removed, other params kept: ${i.url.replace(base, '/')})`)
  check(i.startOpen && !i.started, 'stays on the start screen after switching there')
  await shot(page, 'ja-start')

  // 3. 步行中從齒輪切換到簡體：回到同一位置與朝向，設定面板重新打開
  await page.click('[data-start="walk"]')
  await page.waitForTimeout(800)
  await page.keyboard.down('KeyW')
  await step(page, 50)
  await page.keyboard.up('KeyW')
  await page.evaluate(() => {
    window.__campus.explorer.yaw += 0.7
  })
  // 放開按鍵後角色還會減速滑行幾格：多推進幾格並等真實畫面跑一下，靜止後再記錄
  await step(page, 40)
  await page.waitForTimeout(1500)
  const p1 = await pose(page)
  await page.click('[data-settings]')
  await page.waitForSelector('.setp:not([hidden])')
  await shot(page, 'ja-settings')
  await pickLang(page, 'zh-CN')
  i = last = await info(page)
  let p = await pose(page)
  check(i.html === 'zh-Hans-CN' && i.started && !i.startOpen, `walk → zh-CN: <html lang=${i.html}>, start screen skipped`)
  check(p.mode === 'walk' && Math.hypot(p.x - p1.x, p.z - p1.z) < 0.05 && Math.abs(p.yaw - p1.yaw) < 1e-3, `walk position restored (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) ≈ (${p1.x.toFixed(2)}, ${p1.z.toFixed(2)})`)
  check(i.panelOpen && i.pressed === 'zh-CN' && i.walkBtn === '步行' && i.setTitle === '设置', `settings panel reopened in Simplified Chinese (“${i.setTitle}”, pressed ${i.pressed})`)
  await shot(page, 'zh-CN-settings')

  // 4. 俯瞰中切換到英文：俯瞰相機位置保留
  await page.keyboard.press('Escape')
  await page.click('.modes [data-mode="overview"]')
  await page.waitForTimeout(400)
  await step(page, 60)
  const p2 = await pose(page)
  await page.click('[data-settings]')
  await page.waitForSelector('.setp:not([hidden])')
  await pickLang(page, 'en')
  i = last = await info(page)
  p = await pose(page)
  const camD = Math.hypot(p.cam[0] - p2.cam[0], p.cam[1] - p2.cam[1], p.cam[2] - p2.cam[2])
  check(i.html === 'en' && p.mode === 'overview' && camD < 0.5, `overview → en: mode ${p.mode}, camera moved ${camD.toFixed(2)} m`)
  check(i.walkBtn === 'Walk' && i.panelOpen && i.pressed === 'en', `English UI (mode button “${i.walkBtn}”), settings reopened`)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await shot(page, 'en-overview')

  // 5. 導覽中從導覽齒輪切換到繁中：回到進入導覽前的俯瞰狀態（不保留導覽鏡頭）
  const p3 = await pose(page)
  await page.click('.modes [data-mode="tour"]')
  await page.waitForFunction(() => window.__campus.cinema.active, null, { timeout: 30_000 })
  await page.waitForTimeout(1500)
  // 即時 3D 導覽在軟體繪圖下每格很慢：與 cinema-check 相同放寬到 120 秒
  await page.click('[data-cine-settings]', { timeout: 120_000 })
  await page.waitForSelector('.setp:not([hidden])', { timeout: 120_000 })
  await shot(page, 'en-tour-settings')
  await pickLang(page, 'zh-TW')
  i = last = await info(page)
  p = await pose(page)
  const camT = Math.hypot(p.cam[0] - p3.cam[0], p.cam[1] - p3.cam[1], p.cam[2] - p3.cam[2])
  check(i.html === 'zh-Hant-TW' && i.saved === 'zh-TW' && !p.cine && p.mode === 'overview' && camT < 0.5, `tour → zh-TW: tour closed, back to ${p.mode} (camera ${camT.toFixed(2)} m from pre-tour pose)`)
  check(i.walkBtn === '步行' && i.setTitle === '設定', 'Traditional Chinese UI restored')

  // 6. 再整理一次：只還原一次（回到開始畫面），語言維持繁中
  await page.reload({ timeout: 180_000 })
  await ready(page)
  i = last = await info(page)
  check(i.startOpen && !i.started && i.html === 'zh-Hant-TW', 'a normal reload shows the start screen again (resume state used once)')

  // 7. 手機橫向（觸控）：英文、日文開始畫面與設定面板版面（先關掉桌面頁，軟體繪圖下才不會互搶）
  await ctx.close()
  for (const lang of ['en', 'ja']) {
    const m = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const mp = await m.newPage()
    mp.on('pageerror', e => errors.push(String(e)))
    await mp.goto(`${base}?lang=${lang}&tour=live`, { timeout: 180_000 })
    await ready(mp)
    await mp.waitForTimeout(800)
    const fit = await mp.evaluate(() => {
      const c = document.querySelector('.start-card').getBoundingClientRect()
      const l = document.querySelector('.start-langs').getBoundingClientRect()
      return { cardBottom: c.bottom, langsBottom: l.bottom, vh: innerHeight }
    })
    check(fit.langsBottom <= fit.cardBottom + 1, `mobile ${lang}: language buttons inside the start card (${fit.langsBottom.toFixed(0)} ≤ ${fit.cardBottom.toFixed(0)}, viewport ${fit.vh})`)
    await shot(mp, `${lang}-mobile-start`)
    // 關掉可能出現的全螢幕／橫向提示（按「先不要」）
    await mp.evaluate(() => document.querySelectorAll('[data-fs="later"], [data-fs="ok"], [data-portrait-ok]').forEach(b => b.offsetParent !== null && b.click()))
    await mp.tap('[data-start="walk"]', { timeout: 120_000 })
    await mp.waitForTimeout(800)
    await mp.evaluate(() => document.querySelectorAll('[data-fs="later"], [data-fs="ok"], [data-portrait-ok]').forEach(b => b.offsetParent !== null && b.click()))
    {
      // 各語言文字長度不同：齒輪不被右上「地標」按鈕蓋住、位置標籤不蓋住左上免責字樣、齒輪在模式列可見範圍內
      const L = await mp.evaluate(() => {
        const b = sel => document.querySelector(sel).getBoundingClientRect()
        const g = b('[data-settings]')
        const t = b('#ui > .index-toggle')
        const m = b('#ui > .modes')
        const br = b('#ui > .brand')
        const c = b('#ui > .caption')
        return { gearFree: g.right <= t.left || g.left >= t.right, gearIn: g.right <= m.right + 1, brandFree: br.right <= m.left, capFree: c.top >= br.bottom || c.right <= br.left }
      })
      check(L.gearFree && L.gearIn && L.brandFree && L.capFree, `mobile ${lang}: gear, Landmarks button, brand and caption do not overlap (${JSON.stringify(L)})`)
    }
    await mp.tap('[data-settings]', { timeout: 120_000 })
    await mp.waitForSelector('.setp:not([hidden])', { timeout: 120_000 })
    const ov = await mp.evaluate(() => {
      const r = document.querySelector('.setp').getBoundingClientRect()
      const bs = [...document.querySelectorAll('.setp [data-set-lang]')].map(b => b.scrollWidth - b.clientWidth)
      return { inside: r.left >= 0 && r.right <= innerWidth + 0.5, clip: Math.max(...bs) }
    })
    check(ov.inside && ov.clip <= 1, `mobile ${lang}: settings panel inside the viewport, language labels not clipped`)
    await shot(mp, `${lang}-mobile-settings`)
    await m.close()
  }

  check(errors.length === 0, `no console errors${errors.length ? `: ${errors.slice(0, 5).join(' | ')}` : ''}`)
  await browser.close()
  cleanup()
  console.log('i18n: PASS')
  process.exit(0)
} catch (e) {
  await fail(e?.message ?? String(e))
}
