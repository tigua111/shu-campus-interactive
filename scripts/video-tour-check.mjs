// 電影導覽（自動導覽）端對端檢查——影片播放方式（預設）：需先 `pnpm build`，且 public/tour/ 有導覽影片。
// 打開網站就在背景預先下載影片 → 下載中就開始導覽：中止預先下載、改邊下載邊播放（3D 停止繪製）
// → 影片不疊字幕 → 設定面板（配樂＝影片聲音、切換即時 3D 再切回）→ 退出回原位、背景續傳到下載完成
// → 再次導覽直接播放本機影片（不再經網路）→ 片尾自動退出 → 影片載入失敗、或伺服器一直沒有回應時，自動改為即時 3D。
// 即時 3D 播放方式見 scripts/cinema-check.mjs。
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
const port = 4800 + Math.floor(Math.random() * 400)
const url = `http://127.0.0.1:${port}/`
const out = process.env.SHOTS_DIR ?? 'shots'
mkdirSync(out, { recursive: true })
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
let browser
const guard = setTimeout(() => fail('timed out'), 1_500_000)
function cleanup() {
  clearTimeout(guard)
  try {
    server.kill('SIGTERM')
  } catch {}
}
async function fail(msg) {
  console.error(`video-tour: FAIL — ${msg}`)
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
      if ((await fetch(url)).ok) return
    } catch {}
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server did not start')
}
const dbg = page => page.evaluate(() => window.__campus.cinema.debug())
// 在主迴圈更新之後的同一幀取樣（軟體繪圖時幀率很低，幀與幀之間時間軸不會動）
const dbgFrame = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => r(window.__campus.cinema.debug()))))
const waitPhase = (page, phase, timeout = 120_000) =>
  page.waitForFunction(p => window.__campus.cinema.phase === p, phase, { timeout, polling: 100 })
const until = (page, fn, arg, timeout = 120_000) => page.waitForFunction(fn, arg, { timeout, polling: 200 })
// 截圖只供人工檢視：CPU 忙時可能逾時，不影響檢查結果
// 截圖期間暫停時間軸（hold），以免截圖很慢時影片已播完、導覽自動結束
const shot = async (page, name) => {
  await page.evaluate(() => (window.__campus.cinema.hold = true))
  try {
    await page.screenshot({ path: `${out}/${name}.png`, timeout: 90_000 })
  } catch (e) {
    console.log(`  （略過截圖 ${name}：${String(e?.message ?? e).split('\n')[0]}）`)
  }
  await page.evaluate(() => (window.__campus.cinema.hold = false))
}
const opacity = (page, sel) => page.evaluate(s => Number(getComputedStyle(document.querySelector(s)).opacity), sel)

async function openPage(context, errors) {
  const page = await context.newPage()
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`))
  await page.goto(url)
  await page.waitForSelector('body.is-ready .start.is-open', { timeout: 120_000 })
  await page.waitForTimeout(500)
  return page
}

try {
  await waitForServer()
  browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  // 影片網址後面有版本參數（?v=…），用正規式比對
  const TOUR_MP4 = /\/tour\/tour-(720|1080)\.mp4(\?|$)/
  // 模擬較慢的網路：影片請求先卡住不回應，直到步驟 1 檢查完才放行，確保「預先下載還沒完成就按下自動導覽」可以重現
  const net = { hold: true, reqs: 0, waiters: [] }
  const release = () => {
    net.hold = false
    for (const f of net.waiters.splice(0)) f()
  }
  await context.route(TOUR_MP4, async r => {
    net.reqs++
    if (net.hold) await new Promise(res => net.waiters.push(res))
    await r.continue().catch(() => {}) // 已被中止的請求（預先下載）會失敗，忽略
  })
  const errors = []
  const page = await openPage(context, errors)
  const canPlay = await page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'))
  check(canPlay !== '', `瀏覽器可播放 H.264／AAC（canPlayType=${canPlay}）`)

  console.log('0. 打開網站、場景載入完成後，不用按任何按鈕就在背景預先下載導覽影片')
  await until(page, () => window.__campus.cinema.preload.state === 'loading', undefined, 60_000)
  const pre0 = await page.evaluate(() => window.__campus.cinema.preload.info())
  check(pre0.state === 'loading' && /\/tour\/tour-(720|1080)\.mp4\?v=[0-9a-f]{12}$/.test(pre0.url) && pre0.total > 1e7, `開始預先下載 ${pre0.url.replace(url, '')}（${(pre0.total / 1048576).toFixed(1)} MB）`)
  check(net.reqs === 1, `已發出影片請求（${net.reqs} 個）`)

  console.log('1. 預先下載還沒完成就從開始卡進入自動導覽 → 中止預先下載、改邊下載邊播放影片')
  await page.click('[data-start="tour"]', { timeout: 120_000 })
  await waitPhase(page, 'play')
  const pre1 = await page.evaluate(() => window.__campus.cinema.preload.state)
  check(pre1 === 'idle', `預先下載已中止（${pre1}），不和播放互搶頻寬`)
  check((await page.evaluate(() => window.__campus.cinema.videoLocal)) === false, '這次是邊下載邊播放（不是本機影片）')
  release()
  // 從開始卡進入：退出後要回到步行；導覽中 explorer.pos（玩家位置）不會被鏡頭改動，可當作原位置
  const snapBefore = await page.evaluate(() => {
    const e = window.__campus.explorer
    return { mode: 'walk', x: e.pos.x, z: e.pos.z }
  })
  let d = await dbg(page)
  check(d.source === 'video', `播放方式為影片（${d.source}）`)
  check(/\/tour\/tour-(720|1080)\.mp4\?v=[0-9a-f]{12}$/.test(d.video?.src ?? ''), `影片來源（含版本）${(d.video?.src ?? '').replace(url, '')}`)
  await until(page, () => {
    const v = window.__campus.cinema.debug().video
    return v && v.on && !v.paused && v.time > 2
  })
  d = await dbg(page)
  check(d.grade === false, '影片模式不建立電影濾鏡')
  check(await page.evaluate(() => document.body.classList.contains('is-cine')), '進入導覽狀態（is-cine）')
  check((await opacity(page, '.cine-video')) > 0.99, '影片畫面已顯示')
  check((await opacity(page, '.cine-top')) > 0.5 && (await opacity(page, '[data-cine-exit]')) > 0.5, '黑邊與「退出導覽」疊在影片上')
  const lf0 = d.liveFrames
  const vt0 = d.video.time
  await page.waitForTimeout(3000)
  d = await dbgFrame(page)
  check(d.liveFrames === lf0, `影片播放中 3D 沒有繪製（liveFrames ${lf0} → ${d.liveFrames}）`)
  check(d.video.time - vt0 > 2, `影片持續播放（${vt0.toFixed(1)} → ${d.video.time.toFixed(1)} s）`)
  check(Math.abs(d.t - d.video.time) < 0.5, `時間軸跟著影片時間（t=${d.t.toFixed(2)}、影片 ${d.video.time.toFixed(2)}）`)
  await shot(page, 'video-tour-play')

  console.log('2. 跳至商店街，影片不疊加字幕')
  const capT = await page.evaluate(() => {
    const s = window.__campus.cinemaShots.find(s => s.id === 'shops')
    return s.t0 + 4
  })
  await page.evaluate(t => window.__campus.cinema.seek(t), capT)
  await until(page, t => Math.abs(window.__campus.cinema.debug().video.time - t) < 2 && !document.querySelector('.cine').classList.contains('cap-on'), capT)
  d = await dbgFrame(page)
  check(Math.abs(d.t - capT) < 2, `跳到 ${capT.toFixed(1)} s 後時間軸 t=${d.t.toFixed(1)}`)
  const capTitle = await page.evaluate(() => document.querySelector('.cine-cap-title').textContent)
  check(!capTitle && d.shot === 'shops', '商店街畫面無字幕')
  await shot(page, 'video-tour-shops')

  console.log('3. 設定面板：影片狀態、配樂開關＝影片聲音')
  await page.click('[data-cine-settings]', { timeout: 120_000 })
  await until(page, () => !document.querySelector('.setp').hidden && document.querySelector('[data-setp-stat]').textContent.includes('導覽影片'))
  const stat = await page.evaluate(() => document.querySelector('[data-setp-stat]').textContent)
  check(stat.includes('導覽影片'), `狀態列：${stat}`)
  check(await page.evaluate(() => document.querySelector('[data-set-tour="video"]').getAttribute('aria-pressed') === 'true'), '「導覽播放：影片」為選取狀態')
  const muted0 = (await dbg(page)).video.muted
  await page.click('[data-set-music]', { timeout: 120_000 })
  check((await dbg(page)).video.muted === !muted0, `配樂開關切換影片靜音（${muted0} → ${!muted0}）`)
  await page.click('[data-set-music]', { timeout: 120_000 })
  check((await dbg(page)).video.muted === muted0, '配樂開關切回')
  await shot(page, 'video-tour-settings')

  console.log('4. 導覽中切換「即時 3D」再切回「影片」，從同一秒接續')
  const tSw = (await dbg(page)).t
  await page.click('[data-set-tour="live"]', { timeout: 120_000 })
  d = await dbg(page)
  check(d.source === 'live', '切換為即時 3D')
  const lf1 = d.liveFrames
  await until(page, n => window.__campus.cinema.debug().liveFrames > n + 2, lf1, 120_000)
  d = await dbgFrame(page)
  check(d.video.paused, '影片已暫停')
  check(Math.abs(d.t - tSw) < 15, `即時 3D 從 ${tSw.toFixed(1)} s 附近接續（t=${d.t.toFixed(1)}）`)
  const tBack = d.t
  await page.click('[data-set-tour="video"]', { timeout: 120_000 })
  await until(page, () => {
    const x = window.__campus.cinema.debug()
    return x.source === 'video' && x.video.on && !x.video.paused
  })
  d = await dbgFrame(page)
  // 點擊本身在忙碌的電腦上可能要好幾秒，這段時間即時 3D 仍在前進：影片要從「切換那一刻」接續，
  // 所以檢查影片沒有從頭播（不早於點擊前的時間），且與同一幀的時間軸一致
  check(d.video.time >= tBack - 2 && Math.abs(d.video.time - d.t) < 1.5, `切回影片從切換那一刻接續（點擊前 ${tBack.toFixed(1)} s、影片 ${d.video.time.toFixed(1)} s、時間軸 ${d.t.toFixed(1)} s）`)
  await page.keyboard.press('Escape') // 關閉設定面板
  await page.waitForTimeout(300)

  console.log('5. 退出導覽 → 回到步行原位置、影片停止')
  await page.click('[data-cine-exit]', { timeout: 120_000 })
  await waitPhase(page, 'idle')
  const after = await page.evaluate(() => {
    const e = window.__campus.explorer
    return { mode: e.mode, x: e.pos.x, z: e.pos.z, cine: document.body.classList.contains('is-cine') }
  })
  d = await dbg(page)
  check(after.mode === snapBefore.mode && Math.hypot(after.x - snapBefore.x, after.z - snapBefore.z) < 0.05, `回到 ${after.mode} 原位置`)
  check(!after.cine && d.video.paused && !d.video.on, '離開導覽狀態、影片暫停並隱藏')
  await until(page, () => window.__campus.cinema.preload.state === 'done', undefined, 180_000)
  const pre5 = await page.evaluate(() => window.__campus.cinema.preload.info())
  check(pre5.loaded === pre5.total, `退出後在背景續傳，預先下載完成（${(pre5.loaded / 1048576).toFixed(1)} MB）`)
  await page.click('[data-settings]', { timeout: 120_000 })
  await until(page, () => (document.querySelector('[data-setp-note]')?.textContent ?? '').includes('已下載完成'))
  check(true, '設定面板提示「導覽影片已下載完成」')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  const reqsBefore6 = net.reqs

  console.log('6. 再次導覽並跳到片尾 → 自動退出')
  await page.click('[data-mode="tour"]', { timeout: 120_000 })
  await waitPhase(page, 'play')
  await until(page, () => {
    const v = window.__campus.cinema.debug().video
    return v && v.on && !v.paused
  })
  check((await dbg(page)).video.time < 10, '重新導覽從頭播放')
  d = await dbg(page)
  check((d.video?.src ?? '').startsWith('blob:') && (await page.evaluate(() => window.__campus.cinema.videoLocal)), `播放已預先下載的本機影片（${(d.video?.src ?? '').slice(0, 20)}…）`)
  check(net.reqs === reqsBefore6, `播放時沒有再從網路下載影片（請求數 ${reqsBefore6} → ${net.reqs}）`)
  await page.evaluate(() => window.__campus.cinema.seek(166))
  await waitPhase(page, 'idle', 90_000)
  check((await page.evaluate(() => window.__campus.explorer.mode)) === 'walk', '片尾自動退出回步行')
  const pageErrs = errors.filter(e => !/favicon/.test(e))
  check(pageErrs.length === 0, `沒有頁面錯誤${pageErrs.length ? '：' + pageErrs.slice(0, 3).join(' | ') : ''}`)
  await page.close()

  console.log('7. 影片無法載入（預先下載與播放都失敗）→ 自動改為即時 3D')
  const errs2 = []
  await context.unrouteAll({ behavior: 'ignoreErrors' })
  await context.route(TOUR_MP4, r => r.abort('failed'))
  const p2 = await openPage(context, errs2)
  await p2.click('[data-start="tour"]', { timeout: 120_000 })
  await waitPhase(p2, 'play')
  await until(p2, () => {
    const x = window.__campus.cinema.debug()
    return x.source === 'live' && x.fellBack
  })
  d = await dbg(p2)
  check(d.source === 'live' && d.fellBack, '影片載入失敗後改為即時 3D')
  await until(p2, n => window.__campus.cinema.debug().liveFrames > n + 2, d.liveFrames, 120_000)
  check(true, '即時 3D 持續繪製')
  await p2.click('[data-cine-settings]', { timeout: 120_000 })
  await until(p2, () => document.querySelector('[data-setp-note]').textContent.includes('無法播放'))
  check(true, '設定面板提示「導覽影片無法播放，已改為即時 3D」')
  await p2.keyboard.press('Escape')
  await p2.click('[data-cine-exit]', { timeout: 120_000 })
  await waitPhase(p2, 'idle')
  check((await p2.evaluate(() => window.__campus.explorer.mode)) === 'walk', '退出後回到步行')
  const errs2b = errs2.filter(e => !/favicon|ERR_FAILED|net::|tour-(720|1080)\.mp4|Failed to load resource/.test(e))
  check(errs2b.length === 0, `沒有其他頁面錯誤${errs2b.length ? '：' + errs2b.slice(0, 3).join(' | ') : ''}`)
  await p2.close()

  console.log('8. 伺服器沒有回應影片（瀏覽器不回報錯誤）→ 開場後 15 秒改為即時 3D')
  const ctx3 = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 })
  await ctx3.route(TOUR_MP4, () => {
    /* 不回應：模擬伺服器卡住 */
  })
  const errs3 = []
  const p3 = await openPage(ctx3, errs3)
  await p3.click('[data-start="tour"]', { timeout: 120_000 })
  await waitPhase(p3, 'play')
  const w0 = Date.now()
  await until(p3, () => {
    const x = window.__campus.cinema.debug()
    return x.source === 'live' && x.fellBack
  }, undefined, 180_000)
  const waited = (Date.now() - w0) / 1000
  check(waited >= 10, `等待第一格畫面約 15 秒才改為即時 3D（實際 ${waited.toFixed(1)} s）`)
  check(await p3.evaluate(() => !document.querySelector('video.cine-video')?.getAttribute('src')), '改為即時 3D 後停止影片下載')
  d = await dbg(p3)
  await until(p3, n => window.__campus.cinema.debug().liveFrames > n + 2, d.liveFrames, 120_000)
  check(true, '即時 3D 持續繪製')
  await p3.click('[data-cine-exit]', { timeout: 120_000 })
  await waitPhase(p3, 'idle')
  check((await p3.evaluate(() => window.__campus.explorer.mode)) === 'walk', '退出後回到步行')
  const errs3b = errs3.filter(e => !/favicon|ERR_FAILED|ERR_ABORTED|net::|tour-(720|1080)\.mp4|Failed to load resource/.test(e))
  check(errs3b.length === 0, `沒有其他頁面錯誤${errs3b.length ? '：' + errs3b.slice(0, 3).join(' | ') : ''}`)
  await ctx3.unrouteAll({ behavior: 'ignoreErrors' })

  await browser.close()
  cleanup()
  console.log('video-tour: PASS')
  process.exit(0)
} catch (err) {
  await fail(err?.message ?? String(err))
}
