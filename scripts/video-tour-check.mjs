// pnpm video-tour：舊版網址與偏好都必須走即時 3D，禁止請求預錄影片。
// 在無 GPU 的 CI 只繪製指定影格，保留正常輸入、時鐘、角色骨架與 UI 更新。
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const port = 4800 + Math.floor(Math.random() * 400)
const url = new URL(process.env.TOUR_URL || `http://127.0.0.1:${port}/?tour=video`)
const out = process.env.SHOTS_DIR
const server = process.env.TOUR_URL ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js','preview','--port',String(port),'--strictPort','--host','127.0.0.1'], {stdio:'ignore'})
let browser
try {
  if (server) for (let i=0; i<60; i++) {
    if (await fetch(url).then(r => r.ok).catch(() => false)) break
    await new Promise(resolve => setTimeout(resolve,250))
  }
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
  const page = await browser.newPage({viewport:{width:844,height:390},isMobile:true,hasTouch:true,deviceScaleFactor:3,locale:'zh-TW'})
  page.setDefaultTimeout(180000)
  const requests = [], errors = []
  page.on('request', r => requests.push(r.url()))
  page.on('pageerror', e => errors.push(String(e)))
  page.on('response', r => { if (r.status()>=400) errors.push(`${r.status()} ${r.url()}`) })
  await page.addInitScript(() => {
    localStorage.setItem('shucampus.render', JSON.stringify({tour:'video'}))
    Object.defineProperty(window, '__campus', {
      get: () => window.app,
      set(a) {
        window.app = a
        const render = a.pipeline.render.bind(a.pipeline)
        a.pipeline.render = (dt,mode) => {
          if (window.captureAt !== a.cinema.t) return
          window.captureAt = null
          render(dt,mode)
          window.frame = a.renderer.domElement.toDataURL('image/jpeg', .95)
        }
      },
    })
  })
  await page.goto(url.href)
  await page.waitForSelector('body.is-ready .start.is-open')
  await page.waitForTimeout(2000)
  const bins = requests.filter(u => u.includes('.bin'))
  assert.equal(bins.length,4)
  assert.ok(bins.every(u => u.includes('/campus/mobile/')))
  assert.equal(await page.locator('[data-set-tour="video"]').count(),0)
  if (await page.locator('.fsprompt.is-open').count()) await page.locator('[data-fs="later"]').tap()
  const width = () => page.evaluate(() => app.renderer.domElement.width)
  const walk = await width()
  await page.locator('[data-start="tour"]').tap()
  await page.waitForFunction(() => app.cinema.phase === 'play' && app.cinema.t > .15)
  assert.equal(await page.evaluate(() => app.cinema.source),'live')
  const tour = await width()
  console.log('walk/tour canvas widths:',walk,tour)
  assert.ok(tour>walk && tour>=1500)
  const frames = (process.env.TOUR_FRAMES || '56').split(',').map(Number)
  const samples = [[34,'前校門',true],[40,'穿山隧道',true],[56,'商店街',true],[57,'商店街',true],[72,'圖書館 L',false],[76,'圖書館 L',false],[82,'圓桌影音播客直播間',true],[108,'學校廣場・八風舞台',true],[113,'大禮堂 A',true],[150,'管院大樓 M・全媒體大樓',true]]
  let shop
  for (const [t,title,people] of samples) {
    const draw = frames.includes(t)
    await page.evaluate(([t,draw]) => {
      app.cinema.hold = true
      window.frame = null
      if (draw) window.captureAt = t
      app.cinema.seek(t)
    },[t,draw])
    await page.waitForFunction(([t,draw]) => app.cinema.t===t && (!draw || window.frame!==null),[t,draw])
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done()))))
    const info = await page.evaluate(() => {
      const g = app.crowd.graphics
      return {
        title:document.querySelector('.cine.cap-on .cine-cap-title')?.textContent,
        text:document.querySelector('.cine-cap-text').textContent,
        people:g.group.visible, students:g.shadow.count, first:g.shadow.instanceMatrix.array.slice(12,15).join(','),
        camera:app.explorer.camera.position.toArray(), quiet:app.crowd.bubble.hidden && app.crowd.prompt.hidden,
        live:app.cinema.liveFrames>0 && !document.querySelector('video.cine-video') && app.cinema.source==='live',
      }
    })
    console.log(t,info.title,info.people ? info.students : 0,info.camera.map(n => n.toFixed(2)))
    assert.equal(info.title,title)
    assert.ok(info.text && info.quiet && info.live)
    assert.equal(info.people,people)
    if (people) assert.ok(info.students>0)
    if (t===56) shop=info
    if (t===57) {
      assert.notDeepEqual(info.camera,shop.camera)
      assert.notEqual(info.first,shop.first)
    }
    if (draw) {
      await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.cine-cap')).opacity)>.9)
      const frame = await page.evaluate(() => window.frame)
      assert.ok(frame.length>15000)
      if (out) {
        mkdirSync(out,{recursive:true})
        writeFileSync(`${out}/live-${t}.jpg`,Buffer.from(frame.split(',')[1],'base64'))
        await page.screenshot({path:`${out}/ui-${t}.jpg`,scale:'css',quality:94})
      }
    }
  }
  await page.locator('[data-cine-exit]').tap()
  await page.waitForFunction(() => app.cinema.phase==='idle')
  const end = await page.evaluate(() => [app.explorer.mode,app.crowd.debug().count,app.crowd.graphics.group.visible])
  assert.deepEqual(end,['walk',109,true])
  assert.ok(await width()<tour)
  assert.deepEqual(requests.filter(u => u.includes('.mp4')),[])
  assert.deepEqual(errors,[])
  console.log('PASS',url.href,end,'no MP4 requests')
} finally {
  await browser?.close()
  server?.kill('SIGTERM')
}
