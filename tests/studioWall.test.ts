import { describe, expect, it } from 'vitest'
import { studioFloor } from '../src/campus/studioWall'
import { plazaLocal, plazaPoint } from '../src/campus/plazaWalk'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resolveMove } from '../src/campus/geometry'

const arc = (a:number,r:number) => plazaPoint(15.152+r*Math.sin(a),-1.939+r*Math.cos(a))
const radial = (p:ReturnType<typeof arc>) => {
  const {u,v} = plazaLocal(p.x,p.z)
  return {r:Math.hypot(u-15.152,v+1.939), a:Math.atan2(u-15.152,v+1.939)}
}

describe('圓桌外牆與環形步道', () => {
  it('舊網格的錯位牆環已清除，左右階梯間可沿三條不同半徑步行', () => {
    for (const r of [7.8,8.3,9]) for (let i=-110; i<=110; i++) {
      const p = arc(i/100,r)
      expect(floorAt(p.x,p.z,23.5)).toBeCloseTo(23.57-(r-7.1)*.158/5.69,2)
    }
  })
  for (const sign of [-1,1]) it(`斜向壓住${sign<0?'左':'右'}側玻璃仍能滑動，退開後不會吸回`, () => {
    let p = arc(sign*.36,7.61)
    for (let n=0;n<90;n++) {
      const {a} = radial(p)
      const target = arc(a+sign*.008,7.53)
      p = westStep(p,resolveMove(p,target,.9,[],undefined,23.55),23.55)
      const q = radial(p)
      expect(q.r).toBeGreaterThanOrEqual(7.579)
      expect(q.r).toBeLessThan(7.59)
      expect((q.a-a)*sign).toBeGreaterThan(.007)
    }
    const retreat = arc(radial(p).a,7.92)
    expect(resolveMove(p,retreat,.9,[],undefined,23.55)).toEqual(retreat)
  })
  it('中央開口、室內、兩端出入口和外圈低階各使用自己的碰撞與高度', () => {
    for (const offset of [-.45,0,.45]) {
      for(let v=4.8;v<7.5;v+=.05) expect(typeof studioFloor(15.152+offset,v,23.5)).toBe('number')
    }
    for (const a of [-1.2,-.9,-.3,.3,.9,1.2]) {
      const wall = arc(a,7.24)
      expect(floorAt(wall.x,wall.z,23.55)).toBeUndefined()
    }
    expect(studioFloor(15.152,2.773,23.59)).toBeNull()
    expect(studioFloor(15.152,-3.34,23.59)).toBeNull()
    expect(studioFloor(15.152,0,26.2)).toBeUndefined()
    for (const v of [10.8,11,11.4,12]) {
      const p = plazaPoint(15.15,v)
      expect(floorAt(p.x,p.z,23.5)).toBeDefined()
    }
  })
})
