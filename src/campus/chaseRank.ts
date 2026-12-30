export type Run = { ms: number; at: number }
const KEY = 'shu-campus.seven.runs.v1'
let temporary: Run[] | undefined

function topTen(rows: unknown): Run[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(r => r && Number.isSafeInteger(r.ms) && r.ms > 0 && Number.isSafeInteger(r.at) && r.at > 0 && r.at < 8640000000000000)
    .sort((a, b) => b.ms - a.ms || b.at - a.at).slice(0, 10)
}
export function readRuns(): Run[] {
  if (temporary) return temporary.slice()
  try { return topTen(JSON.parse(localStorage.getItem(KEY) ?? '[]')) } catch { return [] }
}
export function formatRun(ms: number): string {
  const digits = (n: number) => String(n).padStart(2, '0')
  const cs = Math.floor(ms / 10)
  return `${digits(Math.floor(cs / 6000))}:${digits(Math.floor(cs / 100) % 60)}.${digits(cs % 100)}`
}
/** Use the same simulation time as the running clerk. Pausing, teleporting or leaving walk mode cannot award a record. */
export class ChaseClock {
  running = false
  elapsed = 0
  get ms() { return Math.round(this.elapsed * 1000) }
  start() { this.elapsed = 0; this.running = true }
  step(dt: number) { if (this.running && dt > 0 && Number.isFinite(dt)) this.elapsed += dt }
  cancel() { this.running = false; this.elapsed = 0 }
  caught() {
    if (!this.running || !this.ms) return
    this.running = false
    const result = { ms: this.ms, at: Date.now() }
    const rows = topTen([...readRuns(), result])
    try { localStorage.setItem(KEY, JSON.stringify(rows)); temporary = undefined } catch { temporary = rows }
    return result
  }
}
