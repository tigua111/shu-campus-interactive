import { describe, expect, it } from 'vitest'
import { BUILDINGS, NEIGHBORS, groundHeight, walkHeight } from '../src/campus/data'
import { pointInPolygon } from '../src/campus/geometry'
import * as THREE from 'three'
import { ANGLES, CINE_TOTAL, SHOTS, cinePose, veilAt } from '../src/campus/cinema'

const base = (pts: { x: number; z: number }[]) => Math.min(...pts.map(p => groundHeight(p.x, p.z)))
const solids = [
  ...BUILDINGS.map(b => ({ name: b.name, pts: b.pts, top: base(b.pts) + b.h })),
  ...NEIGHBORS.map(n => ({ name: n.id, pts: n.pts, top: base(n.pts) + n.h })),
]

describe('電影導覽時間軸', () => {
  it('鏡頭首尾相接，總長與配樂一致（約 2 分 50 秒）', () => {
    expect(SHOTS[0].t0).toBe(5)
    for (let i = 1; i < SHOTS.length; i++) expect(SHOTS[i].t0).toBe(SHOTS[i - 1].t1)
    expect(SHOTS[SHOTS.length - 1].t1).toBe(CINE_TOTAL)
    expect(Math.abs(CINE_TOTAL - 169.48)).toBeLessThan(0.3)
  })
  it('字幕都是繁體中文且不空白', () => {
    for (const s of SHOTS) {
      if (!s.cap) continue
      expect(s.cap.title.length).toBeGreaterThan(1)
      expect(s.cap.text).toMatch(/[\u4e00-\u9fff]/)
      expect(s.cap.text).not.toMatch(/[们这为来说门车观讯]/)
    }
  })
  it('開場與片尾全黑、轉場淡黑', () => {
    expect(veilAt(0)).toBe(0)
    expect(veilAt(3)).toBe(1)
    expect(veilAt(12)).toBe(0)
    expect(veilAt(CINE_TOTAL - 0.5)).toBe(1)
    expect(veilAt(28 - 0.05)).toBeGreaterThan(0.8)
  })
  it('機位不鑽進地形、建築或鄰房', () => {
    const report: string[] = []
    const bad: string[] = []
    for (const sp of ANGLES) {
      const id = `${SHOTS[sp.shot].id}#${sp.index + 1}`
      let minClear = Infinity
      for (let t = sp.t0; t <= sp.t1 - 0.01; t += 0.1) {
        const p = cinePose(t).pos
        const floor = sp.angle.inside ? walkHeight(p.x, p.z) : groundHeight(p.x, p.z)
        const c = p.y - floor
        minClear = Math.min(minClear, c)
        if (c < 1.2) bad.push(`${id} t=${t.toFixed(1)} 離地 ${c.toFixed(2)}`)
        for (const b of solids) if (p.y < b.top + 1 && pointInPolygon({ x: p.x, z: p.z }, b.pts)) bad.push(`${id} t=${t.toFixed(1)} 在 ${b.name} 裡`)
      }
      report.push(`${id}: 最小離地 ${minClear.toFixed(1)} m`)
    }
    console.log(report.join('\n'))
    expect(bad.slice(0, 12)).toEqual([])
  })
  it('每個介紹地點都有多個角度，角度首尾相接、每段至少 2.5 秒', () => {
    for (let i = 0; i < SHOTS.length; i++) {
      const s = SHOTS[i]
      const spans = ANGLES.filter(a => a.shot === i)
      expect(spans[0].t0).toBe(s.t0)
      expect(spans[spans.length - 1].t1).toBe(s.t1)
      for (let k = 1; k < spans.length; k++) expect(spans[k].t0).toBe(spans[k - 1].t1)
      for (const a of spans) expect(a.t1 - a.t0).toBeGreaterThanOrEqual(2.5)
      // 隧道內是一條連續推軌；其餘有字幕的地點都要換角度
      if (s.cap && s.id !== 'tunnel') expect(spans.length, s.id).toBeGreaterThanOrEqual(2)
    }
  })
  /** 時間 t 的 16:9 畫面中 target 的位置（−1～1；上下各約 12% 被電影黑邊蓋住，|y| 要小於 0.75 才看得到） */
  const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 2000)
  const sees = (t: number, target: THREE.Vector3) => {
    const p = cinePose(t)
    cam.fov = p.fov
    cam.position.copy(p.pos)
    cam.lookAt(p.look)
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    const v = target.clone().project(cam)
    return { p, inFrame: v.z < 1 && Math.abs(v.x) < 0.85 && Math.abs(v.y) < 0.7, v }
  }
  it('舍我樓：每個角度都從西側拍，正對圓柱塔上的「舍我樓」字樣', () => {
    const sign = new THREE.Vector3(-1.25, 55.5, -43) // 字樣中心，面向西（−x）
    const i = SHOTS.findIndex(s => s.id === 'shewo')
    for (const sp of ANGLES.filter(a => a.shot === i)) {
      for (let t = sp.t0 + 0.05; t < sp.t1; t += 0.25) {
        const { p, inFrame, v } = sees(t, sign)
        expect(p.pos.x, `t=${t.toFixed(2)} 鏡頭在字樣西側`).toBeLessThan(sign.x - 20)
        // 與字樣法線（−x）的夾角不超過 60°：看得到字，不是斜斜擦過
        const toCam = p.pos.clone().sub(sign).normalize()
        expect(THREE.MathUtils.radToDeg(Math.acos(-toCam.x)), `t=${t.toFixed(2)} 入射角`).toBeLessThan(60)
        expect(inFrame, `t=${t.toFixed(2)} 字樣在畫面內 (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`).toBe(true)
      }
    }
  })
  it('管院：每個角度都從北側噴水池廣場拍，噴水池在畫面內', () => {
    const fountain = new THREE.Vector3(176, groundHeight(176, 210.5) + 1, 210.5)
    const i = SHOTS.findIndex(s => s.id === 'management')
    for (const sp of ANGLES.filter(a => a.shot === i)) {
      for (let t = sp.t0 + 0.05; t < sp.t1; t += 0.25) {
        const { p, inFrame, v } = sees(t, fountain)
        expect(p.pos.z, `t=${t.toFixed(2)} 鏡頭在管院北側`).toBeLessThan(214)
        expect(inFrame, `t=${t.toFixed(2)} 噴水池在畫面內 (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`).toBe(true)
      }
    }
  })
})
