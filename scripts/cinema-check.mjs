// 電影導覽（自動導覽）端對端檢查——即時 3D 播放方式（網址 ?tour=live）：需先 `pnpm build`。
// 啟動 → 黑邊／隱藏一般介面 → 配樂播放與開關 → 逐鏡截圖 → 退出回原本模式（步行、俯瞰）→ 片尾自動退出。
// 舊影片網址的即時 3D 相容檢查另見 scripts/video-tour-check.mjs。
// 截圖輸出到 ./shots/cine-*.png（CINE_SHOTS=0 可略過逐鏡截圖）。
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const port = 4800 + Math.floor(Math.random() * 400)
const base = `http://127.0.0.1:${port}/`
const url = `${base}?tour=live`
const out = process.env.SHOTS_DIR ?? 'shots'
const wantShots = process.env.CINE_SHOTS !== '0'
const only = process.env.CINE_ONLY ? process.env.CINE_ONLY.split(',') : null
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
// 軟體繪圖很慢：只做功能檢查 15 分鐘、含逐鏡截圖 2 小時
const guard = setTimeout(() => fail('timed out'), wantShots ? 7_200_000 : 900_000)
function cleanup() {
  clearTimeout(guard)
  try {
    server.kill('SIGTERM')
  } catch {}
}
async function fail(msg) {
  console.error(`cinema: FAIL — ${msg}`)
  await browser?.close().catch(() => {})
  cleanup()
  process.exit(1)
}
function check(cond, msg) {
  if (!cond) throw new Error(msg)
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
const dbg = page => page.evaluate(() => window.__campus.cinema.debug())
const waitPhase = (page, phase, timeout = 180_000) =>
  page.waitForFunction(p => window.__campus.cinema.phase === p, phase, { timeout, polling: 100 })
const visible = (page, sel) =>
  page.evaluate(s => {
    const el = document.querySelector(s)
    if (!el) return false
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05
  }, sel)

try {
  await waitForServer()
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const VW = Number(process.env.CINE_W ?? 1280)
  const VH = Number(process.env.CINE_H ?? 720)
  const context = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url)
  await page.waitForSelector('body.is-ready .start.is-open', { timeout: 60_000 })
  await page.waitForTimeout(600)

  console.log('1. 從開始卡進入自動導覽')
  await page.click('[data-start="tour"]')
  await page.waitForTimeout(400)
  let d = await dbg(page)
  check(d.phase === 'play', `導覽開始（phase=${d.phase}）`)
  check(await page.evaluate(() => document.body.classList.contains('is-cine')), 'body.is-cine')
  check(await page.evaluate(() => getComputedStyle(document.getElementById('ui')).display === 'none'), '一般介面（HUD、小地圖、地標索引）隱藏')
  check(await page.evaluate(() => getComputedStyle(document.getElementById('labels')).display === 'none'), '建築標籤隱藏')
  check(await page.evaluate(() => window.__campus.explorer.mode === 'tour'), 'explorer.mode = tour')
  // 無頭瀏覽器軟體繪圖每幀可能要數秒：輪詢到黑邊動畫結束
  await page
    .waitForFunction(() => Math.abs(document.querySelector('.cine-top').getBoundingClientRect().top) < 1, null, { timeout: 40_000, polling: 250 })
    .catch(() => {})
  const bars = await page.evaluate(() => [...document.querySelectorAll('.cine-bar')].map(b => b.getBoundingClientRect()).map(r => ({ top: r.top, bottom: r.bottom, h: r.height })))
  check(bars.length === 2 && Math.abs(bars[0].top) < 1 && Math.abs(bars[1].bottom - VH) < 1 && bars[0].h > 40, `上下電影黑邊已滑入（${JSON.stringify(bars.map(b => [Math.round(b.top), Math.round(b.bottom)]))}）`)
  const exitBox = await page.locator('[data-cine-exit]').boundingBox()
  check(exitBox && exitBox.x < 60 && exitBox.y < bars[0].h, `左上「退出導覽」(${exitBox?.x.toFixed(0)}, ${exitBox?.y.toFixed(0)})`)
  check((await page.textContent('[data-cine-exit]')).trim() === '退出導覽', '按鈕文字為「退出導覽」')
  check(await page.evaluate(() => window.__campus.world.scene.children.some(Boolean)), 'scene ok')
  d = await dbg(page)
  check(d.grade, '電影調色濾鏡已啟用')
  // 無頭瀏覽器的音訊可能需要時間載入
  await page.waitForFunction(() => window.__campus.cinema.debug().audioPaused === false, null, { timeout: 15_000 }).catch(() => {})
  d = await dbg(page)
  check(d.audioPaused === false, `配樂播放中（${d.audioTime?.toFixed(2)} s）`)
  await page.evaluate(() => {
    window.__campus.cinema.hold = true
    window.__campus.cinema.seek(4)
  })
  await page
    .waitForFunction(() => Number(getComputedStyle(document.querySelector('.cine-title')).opacity) > 0.5, null, { timeout: 120_000, polling: 250 })
    .catch(() => {})
  check(await visible(page, '.cine-title'), '片頭字卡顯示')
  await page.evaluate(() => (window.__campus.cinema.hold = false))

  console.log('  右上齒輪設定：配樂、幀率、畫質')
  const gearBox = await page.locator('[data-cine-settings]').boundingBox()
  check(gearBox && gearBox.x + gearBox.width > VW - 80 && gearBox.y < bars[0].h, `右上齒輪（${gearBox?.x.toFixed(0)}, ${gearBox?.y.toFixed(0)}）`)
  await page.click('[data-cine-settings]', { timeout: 120_000 })
  await page.waitForSelector('.setp:not([hidden])', { timeout: 30_000 })
  const panelBox = await page.evaluate(() => {
    const r = document.querySelector('.setp').getBoundingClientRect()
    return [r.left, r.top, r.right, r.bottom]
  })
  check(panelBox[0] >= 0 && panelBox[1] >= 0 && panelBox[2] <= VW && panelBox[3] <= VH, `設定面板在畫面內（${panelBox.map(Math.round).join(', ')}）`)
  const panelText = await page.textContent('.setp')
  check(['導覽配樂', '幀率', '畫質', '120', '4K'].every(w => panelText.includes(w)), '面板有導覽配樂、幀率（最高 120）、畫質（最高 4K）')
  check((await page.getAttribute('[data-cine-settings]', 'aria-expanded')) === 'true', '齒輪 aria-expanded=true')
  await page.screenshot({ path: `${out}/settings-cine.png`, timeout: 240_000 })
  await page.click('[data-set-music]')
  d = await dbg(page)
  check(!d.music && (await page.getAttribute('[data-set-music]', 'aria-checked')) === 'false' && (await page.textContent('[data-set-music]')).includes('關'), '配樂可關閉')
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('shucampus.render')).music === false), '配樂設定已記住（localStorage）')
  await page.click('[data-set-music]')
  d = await dbg(page)
  check(d.music && (await page.getAttribute('[data-set-music]', 'aria-checked')) === 'true', '配樂可再打開')
  await page.click('[data-set-fps="30"]')
  let rs = await page.evaluate(() => window.__campus.renderStats())
  check(rs.fpsCap === 30 && (await page.getAttribute('[data-set-fps="30"]', 'aria-pressed')) === 'true', '幀率上限可改 30')
  await page.click('[data-set-fps="120"]')
  rs = await page.evaluate(() => window.__campus.renderStats())
  check(rs.fpsCap === 120, '幀率上限可改 120')
  await page.click('[data-set-quality="2160"]')
  rs = await page.evaluate(() => window.__campus.renderStats())
  const want4k = rs.maxDim >= 3840 ? [3840, 2160] : null
  check(want4k ? Math.abs(rs.w - 3840) <= 2 && Math.abs(rs.h - 2160) <= 2 : rs.w <= rs.maxDim, `4K 繪圖緩衝 ${rs.w}×${rs.h}（像素比 ${rs.ratio.toFixed(2)}、陰影 ${rs.shadow}）`)
  check(rs.shadow === 4096 || rs.maxDim < 4096, '4K 時陰影貼圖 4096')
  // 至少真的用 4K 畫完一幀（狀態列在畫完後才更新）
  await page.waitForFunction(() => document.querySelector('[data-setp-stat]').textContent.includes('3840×2160'), null, { timeout: 240_000, polling: 500 })
  check(true, `4K 畫面可算圖（${(await page.textContent('[data-setp-stat]')).trim()}）`)
  await page.click('[data-set-quality="auto"]', { timeout: 240_000 })
  rs = await page.evaluate(() => window.__campus.renderStats())
  check(rs.w === VW && rs.h === VH && rs.shadow === 2048, `回到自動畫質（${rs.w}×${rs.h}、陰影 ${rs.shadow}）`)
  await page.keyboard.press('Escape')
  await page.waitForSelector('.setp[hidden]', { state: 'attached', timeout: 30_000 })
  d = await dbg(page)
  check(d.phase === 'play', 'Esc 只關閉設定面板，導覽繼續')

  if (wantShots) {
    console.log('2. 逐鏡截圖')
    const shots = await page.evaluate(() => window.__campus.cinemaShots ?? null)
    const list = shots ?? []
    await page.evaluate(() => (window.__campus.cinema.hold = true))
    for (const s of list) {
      if (only && !only.includes(s.id)) continue
      const fr = (process.env.CINE_FRAMES ?? '0.5').split(',').map(Number)
      // 每個角度各截一張（同一地點有多個角度時，檔名加 a1、a2…）
      const spans = s.angles?.length ? s.angles : [[s.t0, s.t1]]
      for (const [ai, [a0, a1]] of spans.entries()) {
        for (const f of fr) {
          const t = a0 + (a1 - a0) * f
          await page.evaluate(tt => window.__campus.cinema.seek(tt), t)
          await page.waitForTimeout(1200)
          const tag = spans.length > 1 ? `-a${ai + 1}` : ''
          const name = `${out}/cine-${String(list.indexOf(s)).padStart(2, '0')}-${s.id}${tag}-${Math.round(f * 100)}.png`
          await page.screenshot({ path: name, timeout: 240_000 })
        }
      }
      console.log(`  shot ${s.id}`)
    }
    // 片頭與片尾字卡
    await page.evaluate(() => window.__campus.cinema.seek(4))
    await page.waitForTimeout(1900)
    await page.screenshot({ path: `${out}/cine-title.png`, timeout: 240_000 })
    await page.evaluate(() => window.__campus.cinema.seek(160))
    await page.waitForTimeout(1900)
    await page.screenshot({ path: `${out}/cine-end.png`, timeout: 240_000 })
    await page.evaluate(() => (window.__campus.cinema.hold = false))
  }

  console.log('3. 退出導覽 → 回到步行（原位置）')
  await page.click('[data-cine-exit]')
  await waitPhase(page, 'idle')
  let s = await page.evaluate(() => {
    const { explorer } = window.__campus
    return { mode: explorer.mode, x: explorer.pos.x, z: explorer.pos.z, fov: explorer.camera.fov }
  })
  check(s.mode === 'walk' && Math.hypot(s.x + 242.64, s.z - 95.08) < 1.5, `回到步行，位置不變（${s.x.toFixed(1)}, ${s.z.toFixed(1)}）`)
  check(Math.abs(s.fov - 70) < 0.5, `視角 FOV 還原（${s.fov.toFixed(1)}）`)
  check(!(await page.evaluate(() => document.body.classList.contains('is-cine'))), '一般介面恢復')
  check(await visible(page, '.modes'), '模式按鈕可見')
  d = await dbg(page)
  check(d.audioPaused === true, '配樂停止')
  check(await page.evaluate(() => window.__campus.world.scene.getObjectByProperty('type', 'Group') !== undefined), 'scene ok')
  await page.screenshot({ path: `${out}/cine-after-walk.png`, timeout: 240_000 })

  console.log('  一般介面模式列的齒輪')
  check(await visible(page, '[data-settings]'), '模式列有齒輪')
  await page.click('[data-settings]')
  await page.waitForSelector('.setp:not([hidden])', { timeout: 30_000 })
  const st2 = await page.evaluate(() => ({
    q: document.querySelector('[data-set-quality="auto"]').getAttribute('aria-pressed'),
    f: document.querySelector('[data-set-fps="120"]').getAttribute('aria-pressed'),
    r: (r => [r.left, r.top, r.right, r.bottom])(document.querySelector('.setp').getBoundingClientRect()),
    bg: getComputedStyle(document.querySelector('.setp')).backgroundColor,
  }))
  check(st2.q === 'true' && st2.f === 'true', '同一份設定（自動畫質、120 FPS）')
  check(st2.r[0] >= 0 && st2.r[1] >= 0 && st2.r[2] <= VW && st2.r[3] <= VH, `面板在畫面內（${st2.r.map(Math.round).join(', ')}）`)
  await page.screenshot({ path: `${out}/settings-walk.png`, timeout: 240_000 })
  const brand = await page.locator('.brand').boundingBox()
  await page.mouse.click(brand.x + brand.width / 2, brand.y + brand.height / 2)
  await page.waitForSelector('.setp[hidden]', { state: 'attached', timeout: 30_000 })
  check(true, '點面板外關閉')

  console.log('4. 俯瞰中進入、Esc 退出 → 回到俯瞰原鏡頭')
  await page.click('[data-mode="overview"]')
  // 等俯瞰的飛入動畫結束再記下鏡頭（軟體繪圖很慢，固定等待不一定夠）
  const flyT0 = Date.now()
  await page.waitForFunction(() => window.__campus.explorer.fly === null, null, { timeout: 240_000, polling: 500 }).catch(async e => {
    const f = await page.evaluate(() => ({ fly: JSON.stringify(window.__campus.explorer.fly), stats: window.__campus.renderStats() }))
    throw new Error(`俯瞰飛入動畫 ${Math.round((Date.now() - flyT0) / 1000)} s 未結束：${JSON.stringify(f).slice(0, 400)}（${e.message}）`)
  })
  console.log(`  （俯瞰飛入動畫 ${Math.round((Date.now() - flyT0) / 1000)} s 結束）`)
  await page.waitForTimeout(300)
  const before = await page.evaluate(() => {
    const { explorer } = window.__campus
    return { mode: explorer.mode, p: explorer.camera.position.toArray(), t: explorer.orbit.target.toArray() }
  })
  check(before.mode === 'overview', '已在俯瞰')
  await page.keyboard.press('Digit3')
  await page.waitForTimeout(500)
  check((await dbg(page)).phase === 'play', '按 3 進入導覽')
  await page.keyboard.press('KeyW')
  await page.keyboard.press('Space')
  check((await dbg(page)).phase === 'play' && (await page.evaluate(() => window.__campus.explorer.mode)) === 'tour', '導覽中方向鍵／空白鍵不會中斷導覽')
  await page.keyboard.press('Escape')
  await waitPhase(page, 'idle')
  const after = await page.evaluate(() => {
    const { explorer } = window.__campus
    return { mode: explorer.mode, p: explorer.camera.position.toArray(), t: explorer.orbit.target.toArray() }
  })
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  check(after.mode === 'overview' && dist(after.p, before.p) < 3 && dist(after.t, before.t) < 3, `Esc 退出回到俯瞰原鏡頭（差 ${dist(after.p, before.p).toFixed(2)} m）`)

  // 俯瞰飛入動畫還沒結束就進入導覽：退出後應回到飛行終點（完整的俯瞰鏡頭），不是飛行途中的畫面
  await page.click('[data-mode="walk"]')
  await page.waitForFunction(() => window.__campus.explorer.mode === 'walk', null, { timeout: 120_000 })
  await page.waitForTimeout(400)
  await page.click('[data-mode="overview"]')
  const flyEnd = await page.evaluate(() => {
    const f = window.__campus.explorer.fly
    return f ? { p: f.toPos.toArray(), t: f.toTarget.toArray() } : null
  })
  await page.keyboard.press('Digit3')
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
  await waitPhase(page, 'idle')
  const afterFly = await page.evaluate(() => {
    const { explorer } = window.__campus
    return { mode: explorer.mode, p: explorer.camera.position.toArray(), t: explorer.orbit.target.toArray() }
  })
  if (flyEnd) check(afterFly.mode === 'overview' && dist(afterFly.p, flyEnd.p) < 3 && dist(afterFly.t, flyEnd.t) < 3, `飛入途中進入導覽，退出回到完整俯瞰鏡頭（差 ${dist(afterFly.p, flyEnd.p).toFixed(2)} m）`)
  else console.log('  skip — 飛入動畫已結束，略過飛行途中檢查')

  console.log('5. 片尾自動退出')
  await page.click('[data-mode="walk"]')
  await page.waitForTimeout(400)
  await page.click('[data-mode="tour"]')
  await page.waitForTimeout(300)
  await page.evaluate(() => window.__campus.cinema.seek(168.9))
  await waitPhase(page, 'idle', 40_000)
  s = await page.evaluate(() => window.__campus.explorer.mode)
  check(s === 'walk', '片尾結束後自動回到步行')

  check(errors.length === 0, `no console errors${errors.length ? ': ' + errors.join(' | ') : ''}`)
  await browser.close()
  cleanup()
  console.log('cinema: PASS')
  process.exit(0)
} catch (err) {
  await fail(err?.message ?? String(err))
}
