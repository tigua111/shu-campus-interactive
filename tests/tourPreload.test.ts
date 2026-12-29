import { describe, expect, it } from 'vitest'
import { VideoPreloader } from '../src/campus/tourPreload'

/** 假的串流回應：chunks 依序送出；gate 可讓測試控制何時送下一段 */
function streamResponse(chunks: Uint8Array[], gate?: () => Promise<void>, status = 200): Response {
  let i = 0
  const body = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (gate) await gate()
      if (i < chunks.length) ctrl.enqueue(chunks[i++])
      else ctrl.close()
    },
  })
  return new Response(body, { status })
}

const bytes = (n: number, v = 7) => new Uint8Array(n).fill(v)
const flush = async (n = 20) => {
  for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0))
}

describe('VideoPreloader', () => {
  it('下載完成後提供本機 Blob 網址，內容與大小正確', async () => {
    const calls: string[] = []
    const p = new VideoPreloader(async url => {
      calls.push(url)
      return streamResponse([bytes(300), bytes(200, 9)])
    })
    p.load('https://x/tour/tour-720.mp4?v=a', 500)
    expect(p.state).toBe('loading')
    await flush()
    expect(p.state).toBe('done')
    expect(p.progress).toBe(1)
    const u = p.ready('https://x/tour/tour-720.mp4?v=a')
    expect(u).toMatch(/^blob:/)
    // 別的版本或畫質不能拿到這支影片
    expect(p.ready('https://x/tour/tour-720.mp4?v=b')).toBeNull()
    expect(p.ready('https://x/tour/tour-1080.mp4?v=a')).toBeNull()
    const blob = await (await fetch(u!)).blob()
    expect(blob.size).toBe(500)
    expect(blob.type).toBe('video/mp4')
    // 同一網址再呼叫不會重新下載
    p.load('https://x/tour/tour-720.mp4?v=a', 500)
    await flush()
    expect(calls.length).toBe(1)
  })

  it('大小與影片清單不符（下載被截斷）視為失敗，不提供網址', async () => {
    const p = new VideoPreloader(async () => streamResponse([bytes(300)]))
    p.load('u', 500)
    await flush()
    expect(p.state).toBe('failed')
    expect(p.ready('u')).toBeNull()
  })

  it('HTTP 錯誤視為失敗；之後再呼叫 load 會重試', async () => {
    let n = 0
    const p = new VideoPreloader(async () => (++n === 1 ? new Response('no', { status: 404 }) : streamResponse([bytes(10)])))
    p.load('u', 10)
    await flush()
    expect(p.state).toBe('failed')
    p.load('u', 10)
    await flush()
    expect(p.state).toBe('done')
    expect(n).toBe(2)
  })

  it('下載中可中止：狀態回到 idle、fetch 收到 abort 訊號、之後不會變成 done', async () => {
    let release!: () => void
    let signal: AbortSignal | undefined
    const p = new VideoPreloader(async (_u, init) => {
      signal = init?.signal ?? undefined
      return streamResponse([bytes(100), bytes(100)], () => new Promise<void>(r => (release = r)))
    })
    p.load('u', 200)
    await flush()
    expect(p.state).toBe('loading')
    p.abort()
    expect(p.state).toBe('idle')
    expect(signal?.aborted).toBe(true)
    release()
    await flush()
    expect(p.state).toBe('idle')
    expect(p.ready('u')).toBeNull()
  })

  it('換成另一個網址：中止舊的下載、釋放舊影片，只留下新的', async () => {
    const p = new VideoPreloader(async url => streamResponse([bytes(url === 'a' ? 50 : 80)]))
    p.load('a', 50)
    await flush()
    const ua = p.ready('a')!
    expect(ua).toMatch(/^blob:/)
    p.load('b', 80)
    await flush()
    expect(p.ready('a')).toBeNull()
    expect(p.ready('b')).toMatch(/^blob:/)
    // 舊的 Blob 網址已釋放
    await expect(fetch(ua)).rejects.toThrow()
  })

  it('中止不影響已下載完成的影片', async () => {
    const p = new VideoPreloader(async () => streamResponse([bytes(5)]))
    p.load('u', 5)
    await flush()
    p.abort()
    expect(p.state).toBe('done')
    expect(p.ready('u')).toMatch(/^blob:/)
  })

  it('進度依已下載位元組計算，並通知狀態改變', async () => {
    let release!: () => void
    let t = 0
    let notes = 0
    const p = new VideoPreloader(
      async () => streamResponse([bytes(25), bytes(25), bytes(50)], () => new Promise<void>(r => (release = r))),
      () => (t += 300),
    )
    p.onChange = () => notes++
    p.load('u', 100)
    await flush()
    release()
    await flush()
    expect(p.loaded).toBe(25)
    expect(p.progress).toBeCloseTo(0.25)
    release()
    await flush()
    release()
    await flush()
    release()
    await flush()
    expect(p.state).toBe('done')
    expect(notes).toBeGreaterThanOrEqual(3)
  })
})
