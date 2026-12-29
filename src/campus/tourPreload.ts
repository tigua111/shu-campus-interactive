/**
 * 導覽影片預先下載：打開網站、場景載入完成後，在背景把整支導覽影片下載成本機 Blob。
 * 按下「自動導覽」時若已下載完成，影片直接從本機播放（不再經網路：立即開始、跳轉不用等緩衝）。
 * 還沒下載完就開始導覽時，由呼叫端中止預先下載、改回邊下載邊播放（避免兩條下載互搶頻寬）。
 */
export type PreloadState = 'idle' | 'loading' | 'done' | 'failed'

export interface PreloadInfo {
  state: PreloadState
  /** 正在下載或已下載完成的網址（含版本 ?v=） */
  url: string
  loaded: number
  total: number
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

export class VideoPreloader {
  state: PreloadState = 'idle'
  url = ''
  loaded = 0
  total = 0
  /** 狀態或進度改變（下載中約每 0.25 秒一次） */
  onChange?: () => void
  private ctrl: AbortController | null = null
  private blobUrl: string | null = null
  private t0 = 0

  constructor(
    private readonly fetchFn: FetchLike = (url, init) => fetch(url, init),
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** 開始下載 url（bytes＝影片清單記錄的檔案大小，用來算進度並確認完整）；同一網址已在下載或已完成則不動 */
  load(url: string, bytes: number): void {
    if (this.url === url && (this.state === 'loading' || this.state === 'done')) return
    this.abort()
    this.release()
    this.url = url
    this.total = bytes
    this.loaded = 0
    this.state = 'loading'
    this.t0 = this.now()
    const ctrl = new AbortController()
    this.ctrl = ctrl
    this.onChange?.()
    void this.run(url, bytes, ctrl)
  }

  /** 中止進行中的下載（已下載完成的保留） */
  abort(): void {
    if (this.state !== 'loading') return
    const c = this.ctrl
    this.ctrl = null
    this.state = 'idle'
    this.url = ''
    this.loaded = 0
    c?.abort()
    this.onChange?.()
  }

  /** 已下載完成的本機影片網址；網址不同（版本或畫質不同）傳回 null */
  ready(url: string): string | null {
    return this.state === 'done' && this.url === url ? this.blobUrl : null
  }

  /** 下載進度 0～1 */
  get progress(): number {
    if (this.state === 'done') return 1
    return this.total > 0 ? Math.min(1, this.loaded / this.total) : 0
  }

  info(): PreloadInfo {
    return { state: this.state, url: this.url, loaded: this.loaded, total: this.total }
  }

  private release(): void {
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl)
    this.blobUrl = null
    if (this.state === 'done') {
      this.state = 'idle'
      this.url = ''
    }
  }

  private async run(url: string, bytes: number, ctrl: AbortController): Promise<void> {
    try {
      // 優先權調低：不和場景、字型等其他請求搶頻寬（不支援的瀏覽器會忽略）
      const res = await this.fetchFn(url, { signal: ctrl.signal, priority: 'low' } as RequestInit)
      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
      const reader = res.body.getReader()
      const parts: Uint8Array[] = []
      let noted = this.now()
      for (;;) {
        const { done, value } = await reader.read()
        if (ctrl !== this.ctrl) return
        if (done) break
        parts.push(value)
        this.loaded += value.byteLength
        const t = this.now()
        if (t - noted > 250) {
          noted = t
          this.onChange?.()
        }
      }
      if (bytes > 0 && this.loaded !== bytes) throw new Error(`檔案大小 ${this.loaded} B，應為 ${bytes} B`)
      this.blobUrl = URL.createObjectURL(new Blob(parts as BlobPart[], { type: 'video/mp4' }))
      this.ctrl = null
      this.state = 'done'
      console.info(`導覽影片已預先下載完成（${(this.loaded / 1048576).toFixed(1)} MB，${((this.now() - this.t0) / 1000).toFixed(1)} 秒）`)
      this.onChange?.()
    } catch (err) {
      if (ctrl !== this.ctrl) return // 被中止或換了網址
      this.ctrl = null
      this.state = 'failed'
      console.warn('導覽影片預先下載失敗，按下自動導覽時改為邊下載邊播放', err)
      this.onChange?.()
    }
  }
}
