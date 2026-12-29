// 把「自動導覽」的 3D 畫面逐格錄成網站播放用的影片（public/tour/tour-1080.mp4、tour-720.mp4）：
//
//   pnpm build && node scripts/record-tour.mjs
//
// 網站的自動導覽預設播放這兩支影片（舊電腦也流暢），字幕、片頭片尾字卡、上下黑邊、退出導覽與齒輪
// 仍由網頁疊在影片上（文字清楚、可改字），所以影片裡只有：3D 畫面＋電影調色＋鏡頭間的淡黑，加上配樂。
// 影片時間 = 導覽時間軸時間（src/campus/cinema.ts），改了鏡頭、場景或配樂後要重新錄製。
// 壓縮完成後會更新 src/campus/tourVideo.json（影片版本雜湊＋錄製時的鏡頭表指紋 TIMELINE_KEY），
// 要一起 commit；網站依它決定影片網址的版本（?v=），鏡頭表改過而沒重錄時自動改用即時 3D。
//
// 做法：開啟建置好的網站（vite preview），以「即時 3D」方式進入導覽後暫停時間軸，逐格跳到 t = n / FPS 秒、
// 手動觸發一次畫面更新再截圖，所以不受電腦快慢影響，每一格都與時間軸精準對齊。
// 濾鏡的顆粒（雜訊）在影片中關閉：雜訊幾乎無法壓縮，會讓檔案大好幾倍。
// 開場第 0–1 秒（網站上是目前畫面淡到全黑）在影片中直接用黑畫面。
// 沒有 GPU 的電腦上（軟體繪圖），1080p 每格約 5–6 秒，3 個瀏覽器同時跑全片約 2–2.5 小時。
//
// 環境變數：
//   REC_W / REC_H     畫面大小，預設 1920×1080
//   REC_FPS           每秒格數，預設 24（電影格率）
//   REC_JOBS          同時開幾個瀏覽器渲染，預設 3（軟體繪圖很吃 CPU）
//   REC_FROM/REC_TO   只錄某一段（秒），測試用；有設定時只輸出 preview.mp4、不合成配樂
//   REC_WORK          暫存資料夾（各段中間檔），預設 /tmp/record-tour
//   REC_ENCODE_ONLY=1 不重新渲染，直接用 REC_WORK 裡已錄好的中間檔重新壓縮（調整畫質／檔案大小用）
//   REC_MUSIC         配樂檔，預設 src/assets/tour-theme.mp3（可改用音質較高的原始檔）
//   REC_CRF_1080 / REC_CRF_720  x264 CRF（越小越清晰、檔案越大），預設 27 / 26
//   REC_OUT           輸出資料夾，預設 public/tour
//   REC_MANIFEST      影片資訊檔，預設 src/campus/tourVideo.json
//   REC_MANIFEST_ONLY=1 只依 REC_OUT 裡的影片與 REC_WORK 裡記下的指紋重寫影片資訊檔
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const W = Number(process.env.REC_W ?? 1920)
const H = Number(process.env.REC_H ?? 1080)
const FPS = Number(process.env.REC_FPS ?? 24)
const JOBS = Math.max(1, Number(process.env.REC_JOBS ?? 3))
const TOTAL = 169.5 // 與 src/campus/cinema.ts 的 CINE_TOTAL 一致
const LEAD = 1 // 開場黑畫面（秒），與 cinema.ts 的 INTRO_DARK 一致
const partial = process.env.REC_FROM !== undefined || process.env.REC_TO !== undefined
const FROM = Number(process.env.REC_FROM ?? LEAD)
const TO = Number(process.env.REC_TO ?? TOTAL)
const work = resolve(process.env.REC_WORK ?? '/tmp/record-tour')
const outDir = resolve(process.env.REC_OUT ?? 'public/tour')
const music = resolve(process.env.REC_MUSIC ?? 'src/assets/tour-theme.mp3')
const manifestOnly = process.env.REC_MANIFEST_ONLY === '1'
const encodeOnly = manifestOnly || process.env.REC_ENCODE_ONLY === '1'
const manifestPath = resolve(process.env.REC_MANIFEST ?? 'src/campus/tourVideo.json')
const keyFile = join(work, 'timeline-key.txt')

if (!encodeOnly && !existsSync('dist/index.html')) {
  console.error('找不到 dist/：請先執行 pnpm build')
  process.exit(1)
}
if (!encodeOnly) {
  rmSync(work, { recursive: true, force: true })
  mkdirSync(work, { recursive: true })
}
mkdirSync(outDir, { recursive: true })

const port = 5200 + Math.floor(Math.random() * 400)
const url = `http://127.0.0.1:${port}/?tour=live`
const browsers = []
let server = null
const cleanup = () => {
  for (const b of browsers) b.close().catch(() => {})
  server?.kill('SIGTERM')
}
process.on('SIGINT', () => {
  cleanup()
  process.exit(130)
})

async function waitServer() {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(url)).ok) return
    } catch {
      /* 還沒啟動 */
    }
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('preview server 沒有啟動')
}

/** 一個瀏覽器負責 [n0, n1) 這些影格，輸出成一段中間檔（近乎無損） */
async function renderChunk(id, n0, n1) {
  const browser = await chromium.launch({
    args: ['--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  })
  browsers.push(browser)
  const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage()
  // 進入導覽後由腳本手動觸發畫面更新（__rafManual），避免背景持續渲染拖慢截圖
  await page.addInitScript(() => {
    const native = window.requestAnimationFrame.bind(window)
    let queue = []
    window.__rafManual = false
    window.requestAnimationFrame = cb => (window.__rafManual ? (queue.push(cb), queue.length) : native(cb))
    window.__flushRaf = () => {
      const q = queue
      queue = []
      const now = performance.now()
      for (const f of q) f(now)
    }
  })
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.goto(url)
  await page.waitForSelector('body.is-ready .start.is-open', { timeout: 300_000 })
  // 影片裡只留 3D 畫面與淡黑（黑幕）；字幕、字卡、黑邊與按鈕由網站播放時疊上
  await page.addStyleTag({ content: '.cine-title, .cine-end, .cine-cap, .cine-bar { visibility: hidden !important; }' })
  await page.click('[data-start="tour"]')
  await page.waitForFunction(() => window.__campus.cinema.debug().phase === 'play', null, { timeout: 120_000 })
  const src = await page.evaluate(() => window.__campus.cinema.debug().source ?? 'live')
  if (src !== 'live') throw new Error(`導覽沒有以即時 3D 播放（${src}）`)
  if (id === 0) {
    // 記下這次錄的是哪一版鏡頭表與原始碼，壓縮後寫進 tourVideo.json
    const info = await page.evaluate(async () => ({
      key: window.__campus.cinemaKey ?? '',
      commit: await fetch('version.json').then(r => (r.ok ? r.json() : {})).then(v => v.commit ?? '').catch(() => ''),
    }))
    if (!info.key) throw new Error('頁面沒有提供鏡頭表指紋（cinemaKey）：請用目前版本重新 pnpm build')
    writeFileSync(keyFile, `${info.key}\n${info.commit}\n`)
  }
  await page.evaluate(() => {
    const c = window.__campus.cinema
    c.hold = true
    c.setMusicEnabled(false)
    const grade = c.grade
    if (grade?.grade?.uniforms?.uGrain) grade.grade.uniforms.uGrain.value = 0
    window.__rafManual = true
    window.__recStep = t => {
      c.seek(t)
      window.__flushRaf() // 跑一次主迴圈：依 t 擺鏡頭、更新黑幕、套濾鏡畫出這一格
    }
  })
  // 預跑幾格：讓陰影與著色器在第一格之前就位
  const tStart = n0 / FPS
  for (let t = Math.max(LEAD, tStart - 0.5); t < tStart; t += 0.1) await page.evaluate(t => window.__recStep(t), t)

  const file = join(work, `chunk-${String(id).padStart(2, '0')}.mkv`)
  const ff = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '10', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] })
  const ffDone = new Promise((res, rej) => ff.on('close', code => (code === 0 ? res() : rej(new Error(`ffmpeg 失敗（${code}）`)))))
  const started = Date.now()
  for (let n = n0; n < n1; n++) {
    await page.evaluate(t => window.__recStep(t), n / FPS)
    const jpg = await page.screenshot({ type: 'jpeg', quality: 95, timeout: 300_000 })
    if (!ff.stdin.write(jpg)) await new Promise(r => ff.stdin.once('drain', r))
    const done = n - n0 + 1
    if (done % 30 === 0 || n === n1 - 1) {
      const per = (Date.now() - started) / 1000 / done
      console.log(`[${id}] ${done}/${n1 - n0} 格（t=${(n / FPS).toFixed(1)}s，每格 ${per.toFixed(2)}s，剩約 ${Math.round(((n1 - n - 1) * per) / 60)} 分）`)
    }
  }
  ff.stdin.end()
  await ffDone
  if (errors.length) console.warn(`[${id}] 頁面錯誤：`, errors.slice(0, 3))
  await browser.close()
  return file
}

function encode(list, name, scale, crf) {
  const out = join(outDir, name)
  // 開場補 1 秒黑畫面 → 縮放 → H.264 High（硬體解碼最普及）＋ AAC；tune animation 適合大片平塗色的 3D 畫面：
  // 實測 1080p CRF 27 約 43 MB、720p CRF 26 約 24 MB，畫質與 CRF 21（114 MB）肉眼幾乎一樣；
  // 每 2 秒一個關鍵格方便跳轉；faststart 讓影片邊下載邊播
  const vf = [`tpad=start_duration=${LEAD}:color=black`]
  if (scale) vf.push(`scale=${scale}:flags=lanczos`)
  const args = ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', music]
  args.push('-vf', vf.join(','), '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', String(crf), '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '4.0', '-r', String(FPS), '-g', String(FPS * 2), '-keyint_min', String(FPS))
  // 配樂：開頭 1.2 秒淡入、音量 85%（與即時導覽相同）、片尾 166.5 秒起淡出
  args.push('-map', '0:v', '-map', '1:a', '-af', 'afade=t=in:d=1.2,volume=0.85,afade=t=out:st=166.5:d=2.9,apad', '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-t', String(TOTAL))
  args.push('-movflags', '+faststart', out)
  const r = spawnSync('ffmpeg', args, { stdio: 'inherit' })
  if (r.status !== 0) throw new Error(`ffmpeg 壓縮 ${name} 失敗`)
  console.log(`完成：${out}（${(statSync(out).size / 1048576).toFixed(1)} MB）`)
}

/** 影片資訊檔：版本＝兩支影片內容的雜湊；timeline＝錄製時的鏡頭表指紋 */
function writeManifest() {
  const [key = '', commit = ''] = existsSync(keyFile) ? readFileSync(keyFile, 'utf8').split('\n') : []
  const timeline = process.env.REC_KEY ?? key.trim()
  if (!timeline) throw new Error(`${keyFile} 不存在：不知道影片是用哪一版鏡頭表錄的（可用 REC_KEY 指定）`)
  const hash = createHash('sha256')
  const files = {}
  for (const [id, name] of [['hd', 'tour-1080.mp4'], ['sd', 'tour-720.mp4']]) {
    const f = join(outDir, name)
    const buf = readFileSync(f)
    hash.update(buf)
    const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' })
    const [width, height] = probe.stdout.trim().split(',').map(Number)
    files[id] = { file: `tour/${name}`, width, height, bytes: buf.length }
  }
  const manifest = { version: hash.digest('hex').slice(0, 12), timeline, duration: TOTAL, fps: FPS, recordedFrom: commit.trim(), files }
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
  console.log(`已更新 ${manifestPath}（version ${manifest.version}、timeline ${timeline}）`)
}

try {
  let files
  if (manifestOnly) {
    writeManifest()
    process.exit(0)
  }
  if (encodeOnly) {
    files = readdirSync(work)
      .filter(f => /^chunk-\d+\.mkv$/.test(f))
      .sort()
      .map(f => join(work, f))
    if (!files.length) throw new Error(`${work} 裡沒有錄好的中間檔`)
  } else {
    server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
    await waitServer()
    const N0 = Math.round(FROM * FPS)
    const N1 = Math.round(TO * FPS)
    const per = Math.ceil((N1 - N0) / JOBS)
    const ranges = []
    for (let i = 0; i < JOBS; i++) {
      const a = N0 + i * per
      const b = Math.min(N1, a + per)
      if (a < b) ranges.push([i, a, b])
    }
    console.log(`錄製 ${FROM}–${TO}s，${N1 - N0} 格 @ ${FPS}fps，${W}×${H}，${ranges.length} 個瀏覽器`)
    files = await Promise.all(ranges.map(([i, a, b]) => renderChunk(i, a, b)))
    cleanup()
  }
  const list = join(work, 'chunks.txt')
  writeFileSync(list, files.map(f => `file '${f}'`).join('\n') + '\n')
  if (partial && !encodeOnly) {
    const out = join(work, 'preview.mp4')
    const r = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out], { stdio: 'inherit' })
    if (r.status !== 0) throw new Error('ffmpeg 失敗')
    console.log(`完成（片段預覽）：${out}`)
  } else {
    encode(list, 'tour-1080.mp4', W === 1920 ? null : '1920:1080', Number(process.env.REC_CRF_1080 ?? 27))
    encode(list, 'tour-720.mp4', '1280:720', Number(process.env.REC_CRF_720 ?? 26))
    writeManifest()
  }
} catch (e) {
  console.error('record-tour: FAIL —', e.message)
  cleanup()
  process.exit(1)
}
