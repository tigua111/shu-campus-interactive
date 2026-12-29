import { describe, expect, it } from 'vitest'
import { BUILDINGS, NEIGHBORS, groundHeight, walkHeight } from '../src/campus/data'
import { pointInPolygon } from '../src/campus/geometry'
import { librarySideFloor } from '../src/campus/libraryRoute'
import { lowerShop } from '../src/campus/shopWalk'
import { TourCast, scenes } from '../src/campus/tourCast'
import * as THREE from 'three'
import { ANGLES, CINE_TOTAL, SHOTS, cinePose, veilAt } from '../src/campus/cinema'

const base = (pts: { x: number; z: number }[]) => Math.min(...pts.map(p => groundHeight(p.x, p.z)))
const solids = [
  ...BUILDINGS.map(b => ({ id: b.id, name: b.name, pts: b.pts, top: base(b.pts) + b.h })),
  ...NEIGHBORS.map(n => ({ id: n.id, name: n.id, pts: n.pts, top: base(n.pts) + n.h })),
]

describe('電影導覽時間軸', () => {
  it('鏡頭首尾相接，總長與配樂一致（約 2 分 50 秒）', () => {
    expect(SHOTS[0].t0).toBe(5)
    for (let i = 1; i < SHOTS.length; i++) expect(SHOTS[i].t0).toBe(SHOTS[i - 1].t1)
    expect(SHOTS[SHOTS.length - 1].t1).toBe(CINE_TOTAL)
    expect(Math.abs(CINE_TOTAL - 169.48)).toBeLessThan(0.3)
  })
  it('商店街四鏡、圖書館從立面走到入口，移除廣電、恢復地點圖說', () => {
    expect(SHOTS.some(s => s.id === 'media')).toBe(false)
    expect(SHOTS.find(s => s.id === 'shops')?.angles).toHaveLength(4)
    const library = SHOTS.find(s => s.id === 'library')!
    expect(library.angles).toHaveLength(3)
    for (let t = library.t0; t < library.t1; t += 0.25) {
      const {pos,look} = cinePose(t)
      expect(look.y - pos.y).toBeGreaterThan(-1)
      expect(look.z).toBeLessThan(-48)
    }
    for (const s of SHOTS) {
      if (s.id==='aerial'||s.id==='finale') continue
      expect(s.cap?.title).toBeTruthy()
      expect(s.cap?.text).toBeTruthy()
      expect(cinePose(s.t0+2).capOn).toBe(true)
    }
  })
  it('每個鏡頭都要移動實機 3D 相機；不得定點變焦或用相片平移', () => {
    for (const {angle, t0, t1} of ANGLES) {
      expect(angle.pos.length).toBeGreaterThanOrEqual(2)
      const start = cinePose(t0, 16/9, true).pos.clone()
      expect(cinePose(t1-.01, 16/9, true).pos.distanceTo(start),`t=${t0}`).toBeGreaterThan(1)
    }
    const tunnel=ANGLES.filter(a=>SHOTS[a.shot].id==='tunnel')
    expect(tunnel).toHaveLength(1)
    const start = cinePose(38).pos.clone()
    expect(cinePose(46.99).pos.distanceTo(start)).toBeGreaterThan(70)
  })
  it('導覽學生跟隨時間行走，跳轉可重現，未安排演員的鏡頭清空', () => {
    const cast = new TourCast()
    const state = (t: number) => cast.sample(t).map(w => [w.pos.x,w.pos.z,w.y,w.distance])
    const covered = ANGLES.filter(a => cast.sample((a.t0+a.t1)/2).length > 0).map(a => SHOTS[a.shot].id)
    expect(covered).toEqual(expect.arrayContaining(['gate','tunnel','shops','speech','plaza','auditorium','management']))
    for (const [a,b,paths] of scenes) {
      expect(ANGLES.some(s => s.t0 === a)).toBe(true)
      expect(ANGLES.some(s => s.t1 === b)).toBe(true)
      const initial = state(a)
      expect(initial).toHaveLength(paths.length)
      const after = state(a + 1)
      for (let i = 0; i < paths.length; i++) {
        expect(after[i][3] - initial[i][3]).toBeGreaterThan(1)
        expect(Math.hypot(after[i][0]-initial[i][0], after[i][1]-initial[i][1])).toBeGreaterThan(1)
      }
      expect(state(72)).toEqual([])
      expect(state(a)).toEqual(initial)
    }
  })
  it('學生不穿過相機或彼此；校門切到隧道時延續步伐', () => {
    const cast = new TourCast()
    let clearance = Infinity
    for (const [a,b] of scenes) {
      for (let t=a; t<b; t+=1/30) {
        const p = cinePose(t).pos
        const walkers = cast.sample(t)
        for (const w of walkers) {
          clearance = Math.min(clearance, Math.hypot(p.x-w.pos.x, p.z-w.pos.z))
          for (const u of walkers) if (u !== w) clearance = Math.min(clearance, Math.hypot(u.pos.x-w.pos.x, u.pos.z-w.pos.z))
        }
      }
    }
    expect(clearance).toBeGreaterThan(.6)
    const before = cast.sample(37.99).map(w => [w.id,w.pos.x,w.pos.z])
    expect(before.length).toBeGreaterThan(0)
    const after = cast.sample(38)
    expect(after).toHaveLength(before.length)
    after.forEach((w,i) => {
      expect(w.id).toBe(before[i][0])
      expect(Math.hypot(w.pos.x-before[i][1],w.pos.z-before[i][2])).toBeLessThan(.02)
    })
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
        // The hillside above these two shop interiors is not the lower retail floor.
        const store = SHOTS[sp.shot].id === 'shops' && sp.index >= 2
        const deck = SHOTS[sp.shot].id === 'library' && sp.index > 0
        const floor = store ? lowerShop(p.x, p.z) : deck ? librarySideFloor(p.x, p.z, p.y-1.6)
          : sp.angle.inside ? walkHeight(p.x, p.z, p.y-1.6) : groundHeight(p.x, p.z)
        if (deck) expect(floor).toBe(38.05)
        if (floor == null) throw new Error(`${id} 鏡頭在牆內或店外`)
        const c = p.y - floor
        minClear = Math.min(minClear, c)
        if (c < 1.2) bad.push(`${id} t=${t.toFixed(1)} 離地 ${c.toFixed(2)}`)
        for (const b of solids) {
          // The surveyed bridge runs through the obsolete solid L1 footprint.
          if (deck && floor === 38.05 && b.id === 'L1') continue
          // The ADM footprint includes the upper deck. lowerShop checks walls and counters below.
          if (store && b.id === 'ADM' && p.y < 29 && floor < 27) continue
          if (p.y < b.top + 1 && pointInPolygon({ x: p.x, z: p.z }, b.pts)) bad.push(`${id} t=${t.toFixed(1)} 在 ${b.name} 裡`)
        }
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
      if (s.id !== 'tunnel' && s.id !== 'finale') expect(spans.length, s.id).toBeGreaterThanOrEqual(2)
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
