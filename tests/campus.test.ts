import roads from '../src/campus/crowdRoads.json'
import { fromWest, shopWalk, studioWalk, libraryWalk, westStep, floorAt } from '../src/campus/westWalk'
import { describe, expect, it } from 'vitest'
import { BUILDINGS, DESTINATION, ORIGIN, ROUTE, START, buildingById, groundHeight, walkHeight } from '../src/campus/data'
import { LANDMARKS } from '../src/campus/landmarks'
import { isWalkable, pointInPolygon, resolveMove, resample, routeLength, samplePath } from '../src/campus/geometry'

/** 場景座標 → 經緯度（與 geo/build_site.py 相同的等距投影） */
function toLatLon(x: number, z: number): { lat: number; lon: number } {
  const lx = x + ORIGIN.ox
  const ly = ORIGIN.oy - z
  const k = 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180)
  return { lat: ORIGIN.lat + ly / 110574, lon: ORIGIN.lon + lx / k }
}

describe('真實座標', () => {
  it('主要建物質心與 OpenStreetMap 位置一致（誤差 < 約 10 公尺）', () => {
    // 期望值：OSM 建物節點平均（2026-10 下載）
    const expected: Record<string, [number, number]> = {
      C: [24.98948, 121.54891], // 傳播大廈
      A: [24.98958, 121.54737], // 大禮堂
      L: [24.99016, 121.54513], // 圖書館
      M: [24.98731, 121.54794], // 管院大樓
    }
    for (const [id, [lat, lon]] of Object.entries(expected)) {
      const b = buildingById(id)
      const ll = toLatLon(b.c.x, b.c.z)
      expect(Math.abs(ll.lat - lat) * 110574, `${id} 南北誤差`).toBeLessThan(10)
      expect(Math.abs(ll.lon - lon) * 100935, `${id} 東西誤差`).toBeLessThan(10)
    }
  })
  it('前校門到傳播大廈直線距離約 530 公尺', () => {
    const d = Math.hypot(DESTINATION.x - START.pos.x, DESTINATION.z - START.pos.z)
    expect(d).toBeGreaterThan(500)
    expect(d).toBeLessThan(560)
  })
  it('校舍彼此不重疊', () => {
    for (const a of BUILDINGS)
      for (const b of BUILDINGS) {
        if (a === b) continue
        expect(pointInPolygon(a.c, b.pts) && pointInPolygon(b.c, a.pts), `${a.id} / ${b.id}`).toBe(false)
      }
  })
  it('地面高程在合理範圍（海拔 8–32 公尺）', () => {
    for (const p of ROUTE) {
      const h = groundHeight(p.x, p.z)
      expect(h).toBeGreaterThan(8)
      expect(h).toBeLessThan(32)
    }
  })
})

describe('步行動線', () => {
  it('主動線每 1 公尺都可站立（半徑 0.9 公尺）', () => {
    const total = routeLength(ROUTE)
    expect(total).toBeGreaterThan(600)
    for (let s = 0; s <= total; s += 1) {
      const { p } = samplePath(ROUTE, s)
      expect(isWalkable(p, 0.9), `route blocked at s=${s} (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`).toBe(true)
    }
  })
  it('依碰撞規則逐步行走可從前校門走到傳播大廈', () => {
    let pos = { ...START.pos }
    const total = routeLength(ROUTE)
    for (let s = 0; s <= total; s += 0.5) {
      const { p } = samplePath(ROUTE, s)
      pos = resolveMove(pos, p, 0.9)
    }
    expect(Math.hypot(pos.x - DESTINATION.x, pos.z - DESTINATION.z)).toBeLessThan(2)
  })
  it('起點、終點與每個地標站點都可以站立', () => {
    expect(isWalkable(START.pos)).toBe(true)
    expect(isWalkable(DESTINATION)).toBe(true)
    expect(LANDMARKS.filter(l => /^\d{2}$/.test(l.num))).toHaveLength(21)
    expect(LANDMARKS.filter(l => l.num.startsWith('S')).map(l => l.num)).toEqual(['S1', 'S2'])
    for (const l of LANDMARKS) expect(isWalkable(l.spot), `${l.num} ${l.name}`).toBe(true)
  })
})


describe('合作導覽實際步行地面', () => {
  for (const [name, path] of Object.entries({ 商店街: shopWalk, 圓桌直播間: studioWalk, 圖書館折返梯: libraryWalk })) {
    for (const reverse of [false, true]) it(`${name}每 10 公分${reverse ? '回程' : '去程'}可通行`, () => {
      const points = resample(reverse ? [...path].reverse() : path, 0.1)
      let pos = points[0]
      let h = walkHeight(pos.x, pos.z)
      for (const p of points) {
        const where = `${name} ${p.x.toFixed(2)}, ${p.z.toFixed(2)} (高 ${h.toFixed(2)})`
        const next = westStep(pos, resolveMove(pos, p, 0.9), h)
        expect(next, where).toEqual(p)
        const y = floorAt(p.x, p.z, h)
        expect(y, where).toBeDefined()
        expect(Math.abs(y! - h), where).toBeLessThan(0.62)
        pos = next
        h = walkHeight(pos.x, pos.z, h)
      }
      if (name === '圖書館折返梯' && !reverse) expect(h).toBeCloseTo(34.5 + 7.85)
    })
  }
})


describe('新校內地形與模型一致', () => {
  it('同一平面位置的店面和上層人行道相隔逾五公尺，依角色所在樓層判斷', () => {
    const { x, z } = fromWest(45, -39.6)
    const shop = walkHeight(x, z, 25.8)
    const deck = walkHeight(x, z, 31.6)
    expect(shop).toBeCloseTo(25.75, 1)
    expect(deck - shop).toBeGreaterThan(5)
    expect(walkHeight(x, z, deck)).toBe(deck)
    expect(walkHeight(x, z, shop)).toBe(shop)
  })
  it('圖書館每段折返梯都有連上的落地平台', () => {
    for (const [a, b, height] of [[60.3,-83.6,26.62],[57.16,-83.38,27.57],[59.73,-87.71,30.2],[54.72,-87.96,32.8],[56.55,-92.82,34.5]]) {
      const {x,z} = fromWest(a,b)
      expect(Math.abs(walkHeight(x,z) - (height + 7.85))).toBeLessThan(0.16)
    }
  })
})

it('校內西區 NPC 每條路徑均連續，不能穿牆或忽然換層', () => {
  const stops: Record<string, number[]> = roads.stops
  for (const { a, b, path } of roads.roads) {
    if (stops[a][0] < -199 || stops[a][0] > -31) continue
    const line = [stops[a], ...path, stops[b]].map(([x, z]) => ({x, z}))
    let h = walkHeight(line[0].x, line[0].z)
    for (const p of resample(line, 0.1)) {
      const where = `${a} → ${b} (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`
      if (p.x < -46 || p.z > -29 && p.x <= -31) expect(isWalkable(p, 0.49), where).toBe(true)
      const y = walkHeight(p.x, p.z, h)
      expect(Math.abs(y - h), where).toBeLessThan(0.48)
      h = y
    }
  }
})
