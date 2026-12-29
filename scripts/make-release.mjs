// 產生正式部署用的網站資料夾（純靜態檔案，可放在任何網站伺服器的根目錄或子路徑）：
//
//   pnpm release https://campus3d.example.edu.tw/            → 輸出到 release/site/
//   pnpm release https://www.example.edu.tw/campus3d/ 輸出資料夾
//   pnpm release                                            → 不指定網址（不輸出社群分享預覽的網址與圖片標籤）
//
// 會先執行 pnpm build（型別檢查＋Vite 建置），再把 dist/ 複製到輸出資料夾，並：
//   1. 把社群分享預覽（og:url、og:image、twitter:image）的佔位網址換成正式網址；
//   2. 寫入 version.json（版本、原始碼版本、建置時間、正式網址），方便確認伺服器上是哪一版；
//   3. 移除執行時用不到的 game-sharing.json。
import { execSync } from 'node:child_process'
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

// scripts/manus-game-sharing/build.mjs 的 publicationOrigin（建置時寫進 index.html 的佔位網域）
const PLACEHOLDER = 'https://example.com/'

const args = process.argv.slice(2).filter(a => a !== '--')
let url = ''
let out = 'release/site'
for (const a of args) {
  if (a.startsWith('--url=')) url = a.slice(6)
  else if (a.startsWith('--out=')) out = a.slice(6)
  else if (/^https?:\/\//i.test(a)) url = a
  else out = a
}

let base = ''
if (url) {
  let u
  try {
    u = new URL(url)
  } catch {
    console.error(`網址格式不正確：${url}`)
    process.exit(1)
  }
  if (!/^https?:$/.test(u.protocol)) {
    console.error(`網址需為 http:// 或 https:// 開頭：${url}`)
    process.exit(1)
  }
  // 網址若以檔名結尾（…/index.html）只取資料夾
  u.pathname = u.pathname.replace(/[^/]*\.html?$/i, '').replace(/\/?$/, '/')
  u.search = ''
  u.hash = ''
  base = u.toString()
  if (u.protocol === 'http:') console.warn('[release] 提醒：社群平台多半只顯示 https 網址的預覽圖，建議使用 https。')
}

if (!existsSync('dist/index.html')) {
  console.error('找不到 dist/index.html，請改用 pnpm release（會先執行 pnpm build）')
  process.exit(1)
}

rmSync(out, { recursive: true, force: true })
cpSync('dist', out, { recursive: true })
rmSync(`${out}/game-sharing.json`, { force: true })

const file = `${out}/index.html`
let html = readFileSync(file, 'utf8')
if (base) {
  html = html.split(PLACEHOLDER).join(base)
} else {
  // 沒有正式網址：移除需要完整網址的分享標籤，其餘（標題、描述、圖示）保留
  html = html
    .split('\n')
    .filter(line => !/property="og:(url|image)[^"]*"|name="twitter:image[^"]*"/.test(line))
    .join('\n')
    .replace('content="summary_large_image"', 'content="summary"')
}
if (html.includes(PLACEHOLDER)) {
  console.error('[release] index.html 仍含佔位網址，請檢查 scripts/manus-game-sharing/build.mjs')
  process.exit(1)
}
writeFileSync(file, html)

// 原始碼版本：有 git 就用 git；交付的原始碼壓縮檔則讀 scripts/source-commit.txt（git archive 時自動填入）
let commit = 'unknown'
let commitDate = ''
try {
  commit = execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  commitDate = execSync('git log -1 --format=%cs', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  const dirty = execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  if (dirty) commit += '+modified'
} catch {
  try {
    const raw = readFileSync('scripts/source-commit.txt', 'utf8').trim()
    if (raw && !raw.startsWith('$Format')) [commit, commitDate] = raw.split(/\s+/)
  } catch {
    /* 沒有版本資訊時維持 unknown */
  }
}
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const version = { name: pkg.name, version: pkg.version, commit, commitDate, builtAt: new Date().toISOString(), url: base || null }
writeFileSync(`${out}/version.json`, JSON.stringify(version, null, 2) + '\n')

// GitHub Pages：關閉 Jekyll 處理，檔案原樣提供
if (base && new URL(base).hostname.endsWith('github.io')) writeFileSync(`${out}/.nojekyll`, '')

console.log(`[release] 網站已輸出到 ${out}/（版本 ${pkg.version}，原始碼 ${commit}）`)
console.log(base ? `[release] 社群分享預覽網址：${base}` : '[release] 未指定正式網址：已移除 og:url／og:image 標籤。知道正式網址後可重新執行 pnpm release <網址>。')
