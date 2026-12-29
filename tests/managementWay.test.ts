import { describe, expect, it } from 'vitest'
import { managementRoutes, PATHS, streetLift, walkHeight } from '../src/campus/data'
import { isWalkable, resample, resolveMove, routeLength } from '../src/campus/geometry'
import { route, stops } from '../src/campus/crowdNav'
import { landing, offset, sections } from '../src/campus/managementWay'
import { streets } from '../src/campus/data'

describe('後校門、傳院與管院', () => {
  for (const [id, points] of Object.entries(managementRoutes)) {
    it(`${id} 往返不切過建築，終點在噴水池廣場`, () => {
      expect(points.at(-1)).toEqual(stops.fountain)
      for (const path of [points, [...points].reverse()]) {
        let at = path[0]
        let h = walkHeight(at.x, at.z)
        for (const p of resample(path, .35)) {
          const q = resolveMove(at, p, .9)
          const next = walkHeight(q.x, q.z, h)
          if (Math.abs(next - h) > .18 || Math.hypot(q.x - p.x, q.z - p.z) > .001 || !isWalkable(p,.9)) {
            throw Error(`${id}: ${p.x}, ${p.z}, floor ${h} → ${next}`)
          }
          h = next
          at = q
        }
      }
    })
  }
  it('內街比木柵路短，且 NPC 可以從後門前往管院再返回', () => {
    expect(routeLength(managementRoutes.outer) - routeLength(managementRoutes.shortcut)).toBeGreaterThan(65)
    expect(route('back', 'management').at(-1)).toEqual(stops.management)
    expect(route('management', 'back').at(-1)).toEqual(stops.back)
    expect(route('back','fountain').some(p => p.z > 130 && p.x > 235)).toBe(true)
  })
  it('迴車彎與下坡外側鋪面沒有斷開的三角縫', () => {
    for (const road of streets.filter(r => r.id==='shiyuan' || r.id==='muzha')) {
      const line = sections(road)
      for (let i=1;i<line.length;i++) {
        const a = offset(line[i-1],line[i-1].half+1)
        const b = offset(line[i],line[i].half+1)
        const x=(a.x+b.x)/2,z=(a.z+b.z)/2
        if (!streetLift(x,z)) throw Error(`missing pavement at ${x}, ${z}`)
      }
    }
  })
  it('體育館側斜坡兩端接平，步道不穿過舊護欄', () => {
    const {x,start,end,top,bottom}=landing
    expect(walkHeight(x,start)).toBeCloseTo(top)
    expect(walkHeight(x,end)).toBeCloseTo(bottom)
    expect((top-bottom)/(end-start)).toBeLessThan(.08)
    const link = PATHS.find(p=>p.id==='mg-landing')!
    for (const p of resample(link.pts,.25)) expect(isWalkable(p,.9)).toBe(true)
  })
})
