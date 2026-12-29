// Fails the build when the shipped bundle grows past the budget, so starter projects stay fast
// to load on mobile networks. JS/CSS are measured gzipped (what the CDN sends); fonts are already
// compressed woff2 and budgeted separately because CJK coverage is large.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const MB = 1024 * 1024
const BUDGET = { js: 2.0 * MB, fonts: 2.2 * MB }
const walk = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const files = walk('dist').map(path => {
  const raw = readFileSync(path)
  const text = /\.(js|css|html|json|svg)$/.test(path)
  return { path, size: raw.length, wire: text ? gzipSync(raw).length : raw.length }
})
const sum = pred => files.filter(pred).reduce((n, f) => n + f.wire, 0)
const js = sum(f => f.path.endsWith('.js'))
const fonts = sum(f => f.path.endsWith('.woff2'))
// 以下是全部資產大小（含兩套校園資產），不是單一裝置實際進站傳輸量。手機按下導覽後才下載影片。
const isTourVideo = f => /[\\/]tour[\\/][^\\/]+\.mp4$/.test(f.path)
const transfer = sum(f => !f.path.endsWith('.txt') && !isTourVideo(f))
const tourVideo = sum(isTourVideo)
const mb = n => `${(n / MB).toFixed(2)} MiB`
console.log(`bundle (gzip): js ${mb(js)} / fonts ${mb(fonts)} / all non-video assets ${mb(transfer)}${tourVideo ? ` (+ tour videos ${mb(tourVideo)}, on demand on mobile)` : ''}`)
const over = Object.entries({ js, fonts }).filter(([k, v]) => v > BUDGET[k])
if (over.length) {
  for (const [k, v] of over) console.error(`over budget: ${k} ${mb(v)} > ${mb(BUDGET[k])}`)
  process.exit(1)
}
