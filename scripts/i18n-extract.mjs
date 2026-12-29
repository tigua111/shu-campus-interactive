#!/usr/bin/env node
/**
 * 介面翻譯字串擷取：掃描 src 內所有 t('…')、tk('…') 的字面字串，以及 index.html 的標題／描述，
 * 寫成 src/i18n/keys.json（排序、去重），並列出三份字典缺少或多餘的項目。
 *
 *   pnpm i18n            擷取並報告
 *   pnpm i18n --check    只檢查（keys.json 與原始碼不一致或字典缺字就以錯誤結束；CI 用）
 *   pnpm i18n --dynamic  另外列出以變數呼叫 t() 的位置（翻譯值要另外以 tk() 標記）
 *
 * 規則：原文（繁體中文）就是 key；含 HTML 標籤的整段當一個 key；參數寫成 {名稱}。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SRC = path.join(ROOT, 'src')
const OUT = path.join(SRC, 'i18n', 'keys.json')
const LANGS = ['en', 'zh-CN', 'ja']
const FNS = new Set(['t', 'tk'])
const args = new Set(process.argv.slice(2))

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(p)
  }
  return out
}

const keys = new Map() // key → 第一次出現位置
const dynamic = []
for (const file of walk(SRC)) {
  const text = fs.readFileSync(file, 'utf8')
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const rel = path.relative(ROOT, file)
  const visit = node => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && FNS.has(node.expression.text) && node.arguments.length) {
      const a = node.arguments[0]
      const { line } = sf.getLineAndCharacterOfPosition(node.getStart())
      if (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) {
        if (!keys.has(a.text)) keys.set(a.text, `${rel}:${line + 1}`)
      } else {
        dynamic.push(`${rel}:${line + 1}  ${node.expression.text}(${a.getText(sf).slice(0, 60)})`)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
}


// index.html：<title>、description、apple-mobile-web-app-title、畫布 aria-label（applyDocumentLang 會翻譯）
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
const decode = s => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
const htmlKeys = [
  /<title>([^<]+)<\/title>/,
  /<meta\s+name="description"\s+content="([^"]+)"/,
  /<meta\s+name="apple-mobile-web-app-title"\s+content="([^"]+)"/,
  /<canvas[^>]*\baria-label="([^"]+)"/,
]
for (const re of htmlKeys) {
  const m = re.exec(html)
  if (m && !keys.has(decode(m[1]))) keys.set(decode(m[1]), 'index.html')
}

const sorted = [...keys.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
const json = JSON.stringify(sorted, null, 2) + '\n'
let failed = false
if (args.has('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : ''
  if (cur !== json) {
    console.error('src/i18n/keys.json 與原始碼不一致：請執行 pnpm i18n')
    failed = true
  }
} else {
  fs.writeFileSync(OUT, json)
}

const keySet = new Set(sorted)
for (const l of LANGS) {
  const file = path.join(SRC, 'i18n', `${l}.json`)
  const dict = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}
  const missing = sorted.filter(k => typeof dict[k] !== 'string' || !dict[k].trim())
  const extra = Object.keys(dict).filter(k => !keySet.has(k))
  console.log(`${l}: ${sorted.length - missing.length}/${sorted.length}${missing.length ? `，缺 ${missing.length}` : ''}${extra.length ? `，多餘 ${extra.length}` : ''}`)
  if (args.has('--check') && (missing.length || extra.length)) failed = true
  if (args.has('--verbose')) {
    for (const k of missing) console.log(`  缺  ${JSON.stringify(k).slice(0, 100)}  (${keys.get(k)})`)
    for (const k of extra) console.log(`  多  ${JSON.stringify(k).slice(0, 100)}`)
  }
}
console.log(`共 ${sorted.length} 個字串${args.has('--check') ? '' : ' → src/i18n/keys.json'}`)
if (args.has('--dynamic')) {
  console.log(`\n以變數呼叫（${dynamic.length}）：`)
  for (const d of dynamic) console.log('  ' + d)
}
if (failed) process.exit(1)
