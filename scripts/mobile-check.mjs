// 手機兼容 E2E：直向建議橫向 → 旋轉 → 全螢幕 → 橫向版面（不重疊、不超出）→ 警衛對話 → 說明；
// 另測 iPhone（無網頁全螢幕 API）的「加入主畫面」說明，以及桌機不顯示手機提示。
// 用法：pnpm build && node scripts/mobile-check.mjs（截圖輸出 shots/mobile）
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium, devices } from 'playwright'

const port = 5600 + Math.floor(Math.random() * 300)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots/mobile'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
let failed = 0
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${msg}`)
  if (!ok) failed++
}
/** 等所有 CSS 動畫／轉場結束（軟體繪圖下影格很慢，固定等待不夠） */
const settle = page => page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))))
/** 輪詢頁內條件（不推進劇情），最多 ms 毫秒 */
async function poll(page, fn, ms = 20_000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) {
    if (await page.evaluate(fn)) return true
    await page.waitForTimeout(250)
  }
  return false
}
const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
const shot = async (page, name) => {
  await frames(page)
  await page.waitForTimeout(450)
  await frames(page)
  await page.screenshot({ path: `${out}/${name}.png`, timeout: 120_000 })
}
const tick = (page, n, dt = 0.05) =>
  page.evaluate(
    ([n, d]) => {
      const { explorer } = window.__campus
      for (let i = 0; i < n; i++) explorer.update(d)
    },
    [n, dt],
  )
async function until(page, fn, label, rounds = 120) {
  for (let i = 0; i < rounds; i++) {
    if (await page.evaluate(fn)) return true
    await tick(page, 10)
    await page.waitForTimeout(120)
  }
  check(false, `timeout waiting for ${label}`)
  return false
}
/** 目前看得到的 HUD 元件外框 */
const hudRects = page =>
  page.evaluate(() => {
    const vis = el => {
      if (!el) return false
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) return false
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    }
    const pick = {
      brand: '.brand',
      where: '.where',
      modes: '.modes',
      indexToggle: '.index-toggle',
      caption: '.caption.is-open',
      minimap: '.minimap-wrap',
      hint: '.hint.is-open',
      stick: '.touch-stick',
      jump: '.touch-jump',
      index: 'body.index-open .index',
    }
    const res = {}
    for (const [k, sel] of Object.entries(pick)) {
      const el = document.querySelector(sel)
      if (!vis(el)) continue
      const r = el.getBoundingClientRect()
      res[k] = { l: r.left, t: r.top, r: r.right, b: r.bottom }
    }
    return { rects: res, w: innerWidth, h: innerHeight }
  })
function layoutOk(label, { rects, w, h }, allow = []) {
  const names = Object.keys(rects)
  const outside = names.filter(n => {
    const r = rects[n]
    return r.l < -1 || r.t < -1 || r.r > w + 1 || r.b > h + 1
  })
  check(outside.length === 0, `${label}: HUD inside the ${w}×${h} screen${outside.length ? ` (outside: ${outside.join(', ')})` : ''}`)
  const hits = []
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = rects[names[i]]
      const b = rects[names[j]]
      const pair = `${names[i]}/${names[j]}`
      if (allow.includes(pair)) continue
      if (a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) hits.push(pair)
    }
  check(hits.length === 0, `${label}: HUD elements do not overlap (${names.join(', ')})${hits.length ? ` overlaps: ${hits.join(', ')}` : ''}`)
}

try {
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(url)).ok) break
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  browser = await chromium.launch({ args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader'] })

  // ── A. 手機（Android 類，支援全螢幕 API）：直向開啟 ──
  {
    const errors = []
    const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    // 記錄全螢幕請求與切換，失敗時一併印出方便判斷
    await page.addInitScript(() => {
      const log = (window.__fsLog = [])
      const t = () => Math.round(performance.now())
      const orig = Element.prototype.requestFullscreen
      Element.prototype.requestFullscreen = function (...a) {
        log.push(`${t()} request`)
        return orig.apply(this, a).then(
          v => (log.push(`${t()} ok`), v),
          e => (log.push(`${t()} reject ${e}`), Promise.reject(e)),
        )
      }
      document.addEventListener('fullscreenchange', () => log.push(`${t()} change ${!!document.fullscreenElement}`))
      document.addEventListener('click', e => log.push(`${t()} click ${e.target.dataset?.fs ?? e.target.className}`), true)
    })
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => m.type() === 'error' && errors.push(m.text()))
    await page.goto(url)
    await page.waitForSelector('body.is-ready .start.is-open', { timeout: 150_000 })
    const rot = await page.evaluate(() => ({ open: document.querySelector('.rotate')?.classList.contains('is-open'), text: document.querySelector('.rotate')?.textContent ?? '' }))
    check(rot.open && rot.text.includes('建議橫向遊玩'), 'portrait phone: suggests playing in landscape')
    await shot(page, 'a1-portrait-rotate')

    // 轉成橫向：提示自動消失、出現全螢幕詢問
    await page.setViewportSize({ width: 750, height: 342 })
    await page.waitForTimeout(500)
    await settle(page)
    let st = await page.evaluate(() => ({ rotate: window.__campus.mobile.rotateOpen, fs: window.__campus.mobile.fsPromptOpen, text: document.querySelector('.fsprompt')?.textContent ?? '' }))
    check(!st.rotate, 'rotating to landscape hides the rotate suggestion')
    check(st.fs && st.text.includes('進入全螢幕'), 'landscape: offers fullscreen')
    await shot(page, 'a2-landscape-fsprompt')
    await page.tap('[data-fs="go"]')
    await poll(page, () => !!document.fullscreenElement && document.body.classList.contains('is-fullscreen'))
    await settle(page)
    st = await page.evaluate(() => ({ el: !!document.fullscreenElement, cls: document.body.classList.contains('is-fullscreen'), btn: document.querySelector('[data-fullscreen]')?.textContent, fs: window.__campus.mobile.fsPromptOpen }))
    check(st.el && st.cls && !st.fs, 'tapping 進入全螢幕 enters fullscreen and closes the prompt')
    check(st.btn === '離開全螢幕', `mode bar button switches to 離開全螢幕 (${st.btn})`)
    const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, cw: document.querySelector('#game').clientWidth, ch: document.querySelector('#game').clientHeight }))
    check(Math.abs(vp.cw - vp.w) <= 1 && Math.abs(vp.ch - vp.h) <= 1, `canvas fills the fullscreen viewport (${vp.cw}×${vp.ch} / ${vp.w}×${vp.h})`)

    // 橫向開始卡片：不需捲動、完整在畫面內
    const card = await page.evaluate(() => {
      const c = document.querySelector('.start-card')
      const r = c.getBoundingClientRect()
      const keys = getComputedStyle(document.querySelector('.keys-touch')).display
      return { t: r.top, b: r.bottom, h: innerHeight, sh: c.scrollHeight, ch: c.clientHeight, keys }
    })
    check(card.t >= 0 && card.b <= card.h && card.sh <= card.ch + 2, `landscape start card fits without scrolling (${Math.round(card.b - card.t)} px tall, scroll ${card.sh}/${card.ch})`)
    check(card.keys !== 'none', 'touch devices see touch controls in the start card')
    await shot(page, 'a3-landscape-start')

    await page.tap('[data-start="walk"]')
    await page.waitForTimeout(900)
    await frames(page)
    layoutOk('landscape walk', await hudRects(page))
    await shot(page, 'a4-landscape-walk')
    // 「跳」按鈕：點一下要起跳、落地後回到地面
    await page.tap('.touch-jump')
    const jumped = await page.evaluate(() => {
      const { explorer } = window.__campus
      let air = false
      let peak = 0
      const f0 = explorer.debugState().floor
      for (let i = 0; i < 60; i++) {
        explorer.update(0.02)
        const d = explorer.debugState()
        air ||= d.air
        peak = Math.max(peak, d.feet - f0)
      }
      return { air, peak, landed: !explorer.debugState().air }
    })
    check(jumped.air && jumped.peak > 0.8 && jumped.landed, `tapping 跳 jumps (peak ${jumped.peak.toFixed(2)} m) and lands`)

    await page.tap('[data-toggle-index]')
    await page.waitForTimeout(500)
    await settle(page)
    layoutOk('landscape landmark list', await hudRects(page), ['index/minimap'])
    await shot(page, 'a5-landscape-index')
    await page.tap('[data-toggle-index]')
    await page.waitForTimeout(400)

    // 觸控搖桿往前走：確認移動正常
    const z0 = await page.evaluate(() => window.__campus.explorer.pos.z)
    await page.evaluate(() => window.__campus.explorer.setTouchMove(0, 1))
    await tick(page, 40)
    await page.evaluate(() => window.__campus.explorer.setTouchMove(0, 0))
    const z1 = await page.evaluate(() => window.__campus.explorer.pos.z)
    check(Math.abs(z1 - z0) > 1, `touch joystick moves the walker (Δz ${(z1 - z0).toFixed(1)})`)
    // 說明視窗在橫向可捲動且不超出
    await page.tap('[data-open="help"]')
    await page.waitForTimeout(400)
    await settle(page)
    const m = await page.evaluate(() => {
      const r = document.querySelector('[data-modal="help"] .modal-card').getBoundingClientRect()
      return { t: r.top, b: r.bottom, h: innerHeight, txt: document.querySelector('[data-modal="help"]').textContent }
    })
    check(m.t >= 0 && m.b <= m.h, 'help modal fits the landscape screen')
    check(m.txt.includes('加入主畫面'), 'help explains fullscreen / add to home screen')
    await shot(page, 'a7-landscape-help')
    await page.tap('[data-modal="help"] [data-close]')
    // 切到其他 App 被系統強制離開全螢幕：回來時問「回到全螢幕？」，點一下恢復
    // 模擬切到其他 App 再切回來：先失焦、瀏覽器退出全螢幕，回來時重新取得焦點
    const forceExit = () =>
      page.evaluate(async () => {
        window.dispatchEvent(new Event('blur'))
        await document.exitFullscreen()
        await new Promise(r => setTimeout(r, 300))
        window.dispatchEvent(new Event('focus'))
      })
    await forceExit()
    await poll(page, () => !document.fullscreenElement && window.__campus.mobile.fsPromptOpen, 10_000)
    st = await page.evaluate(() => ({ el: !!document.fullscreenElement, fs: window.__campus.mobile.fsPromptOpen, text: document.querySelector('.fsprompt')?.textContent ?? '' }))
    check(!st.el && st.fs && st.text.includes('回到全螢幕？'), 'fullscreen lost by switching apps: asks 回到全螢幕？ on return')
    await settle(page)
    await shot(page, 'a8-resume-fsprompt')
    await page.tap('[data-fs="go"]')
    // fullscreenElement 先設好，fullscreenchange（更新按鈕文字）要到下一個畫面才發出：一起等
    await poll(page, () => !!document.fullscreenElement && !window.__campus.mobile.fsPromptOpen && document.querySelector('[data-fullscreen]')?.textContent === '離開全螢幕')
    st = await page.evaluate(() => ({ el: !!document.fullscreenElement, fs: window.__campus.mobile.fsPromptOpen, btn: document.querySelector('[data-fullscreen]')?.textContent, log: window.__fsLog.slice(-8).join(' / ') }))
    check(st.el && !st.fs && st.btn === '離開全螢幕', `tapping 回到全螢幕 restores fullscreen${st.el && !st.fs && st.btn === '離開全螢幕' ? '' : ` (el ${st.el}, prompt ${st.fs}, btn ${st.btn}; ${st.log})`}`)
    // 系統返回鍵（沒有切出頁面）離開全螢幕：是使用者自己要的，不再追問
    // 程式離開全螢幕後等 1.2 s 才判斷是不是被強制退出；軟體繪圖滿載時事件會再晚一些，所以輪詢等判斷完成，
    // 期間記錄「回到全螢幕？」有沒有跳出來過
    await page.evaluate(() => {
      window.__fsPromptSeen = false
      window.__fsWatch = setInterval(() => {
        if (window.__campus.mobile.fsPromptOpen) window.__fsPromptSeen = true
      }, 50)
      return document.exitFullscreen()
    })
    await poll(page, () => !document.fullscreenElement && sessionStorage.getItem('shucampus.fsWanted') === null, 15_000).catch(() => {})
    await page.waitForTimeout(500)
    st = await page.evaluate(() => {
      clearInterval(window.__fsWatch)
      return { el: !!document.fullscreenElement, fs: window.__campus.mobile.fsPromptOpen || window.__fsPromptSeen, want: sessionStorage.getItem('shucampus.fsWanted') }
    })
    check(!st.el && !st.fs && st.want === null, `leaving fullscreen with the back key does not ask again${!st.el && !st.fs && st.want === null ? '' : ` (el ${st.el}, prompt ${st.fs}, want ${st.want})`}`)
    // 電影導覽中切出去再回來：詢問卡要蓋在導覽畫面上、點得到，恢復全螢幕後導覽繼續
    await page.tap('[data-fullscreen]')
    await poll(page, () => !!document.fullscreenElement)
    await page.tap('[data-mode="tour"]')
    await poll(page, () => window.__campus.cinema.phase === 'play' && document.body.classList.contains('is-cine'), 90_000)
    await forceExit()
    await poll(page, () => window.__campus.mobile.fsPromptOpen, 10_000)
    st = await page.evaluate(() => {
      const b = document.querySelector('.fsprompt [data-fs="go"]').getBoundingClientRect()
      const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)
      return { fs: window.__campus.mobile.fsPromptOpen, top: !!hit?.closest('[data-fs="go"]'), phase: window.__campus.cinema.phase }
    })
    check(st.fs && st.top && st.phase === 'play', 'during the tour: 回到全螢幕？ shows above the film and is tappable')
    await shot(page, 'a9-resume-in-tour')
    await page.tap('[data-fs="go"]')
    await poll(page, () => !!document.fullscreenElement && !window.__campus.mobile.fsPromptOpen)
    st = await page.evaluate(() => ({ el: !!document.fullscreenElement, phase: window.__campus.cinema.phase }))
    check(st.el && st.phase === 'play', 'during the tour: fullscreen restored and the tour keeps playing')
    await page.tap('[data-cine-exit]')
    await poll(page, () => window.__campus.cinema.phase === 'idle', 120_000)

    // 離開全螢幕、轉回直向
    await page.tap('[data-fullscreen]')
    await poll(page, () => !document.fullscreenElement && document.querySelector('[data-fullscreen]')?.textContent === '全螢幕')
    st = await page.evaluate(() => ({ el: !!document.fullscreenElement, btn: document.querySelector('[data-fullscreen]')?.textContent }))
    check(!st.el && st.btn === '全螢幕', 'mode bar button exits fullscreen')
    await page.setViewportSize({ width: 390, height: 664 })
    await page.waitForTimeout(500)
    st = await page.evaluate(() => ({ rotate: window.__campus.mobile.rotateOpen }))
    check(st.rotate, 'back in portrait without dismissing: rotate suggestion returns')
    await page.tap('[data-portrait-ok]')
    await page.waitForTimeout(300)
    st = await page.evaluate(() => ({ rotate: window.__campus.mobile.rotateOpen, ok: sessionStorage.getItem('shucampus.portraitOk') }))
    check(!st.rotate && st.ok === '1', '「仍要直向遊玩」 dismisses the suggestion for this session')
    await settle(page)
    layoutOk('portrait walk', await hudRects(page))
    await shot(page, 'a8-portrait-walk')
    // 直向：模式列在下方，齒輪面板往上開、完整在畫面內
    await page.tap('[data-settings]')
    await poll(page, () => !document.querySelector('.setp').hidden, 30_000)
    st = await page.evaluate(() => {
      const b = document.querySelector('.setp').getBoundingClientRect()
      const m = document.querySelector('.modes').getBoundingClientRect()
      return { b: [b.left, b.top, b.right, b.bottom], mTop: m.top, w: innerWidth, h: innerHeight }
    })
    check(st.b[0] >= 0 && st.b[1] >= 0 && st.b[2] <= st.w && st.b[3] <= st.mTop + 1, `portrait: settings panel opens above the mode bar (${st.b.map(Math.round).join(', ')})`)
    await shot(page, 'a8b-portrait-settings')
    await page.tap('[data-setp-close]')
    await poll(page, () => document.querySelector('.setp').hidden, 10_000)
    console.log(`render pixel ratio now ${await page.evaluate(() => window.__campus.quality())}`)
    check(errors.length === 0, `phone: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
    await ctx.close()
  }

  // ── B. iPhone Safari：沒有網頁全螢幕 API，改說明「加入主畫面」 ──
  {
    const errors = []
    const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'], deviceScaleFactor: 1 })
    await ctx.addInitScript(() => {
      Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => false, configurable: true })
      Object.defineProperty(Document.prototype, 'webkitFullscreenEnabled', { get: () => false, configurable: true })
      Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true, writable: true })
      Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { value: undefined, configurable: true, writable: true })
    })
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => m.type() === 'error' && errors.push(m.text()))
    await page.goto(url)
    await page.waitForSelector('body.is-ready .start.is-open', { timeout: 150_000 })
    let st = await page.evaluate(() => ({ rotate: window.__campus.mobile.rotateOpen, fs: window.__campus.mobile.fsPromptOpen, text: document.querySelector('.fsprompt')?.textContent ?? '', w: innerWidth, h: innerHeight }))
    check(!st.rotate && st.fs && st.text.includes('加入主畫面'), `iPhone landscape (${st.w}×${st.h}): explains 分享 → 加入主畫面 instead of fullscreen`)
    await shot(page, 'b1-iphone-homescreen')
    await page.tap('[data-fs="ok"]')
    await page.waitForTimeout(300)
    st = await page.evaluate(() => ({ fs: window.__campus.mobile.fsPromptOpen, btn: !document.querySelector('[data-fullscreen]').hidden }))
    check(!st.fs && st.btn, 'iPhone: 知道了 closes it; mode bar still has a 全螢幕 button')
    await page.tap('[data-start="walk"]')
    await page.waitForTimeout(600)
    await page.tap('[data-fullscreen]')
    await page.waitForTimeout(300)
    st = await page.evaluate(() => ({ fs: window.__campus.mobile.fsPromptOpen, text: document.querySelector('.fsprompt')?.textContent ?? '' }))
    check(st.fs && st.text.includes('加入主畫面'), 'iPhone: 全螢幕 button shows the add-to-home-screen steps')
    await page.tap('[data-fs="ok"]')
    layoutOk('iPhone landscape walk', await hudRects(page))
    await shot(page, 'b2-iphone-walk')
    // 電影導覽：黑邊、左上「退出導覽」可點、字幕在畫面內；退出後回到步行與觸控控制
    const before = await page.evaluate(() => ({ x: window.__campus.explorer.pos.x, z: window.__campus.explorer.pos.z }))
    await page.tap('[data-mode="tour"]')
    await poll(page, () => window.__campus.cinema.phase === 'play' && document.body.classList.contains('is-cine'), 90_000)
    await page.evaluate(() => {
      window.__campus.cinema.hold = true
      window.__campus.cinema.seek(64)
    })
    // 黑邊滑入轉場要完全結束（top 為 0）再量；CPU 滿載時轉場的最後一幀會晚到
    await poll(page, () => Math.abs(document.querySelector('.cine-top').getBoundingClientRect().top) < 0.05 && Number(getComputedStyle(document.querySelector('.cine-cap')).opacity) > 0.9, 120_000)
    const cine = await page.evaluate(() => {
      const r = s => document.querySelector(s).getBoundingClientRect()
      const ex = r('[data-cine-exit]')
      const mu = r('[data-cine-settings]')
      const cap = r('.cine-cap')
      const bot = r('.cine-bottom')
      return { w: innerWidth, h: innerHeight, ex: [ex.left, ex.top, ex.width, ex.height], mu: [mu.right, mu.top, mu.width, mu.height], cap: [cap.left, cap.top, cap.right, cap.bottom], bot: bot.top, hud: getComputedStyle(document.getElementById('ui')).display }
    })
    check(cine.hud === 'none', 'iPhone tour: regular HUD hidden')
    check(cine.ex[0] >= 0 && cine.ex[1] >= 0 && cine.ex[0] < 80 && cine.ex[2] >= 40 && cine.ex[3] >= 24, `iPhone tour: 退出導覽 top-left and tappable (${cine.ex.map(Math.round).join(', ')})`)
    check(cine.mu[0] <= cine.w + 0.5 && cine.mu[1] >= -0.5 && cine.mu[2] >= 30 && cine.mu[3] >= 30, `iPhone tour: settings gear inside the screen and tappable (${cine.mu.map(v => v.toFixed(1)).join(', ')})`)
    check(cine.cap[0] >= 0 && cine.cap[1] >= 0 && cine.cap[2] <= cine.w && cine.cap[3] <= cine.bot + 1, `iPhone tour: caption inside the picture (${cine.cap.map(Math.round).join(', ')})`)
    await shot(page, 'b2c-iphone-cinema')
    // 齒輪設定面板：矮的橫向畫面也放得下，可點選幀率與畫質
    await page.tap('[data-cine-settings]')
    await poll(page, () => !document.querySelector('.setp').hidden, 60_000)
    const sp = await page.evaluate(() => {
      const el = document.querySelector('.setp')
      const b = el.getBoundingClientRect()
      const q = document.querySelector('[data-set-quality="2160"]').getBoundingClientRect()
      return { b: [b.left, b.top, b.right, b.bottom], q: [q.width, q.height], scroll: el.scrollHeight - el.clientHeight, w: innerWidth, h: innerHeight }
    })
    check(sp.b[0] >= 0 && sp.b[1] >= 0 && sp.b[2] <= sp.w && sp.b[3] <= sp.h, `iPhone tour: settings panel inside the screen (${sp.b.map(Math.round).join(', ')}; scroll ${sp.scroll})`)
    check(sp.q[0] >= 30 && sp.q[1] >= 22, `iPhone tour: quality buttons tappable (${sp.q.map(Math.round).join('×')})`)
    await shot(page, 'b2d-iphone-settings')
    await page.tap('[data-set-fps="30"]')
    check((await page.evaluate(() => window.__campus.renderStats().fpsCap)) === 30, 'iPhone tour: fps cap can be set to 30')
    await page.tap('[data-set-fps="60"]')
    await page.tap('[data-setp-close]')
    await poll(page, () => document.querySelector('.setp').hidden, 30_000)
    check(await page.evaluate(() => window.__campus.cinema.phase === 'play'), 'iPhone tour: closing the settings panel keeps the tour playing')
    await page.evaluate(() => (window.__campus.cinema.hold = false))
    await page.tap('[data-cine-exit]')
    await poll(page, () => window.__campus.cinema.phase === 'idle', 120_000)
    st = await page.evaluate(() => ({ mode: window.__campus.explorer.mode, x: window.__campus.explorer.pos.x, z: window.__campus.explorer.pos.z, stick: getComputedStyle(document.querySelector('.touch-stick')).display !== 'none', cine: document.body.classList.contains('is-cine') }))
    check(st.mode === 'walk' && !st.cine && st.stick && Math.hypot(st.x - before.x, st.z - before.z) < 1, 'iPhone tour: 退出導覽 returns to walking with touch controls at the same spot')
    check(errors.length === 0, `iPhone: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
    await ctx.close()
  }

  // ── B2. 寬螢幕手機橫向（≥760 px 寬時地標清單預設展開）：「跳」按鈕要移到清單左側、仍可按 ──
  {
    const errors = []
    const base = devices['Pixel 7'] ?? devices['Pixel 5']
    const ctx = await browser.newContext({ ...base, viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    page.on('pageerror', e => errors.push(String(e)))
    page.on('console', m => m.type() === 'error' && errors.push(m.text()))
    await page.goto(url)
    await page.waitForSelector('body.is-ready .start.is-open', { timeout: 150_000 })
    await settle(page)
    await page.evaluate(() => {
      if (window.__campus.mobile.fsPromptOpen) (document.querySelector('[data-fs="later"]') ?? document.querySelector('[data-fs="ok"]'))?.click()
    })
    await page.waitForTimeout(400)
    await page.tap('[data-start="walk"]')
    await page.waitForTimeout(800)
    const st = await page.evaluate(() => {
      const b = document.querySelector('.touch-jump')
      return { open: document.body.classList.contains('index-open'), vis: getComputedStyle(b).visibility, w: innerWidth, h: innerHeight }
    })
    check(st.open && st.vis === 'visible', `wide landscape phone (${st.w}×${st.h}): landmark list open by default and 跳 still visible (${st.vis})`)
    layoutOk('wide landscape walk with landmark list', await hudRects(page))
    await shot(page, 'b3-wide-landscape-walk')
    await page.tap('.touch-jump')
    const j = await page.evaluate(() => {
      const { explorer } = window.__campus
      const f0 = explorer.debugState().floor
      let air = false
      let peak = 0
      for (let i = 0; i < 60; i++) {
        explorer.update(0.02)
        const d = explorer.debugState()
        air ||= d.air
        peak = Math.max(peak, d.feet - f0)
      }
      return { air, peak, landed: !explorer.debugState().air }
    })
    check(j.air && j.peak > 0.8 && j.landed, `wide landscape: tapping 跳 jumps (peak ${j.peak.toFixed(2)} m) and lands`)
    check(errors.length === 0, `wide landscape: no page errors${errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''}`)
    await ctx.close()
  }

  // ── C. 桌機：不顯示手機提示，全螢幕按鈕可用 ──
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } })
    const page = await ctx.newPage()
    await page.goto(url)
    await page.waitForSelector('body.is-ready .start.is-open', { timeout: 150_000 })
    const st = await page.evaluate(() => ({
      rotate: window.__campus.mobile.rotateOpen,
      fs: window.__campus.mobile.fsPromptOpen,
      btn: !document.querySelector('[data-fullscreen]').hidden,
      desk: getComputedStyle(document.querySelector('.keys-desk')).display,
    }))
    check(!st.rotate && !st.fs, 'desktop: no rotate / fullscreen prompts')
    check(st.btn && st.desk !== 'none', 'desktop: 全螢幕 button available, keyboard hints shown')
    await ctx.close()
  }
} catch (e) {
  console.log('FAIL', e)
  failed++
} finally {
  await browser?.close()
  server.kill()
}
console.log(failed ? `mobile-check: ${failed} FAILED` : 'mobile-check: PASS')
process.exit(failed ? 1 : 0)
