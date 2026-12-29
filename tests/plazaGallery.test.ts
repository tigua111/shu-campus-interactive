import { describe, it, expect } from 'vitest'
import { plazaPoint as at, plazaLocal } from '../src/campus/plazaWalk'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resample, resolveMove } from '../src/campus/geometry'

const rails = new RailIndex(surveyRails.west)
function height(u:number,v:number,h:number) {
  const {x,z} = at(u,v)
  return floorAt(x,z,h)
}

describe('圓桌上層長廊與右側出口', () => {
  for (const v of [.35,.81,1.24]) it(`右梯 ${v} m 線可經階頂轉彎，走完整條長廊並從左梯下樓與折返`, () => {
    const route = [at(15.15,9.4),at(20.6,8.2),at(23.5,5.3),at(23.5,v),at(32.45,v),
      at(32.45,-1.8),at(-1.58,-1.8),at(-1.58,.81),at(7.55,.81),at(7.55,5.5)]
    let p = route[0], h = floorAt(p.x,p.z)!
    for (const dest of resample([...route,...route.slice(0,-1).reverse()],.075)) {
      const q = rails.move(p,dest,h)
      const next = rails.move(p,westStep(p,resolveMove(p,q,.9,[],undefined,h),h),h,false)
      const {u,v} = plazaLocal(dest.x,dest.z)
      expect(Math.hypot(next.x-dest.x,next.z-dest.z),`u=${u} v=${v} h=${h}`).toBeLessThan(.001)
      const y = floorAt(next.x,next.z,h)!
      expect(Math.abs(y-h)).toBeLessThan(.27)
      if (v < -1 || u > 31.11) expect(y).toBeCloseTo(26.20,3)
      h = y
      p = next
    }
    expect(h).toBeCloseTo(floorAt(route[0].x,route[0].z)!,2)
  })
  it('同一位置下層能進圓桌，上層可經過，不會跨樓層吸附', () => {
    expect(height(15.15,0,23.58)).toBeCloseTo(23.58,1)
    expect(height(15.15,0,26.2)).toBeCloseTo(26.2,2)
    for (const u of [6,15,24,33]) {
      for (let v=-1; v>=-5.8; v-=.1) expect(height(u,v,26.2)).toBeCloseTo(26.2,2)
      expect(height(u,-6.1,26.2)).toBeUndefined()
    }
    for (const [u,v] of [[30.6,-4],[31.6,1.65],[28,.1],[15,2.16],[10.6,1.36],[20.5,1.36]]) {
      expect(height(u,v,26.2)).toBeUndefined()
    }
  })
  it('補上的兩面護牆阻擋衝刺，但不封住梯頂或下層', () => {
    for (const [u,v,a,b] of [[33,1,33,2.3],[35,-2,36.7,-2]]) {
      const p = at(u,v), q = at(a,b)
      expect(rails.move(p,q,26.2)).not.toEqual(q)
      expect(rails.move(p,q,23.5)).toEqual(q)
    }
    expect(rails.move(at(30.8,.8),at(33,.8),26.2)).toEqual(at(33,.8))
  })
})
