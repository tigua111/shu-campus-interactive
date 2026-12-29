import * as THREE from 'three'
import { describe, it, expect } from 'vitest'
import { FrameHistory, jitterCycle, workingScale } from '../src/campus/frameHistory'

describe('即時攝影機的時序緩衝', () => {
  it('抖動一輪後不會產生系統偏移', () => {
    const sum = new THREE.Vector2()
    for (const j of jitterCycle) {
      expect(Math.max(Math.abs(j.x), Math.abs(j.y))).toBeLessThan(0.55)
      sum.add(j)
    }
    expect(sum.length()).toBeLessThan(1e-6)
    expect(new Set(jitterCycle.map((j) => j.toArray().join())).size).toBe(8)
  })
  it('步行保留歷史，傳送、急轉、拉焦、切鏡與切頁後首幀不重用', () => {
    const h = new FrameHistory(),
      c = new THREE.PerspectiveCamera(70)
    const advance = (mode = 'walk', dt = 1 / 60) => h.advance(c, mode, dt)
    expect(advance()).toBe(false)
    c.position.z += 0.1
    expect(advance()).toBe(true)
    c.position.x += 30
    expect(advance()).toBe(false)
    c.rotateY(Math.PI / 3)
    expect(advance()).toBe(false)
    c.fov = 37
    expect(advance()).toBe(false)
    expect(advance('tour')).toBe(false)
    expect(advance('tour')).toBe(true)
    expect(advance('tour', 1)).toBe(false)
    h.reset()
    expect(advance('tour')).toBe(false)
  })
  it('桌機保留 4K，手機限制離屏像素，直橫設定一致', () => {
    expect(workingScale(3840, 2160, false)).toBe(1)
    expect(workingScale(1280, 720, true)).toBe(1)
    const s = workingScale(3840, 2160, true)
    expect(s).toEqual(workingScale(2160, 3840, true))
    expect(3840 * 2160 * s * s).toBeCloseTo(2304000)
  })
})
