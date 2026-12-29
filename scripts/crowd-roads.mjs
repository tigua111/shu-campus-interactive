// pnpm build && CHROMIUM_PATH=/usr/bin/chromium node scripts/crowd-roads.mjs
// 烘焙步行網：在完整遊戲載入後才有地形、牆面、樹與街道家具。不要讓手機每次開場重算 A*。
import { chromium } from 'playwright'
import { preview } from 'vite'
import { writeFileSync } from 'node:fs'
const nodes = {
  news: [-244, 86],
  wait: [-240, 89],
  friends: [-236, 93],
  world: [-232, 98],
  entry: [-233, 87],
  poster: [-220, 76],
  bend: [-199, 57],
  exit: [-177, 38],
  dorm: [-165, 27],
  slope: [-145, 17],
  admin: [-127.4, 7.7],
  steps: [-109, 0],
  parking: [-133, -1.5],
  forum: [-92, -14],
  books: [-110.5, -18.5],
  library: [-108.2, -35.4],
  west: [-76.3, -21.7],
  talk: [-60, -37],
  lecture: [-49, -35],
  east: [-54, -26],
  studio: [-34, -15],
  r: [-20, -14],
  tent: [-18, -44],
  court: [-7, -39],
  lift: [13, -36],
  s: [14, -16],
  arch: [39, -16],
  square: [59, -23],
  garden: [67, -36],
  stage: [87, -5],
  club: [83, -24],
  back: [83, -44],
  hall: [97, -41],
  bridge: [104, -51],
  north: [137, -51],
  tennis: [163, -39],
  bleachers: [176, -44],
  track: [210, -39],
  sports: [232, -34],
  lab: [259, -27],
  media: [282, -11],
  class: [285, 0],
  fountain: [177, 200],
  bench: [185, 208],
  management: [187, 220],
  cafe: [168, 217],
  lawn: [166, 204],
}
const chains = [
  'news wait friends world',
  'wait entry poster bend exit dorm slope admin steps forum west east studio r s arch square garden back hall bridge north tennis bleachers track sports lab media class',
  'friends entry',
  'dorm parking',
  'parking books library',
  'west talk lecture tent court lift s',
  'talk east',
  'lecture studio',
  'r tent',
  'r court',
  'lift arch',
  'arch garden',
  'square stage club back',
  'garden club square',
  'club hall',
  'fountain bench management cafe lawn fountain',
]
const server = await preview({ preview: { host: '127.0.0.1', port: 5183, strictPort: true, open: false } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage()
  page.on('console', (m) => {
    if (m.text().startsWith('road:')) console.log(m.text())
  })
  await page.addInitScript(() =>
    Object.defineProperty(window, '__campus', {
      set(v) {
        v.pipeline.render = () => {}
        window.__routeGame = v
      },
      get() {
        return window.__routeGame
      },
    }),
  )
  await page.goto('http://127.0.0.1:5183/')
  await page.waitForFunction(() => !!window.__routeGame?.world?.tunnelPts, undefined, { timeout: 90000 })
  const map = await page.evaluate(
    ({ nodes, chains }) => {
      const { world, geo } = window.__routeGame
      // 對話在警衛窗一側，通勤人流改走另一側；由轉向後的門框決定入口點。
      const a = world.tunnelPts[0], b = world.tunnelPts.at(-1)
      const len = Math.hypot(b.x - a.x, b.z - a.z)
      const nx = (b.x - a.x) / len, nz = (b.z - a.z) / len
      nodes.entry = [a.x + 0.8 * nx - nz, a.z + 0.8 * nz + nx]
      // 半公尺網格，路線保留一人寬，偏好有鋪面的地面。
      const cells = new Map(),
        buckets = new Map(),
        stride = 4096
      const key = (x, z) => x * stride + z
      for (const o of [
        ...world.obstacles,
        ...world.storyProps.guard.lane,
        { x: -54, z: -43, r: 2.9 },
        ...[-20.5, -17.5, -15].map((x) => ({ x, z: -47.85, r: 1 })),
      ]) {
        const r = o.r + 1.3
        for (let x = Math.floor((o.x - r) / 4); x <= Math.floor((o.x + r) / 4); x++)
          for (let z = Math.floor((o.z - r) / 4); z <= Math.floor((o.z + r) / 4); z++) {
            const k = key(x, z)
            if (!buckets.has(k)) buckets.set(k, [])
            buckets.get(k).push(o)
          }
      }
      function cell(x, z) {
        const k = key(x, z)
        if (cells.has(k)) return cells.get(k)
        const p = { x: x / 2, z: z / 2 }
        let gap = 1.2
        for (const o of buckets.get(key(Math.floor(x / 8), Math.floor(z / 8))) ?? [])
          gap = Math.min(gap, Math.hypot(p.x - o.x, p.z - o.z) - o.r)
        const c =
          gap > 0.47 && geo.isWalkable(p, 0.49)
            ? { x, z, k, h: geo.walkHeight(p.x, p.z), cost: (geo.onPaved(p) ? 1 : 1.7) + Math.max(0, 1.1 - gap) }
            : null
        cells.set(k, c)
        return c
      }
      const nearest = ([x, z]) => {
        for (let r = 0; r < 36; r++) {
          let best,
            score = Infinity
          for (let i = -r; i <= r; i++)
            for (let j = -r; j <= r; j++) {
              if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue
              const p = cell(Math.round(2 * x) + i, Math.round(2 * z) + j)
              if (!p) continue
              const d = Math.hypot(i, j) + p.cost
              if (d < score) {
                score = d
                best = p
              }
            }
          if (best) return best
        }
        throw Error('No footpath ' + [x, z])
      }
      function clear(a, b) {
        const n = Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) * 5)
        let h = a.h
        let prev = a
        for (let i = 1; i <= n; i++) {
          const f = i / n,
            c = cell(Math.round(a.x + (b.x - a.x) * f), Math.round(a.z + (b.z - a.z) * f))
          if (!c || Math.abs(c.h - prev.h) > 0.43) return false
          const point = { x: (a.x + (b.x - a.x) * f) / 2, z: (a.z + (b.z - a.z) * f) / 2 }
          const y = geo.walkHeight(point.x, point.z)
          if (Math.abs(h - y) > 0.43 || !geo.isWalkable(point, 0.49)) return false
          h = y
          prev = c
        }
        return true
      }
      function solve(a, b) {
        const dist = (c) => Math.hypot(c.x - b.x, c.z - b.z)
        const q = [],
          best = new Map(),
          closed = new Set()
        function push(v) {
          let i = q.length
          q.push(v)
          while (i) {
            let j = (i - 1) >> 1
            if (q[j].f <= v.f) break
            q[i] = q[j]
            i = j
          }
          q[i] = v
        }
        function pop() {
          const v = q[0],
            end = q.pop()
          if (q.length) {
            let i = 0
            while (i * 2 + 1 < q.length) {
              let j = i * 2 + 1
              if (j + 1 < q.length && q[j + 1].f < q[j].f) j++
              if (q[j].f >= end.f) break
              q[i] = q[j]
              i = j
            }
            q[i] = end
          }
          return v
        }
        push({ p: a, f: 0, d: 0 })
        while (q.length && closed.size < 60000) {
          const u = pop(),
            p = u.p
          if (closed.has(p.k)) continue
          closed.add(p.k)
          if (p === b) {
            const path = []
            for (let s = u; s; s = s.prev) path.unshift(s.p)
            const pts = []
            let i = 0
            while (i < path.length - 1) {
              let j = Math.min(i + 22, path.length - 1)
              while (j > i + 1 && !clear(path[i], path[j])) j--
              i = j
              if (i < path.length - 1) pts.push([path[i].x / 2, path[i].z / 2])
            }
            return pts
          }
          for (let i = -1; i <= 1; i++)
            for (let j = -1; j <= 1; j++) {
              const c = cell(p.x + i, p.z + j)
              if (!c || closed.has(c.k) || Math.abs(c.h - p.h) > 0.43) continue
              if (i && j && (!cell(p.x + i, p.z) || !cell(p.x, p.z + j))) continue
              if (p.x < -60 && p.x > -370 && !clear(p, c)) continue
              const d = u.d + Math.hypot(i, j) * c.cost + Math.abs(c.h - p.h) * 0.45
              if (d >= (best.get(c.k) ?? Infinity)) continue
              best.set(c.k, d)
              push({ p: c, prev: u, d, f: d + dist(c) * 1.08 })
            }
        }
        return null
      }
      const stops = Object.fromEntries(Object.entries(nodes).map(([k, v]) => [k, nearest(v)])),
        roads = []
      for (const chain of chains) {
        const ids = chain.split(' ')
        for (let i = 1; i < ids.length; i++) {
          const a = ids[i - 1],
            b = ids[i],
            path = solve(stops[a], stops[b])
          if (path) roads.push({ a, b, path })
          else throw Error('Disconnected route: ' + a + ' to ' + b)
        }
      }
      return { stops: Object.fromEntries(Object.entries(stops).map(([k, v]) => [k, [v.x / 2, v.z / 2]])), roads }
    },
    { nodes, chains },
  )
  for (const name of Object.keys(nodes)) if (!map.roads.some((r) => r.a === name || r.b === name)) throw Error('Isolated stop: ' + name)
  writeFileSync(
    'src/campus/crowdRoads.json',
    JSON.stringify(map, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]') + '\n',
  )
  console.log('stops', map.stops, 'roads', map.roads.length)
} finally {
  await browser.close()
  await server.close()
}
