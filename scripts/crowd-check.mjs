// 在建置後的實際地圖測試人群；只省略 GPU raster，遊戲迴圈、DOM 及手機點按保留。
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { preview } from 'vite'
const server = await preview({ preview: { port: 5184, host: '127.0.0.1', strictPort: true, open: false } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  for (const mobile of [false, true]) {
    const p = await browser.newPage(
      mobile ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } },
    )
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.addInitScript(() => {
      sessionStorage.setItem('shucampus.portraitOk', '1')
      Object.defineProperty(window, '__campus', {
        set(v) {
          v.renderer.render = () => {}
          window.app = v
        },
        get() {
          return window.app
        },
      })
    })
    await p.goto('http://127.0.0.1:5184/?lang=zh-TW')
    await p.waitForSelector('body.is-ready .start.is-open', { timeout: 90000 })
    await p.locator('[data-start="walk"]').click()
    await p.waitForSelector('.npc-speech:visible', { timeout: 7000 })
    const first = await p.evaluate(() => {
      const { explorer: e, crowd: c } = app
      const [a, b] = c.sim.people
      const dialog = a.chat?.first === a && a.chat?.second === b
      e.teleport({ x: -241.35, z: 94.65 }, a.pos)
      return { dialog, ...c.debug() }
    })
    console.log('initial crowd', first)
    assert(first.dialog && first.count > 80 && first.visible.length > 1)
    const button = p.locator('.npc-greet')
    await button.waitFor({ state: 'visible', timeout: 5000 })
    if (mobile) await button.tap()
    else await p.keyboard.press('KeyE')
    await p.waitForFunction(() => app.crowd.sim.people.some((w) => w.replies > 0 && w.pose === 'wave'), undefined, { timeout: 4000 })
    const response = await p.locator('.npc-speech').innerText()
    console.log(mobile ? 'tap' : 'keyboard', response)
    assert(response.length > 4)
    if (!mobile) {
      await p.keyboard.press('Digit2')
      await p.waitForTimeout(250)
      const before = await p.evaluate(() => app.crowd.debug().time)
      await p.waitForTimeout(250)
      assert((await p.evaluate(() => app.crowd.debug().time)) === before && !(await button.isVisible()))
      await p.keyboard.press('Digit1')
      await p.waitForFunction((t) => app.explorer.mode === 'walk' && app.crowd.debug().time > t, before, { timeout: 10000 })
      assert((await p.evaluate(() => app.crowd.debug().time)) > before)
      const result = await p.evaluate(() => {
        const { sim } = app.crowd,
          v = { x: -242.64, z: 95.08, y: 12.5, yaw: 2.29 }
        const poses = new Set(),
          t = performance.now()
        let bad = 0,
          snap = 0,
          overlap = 0
        for (let i = 0; i < 1800; i++) {
          sim.tick(v)
          for (const w of sim.people) {
            if (!Number.isFinite(w.pos.x + w.pos.z + w.y + w.yaw)) throw Error('Invalid position')
            if (Math.hypot(w.pos.x - w.prevX, w.pos.z - w.prevZ) > 0.26) snap++
            if (i % 45 === 0) {
              poses.add(w.pose)
              if (!w.seated && w.role !== 'runner' && !sim.pavement.clear(w.pos)) bad++
              for (let j = 0; j < w.id; j++) {
                const other = sim.people[j]
                if (Math.hypot(w.pos.x - other.pos.x, w.pos.z - other.pos.z) < 0.43) overlap++
              }
            }
          }
        }
        const active = sim.people.filter((w) => !w.seated)
        return {
          total: sim.people.length,
          trips: active.filter((w) => w.trips > 0).length,
          slow: active.filter((w) => w.distance < 15).map((w) => w.id),
          chats: sim.chats,
          poses: [...poses],
          overlap,
          bad,
          snap,
          msPerTick: (performance.now() - t) / 1800,
        }
      })
      console.log('120 seconds:', result)
      assert.equal(result.bad + result.snap + result.overlap, 0)
      assert(result.chats > 3 && result.trips > 55 && result.slow.length < 5)
      for (const pose of ['phone', 'jog', 'read', 'sit', 'film', 'talk', 'listen', 'walk', 'stretch'])
        assert(result.poses.includes(pose), pose)
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log('crowd-check: PASS')
} finally {
  await browser.close()
  await server.close()
}
