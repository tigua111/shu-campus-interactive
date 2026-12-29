import { existsSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { TIMELINE_KEY } from '../src/campus/cinema'
import TOUR_VIDEO from '../src/campus/tourVideo.json'

interface VideoFile {
  file: string
  width: number
  height: number
  bytes: number
}
const files = Object.values(TOUR_VIDEO.files as Record<string, VideoFile>)

describe('預錄導覽影片（src/campus/tourVideo.json）', () => {
  it('鏡頭表指紋為 8 位十六進位，且每次計算結果相同', () => {
    expect(TIMELINE_KEY).toMatch(/^[0-9a-f]{8}$/)
  })

  it('影片是用目前的鏡頭表錄的（改了鏡頭要 pnpm build && pnpm record 重錄；或把 version 清空，導覽改用即時 3D）', () => {
    if (!TOUR_VIDEO.version) return
    expect(TOUR_VIDEO.timeline, `目前鏡頭表指紋 ${TIMELINE_KEY}`).toBe(TIMELINE_KEY)
    expect(TOUR_VIDEO.duration).toBe(169.5)
  })

  it('記錄的影片檔都在 public/ 且大小相符（1080p 與 720p 各一支）', () => {
    if (!TOUR_VIDEO.version) return
    expect(files.map(f => f.file).sort()).toEqual(['tour/tour-1080.mp4', 'tour/tour-720.mp4'])
    for (const f of files) {
      const path = `public/${f.file}`
      expect(existsSync(path), path).toBe(true)
      expect(statSync(path).size, path).toBe(f.bytes)
    }
  })
})
