import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { DEPTH_SPLIT, SPLIT_OVERLAP, renderSplit } from '../src/campus/depthSplit'

/** 假 renderer：記錄每次 render 時相機的近遠裁切面與狀態 */
function fakeRenderer() {
  const calls: { near: number; far: number; autoClear: boolean; shadowAuto: boolean }[] = []
  let depthClears = 0
  const r = {
    autoClear: true,
    shadowMap: { autoUpdate: true, needsUpdate: false },
    render: (_s: THREE.Scene, c: THREE.PerspectiveCamera) => {
      calls.push({ near: c.near, far: c.far, autoClear: r.autoClear, shadowAuto: r.shadowMap.autoUpdate })
    },
    clearDepth: () => {
      depthClears++
    },
  }
  return { r, calls, clears: () => depthClears }
}

describe('renderSplit', () => {
  it('先畫遠景、清深度再畫近景，結束後還原相機與 renderer', () => {
    const { r, calls, clears } = fakeRenderer()
    const cam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2600)
    const proj = cam.projectionMatrix.clone()
    renderSplit(r as unknown as THREE.WebGLRenderer, new THREE.Scene(), cam)
    expect(calls.length).toBe(2)
    // 遠景：近裁切面略小於分界（重疊一點避免裂縫），遠裁切面不變；會更新陰影
    expect(calls[0].near).toBeCloseTo(DEPTH_SPLIT * SPLIT_OVERLAP)
    // 重疊帶不超過 5 cm（半透明物件在重疊帶會畫兩次）
    expect(DEPTH_SPLIT * (1 - SPLIT_OVERLAP)).toBeLessThan(0.05)
    expect(DEPTH_SPLIT * (1 - SPLIT_OVERLAP)).toBeGreaterThan(0.01)
    expect(calls[0].far).toBe(2600)
    expect(calls[0].autoClear).toBe(true)
    expect(calls[0].shadowAuto).toBe(true)
    // 近景：原近裁切面到分界；不自動清除顏色、不重算陰影
    expect(calls[1].near).toBe(0.1)
    expect(calls[1].far).toBe(DEPTH_SPLIT)
    expect(calls[1].autoClear).toBe(false)
    expect(calls[1].shadowAuto).toBe(false)
    expect(clears()).toBe(1)
    // 還原
    expect(cam.near).toBe(0.1)
    expect(cam.far).toBe(2600)
    expect(cam.projectionMatrix.equals(proj)).toBe(true)
    expect(r.autoClear).toBe(true)
    expect(r.shadowMap.autoUpdate).toBe(true)
  })

  it('遠裁切面太近（不需分段）時只畫一次', () => {
    const { r, calls } = fakeRenderer()
    const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 60)
    renderSplit(r as unknown as THREE.WebGLRenderer, new THREE.Scene(), cam)
    expect(calls.length).toBe(1)
    expect(calls[0].near).toBe(0.1)
    expect(calls[0].far).toBe(60)
  })

  it('分段後遠處深度解析度大幅提高', () => {
    // 24 位元深度：距離 d 的最小可分辨深度差約 d²／(near × 2²⁴)
    const res = (d: number, near: number) => (d * d) / (near * 2 ** 24)
    expect(res(300, 0.1)).toBeGreaterThan(0.05) // 未分段：300 m 處約 5 cm
    expect(res(300, DEPTH_SPLIT * SPLIT_OVERLAP)).toBeLessThan(0.0002) // 分段：0.2 mm 以下
    expect(res(DEPTH_SPLIT, 0.1)).toBeLessThan(0.001) // 近景分界處 1 mm 以下
  })
})
