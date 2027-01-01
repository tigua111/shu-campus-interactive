import { glyph } from './phoneIcons'

const key = 'shu-campus:phone-note:v1'
let note: string | undefined
export function notes(root: HTMLElement, place: string) {
  root.innerHTML = `<section class="ph-notes"><div><span role="status"></span><button>${glyph('map-pin')}插入地點</button></div><textarea maxlength="10000" aria-label="備忘錄" placeholder="記下今天在校園裡的發現…"></textarea></section>`
  const field = root.querySelector('textarea')!
  const msg = root.querySelector('span')!
  try { note = localStorage.getItem(key) ?? note } catch { /* 私密瀏覽 */ }
  field.value = note ?? ''
  msg.textContent = '自動儲存在此瀏覽器'
  field.oninput = () => {
    note = field.value
    try { localStorage.setItem(key, note); msg.textContent = '已儲存在此瀏覽器' }
    catch { msg.textContent = '僅暫存於本次遊戲' }
  }
  root.querySelector('button')!.onclick = () => {
    const text = `【${place}】`
    if (field.value.length + text.length > field.maxLength) { msg.textContent = '字數已滿'; return }
    field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end')
    field.dispatchEvent(new Event('input'))
    field.focus()
  }
}

export class PocketCalc {
  value = '0'
  op = ''
  lhs = 0
  private next = true
  press(k: string) {
    if (k === 'AC' || this.value === '無法計算') {
      this.value = '0'; this.next = true; this.op = ''; this.lhs = 0
      if (!/^\d$/.test(k)) return
    }
    if (/^[0-9.]$/.test(k)) {
      if (this.next) this.value = '0'
      this.next = false
      if ((k === '.' && this.value.includes('.')) || this.value.length >= 12) return
      this.value = this.value === '0' && k !== '.' ? k : this.value + k
    } else if (k === '⌫') {
      if (!this.next) this.value = this.value.slice(0,-1).replace(/^-$|^$/, '0')
    } else if (k === '±') {
      if (Number(this.value)) this.value = String(-Number(this.value))
    } else if (['+','−','×','÷','='].includes(k)) {
      if (this.op && !this.next) {
        const a = this.lhs, b = Number(this.value)
        const n = this.op === '+' ? a+b : this.op === '−' ? a-b : this.op === '×' ? a*b : a/b
        if (!Number.isFinite(n)) { this.value = '無法計算'; this.op = ''; return }
        this.value = String(Number(n.toPrecision(11)))
      }
      this.lhs = Number(this.value)
      this.op = k === '=' ? '' : k
      this.next = true
    }
  }
}
export function calculator(root: HTMLElement) {
  const calc = new PocketCalc()
  const buttons = ['AC','±','⌫','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','=']
  root.innerHTML = `<div class="ph-calc"><div><small></small><output>0</output></div><section>${buttons.map(k => `<button data-key="${k}" aria-label="${k === '⌫' ? '退格' : k}">${k === '⌫' ? glyph('delete') : k}</button>`).join('')}</section></div>`
  const out = root.querySelector('output')!, prev = root.querySelector('small')!
  const press = (k:string) => {
    calc.press(k); out.textContent = calc.value
    out.style.fontSize = calc.value.length > 12 ? '18px' : calc.value.length > 8 ? '24px' : ''
    prev.textContent = calc.op ? `${calc.lhs} ${calc.op}` : ''
  }
  root.querySelectorAll('button').forEach(b => b.onclick = () => press(b.dataset.key!))
  root.onkeydown = e => {
    const alt: Record<string,string> = { Backspace:'⌫', Delete:'AC', '*':'×', '/':'÷', '-':'−', Enter:'=' }
    const k = alt[e.key] ?? e.key
    if (!buttons.includes(k)) return
    e.preventDefault(); press(k)
  }
  return () => { root.onkeydown = null }
}

export function timeLabel(date: Date, taipei = false) {
  if (taipei) return `${pad((date.getUTCHours()+8)%24)}:${pad(date.getUTCMinutes())}`
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}
const pad = (n: number) => String(Math.floor(n)).padStart(2, '0')
export const elapsedLabel = (ms: number) => `${pad(ms/60000)}:${pad(ms/1000%60)}.${pad(ms/10%100)}`
let start: number | undefined, total = 0
export function clock(root: HTMLElement) {
  root.innerHTML = `<section class="ph-clock"><div><small>現在時間</small><strong></strong></div><article><small>${glyph('timer')}碼錶</small><output></output><div><button>歸零</button><button></button></div></article></section>`
  const [reset, toggle] = root.querySelectorAll('button')
  const current = root.querySelector('strong')!, out = root.querySelector('output')!
  const draw = () => {
    const d = new Date(), now = `${timeLabel(d,true)}:${pad(d.getSeconds())}`
    if (current.textContent !== now) current.textContent = now
    out.textContent = elapsedLabel(total + (start === undefined ? 0 : performance.now()-start))
  }
  let loop: number
  const update = () => {
    clearInterval(loop); draw(); loop = window.setInterval(draw, start === undefined ? 500 : 40)
    toggle.textContent = start === undefined ? (total ? '繼續' : '開始') : '暫停'
  }
  reset.onclick = () => { total = 0; start = undefined; update() }
  toggle.onclick = () => {
    if (start === undefined) start = performance.now()
    else { total += performance.now()-start; start = undefined }
    update()
  }
  update()
  return () => clearInterval(loop)
}
