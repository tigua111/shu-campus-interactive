import { describe, expect, it } from 'vitest'
import { Scene } from 'three'
import { RailIndex, worldRails, type Rail } from '../src/campus/railCollision'
import { builtRails } from '../src/campus/builtRails'
import { surveyRails } from '../src/campus/surveyRails'
import { resample, type Obstacle } from '../src/campus/geometry'
import { walkHeight } from '../src/campus/data'
import { floorAt, libraryWalk, shopWalk, studioWalk, westStep } from '../src/campus/westWalk'
import { Pavement } from '../src/campus/crowdNav'
import map from '../src/campus/crowdRoads.json'

const groups = { ...surveyRails, native: builtRails(new Scene()) }
const campus = new RailIndex(Object.values(groups).flat())
const point = (x:number,z:number) => ({x,z})

describe('全校欄杆連續碰撞', () => {
  for (const [name,lines] of Object.entries(groups)) it(`${name} 各段頭、中、尾雙向衝刺都不能穿過`, () => {
    expect(lines.length).toBeGreaterThan(0)
    for (const line of lines) {
      expect(line.every(Number.isFinite)).toBe(true)
      const [x,y,z,X,Y,Z,r] = line
      const len = Math.hypot(X-x,Z-z)
      expect(len).toBeGreaterThan(0)
      const nx = (z-Z)/len, nz = (X-x)/len
      const rail = new RailIndex([line])
      for (const t of [.01,.5,.99]) for (const sign of [-1,1]) {
        const a = x+(X-x)*t, b = z+(Z-z)*t, h = y+(Y-y)*t-1
        const p = rail.move(point(a+nx*sign,b+nz*sign),point(a-nx*sign,b-nz*sign),h)
        expect(((p.x-a)*nx+(p.z-b)*nz)*sign).toBeCloseTo(.25+r,4)
      }
    }
  })
  const bend: Rail[] = [[0,11,0,4,11,0,.05],[4,11,0,4,11,4,.05]]
  const rails = new RailIndex(bend)
  it('斜撞後沿欄杆滑動，在內轉角停住且能退回', () => {
    const hit = rails.move(point(1,1),point(6,-1),10)
    expect(hit.x).toBeCloseTo(3.7,3)
    expect(hit.z).toBeCloseTo(.3,3)
    expect(rails.move(hit,point(1,1),10)).toEqual(point(1,1))
  })
  it('圓形端點不留缺口，端點以外仍能通行', () => {
    expect(rails.move(point(-.1,1),point(-.1,-1),10,false).z).toBeGreaterThan(.27)
    expect(rails.move(point(-.35,1),point(-.35,-1),10)).toEqual(point(-.35,-1))
  })
  it('圖書館同一平面位置只擋相應樓層；上層玻璃下方仍可穿行', () => {
    const mid = point((-111.253-104.522)/2,(-46.677-34.23)/2)
    expect(campus.contains(mid,38.05)).toBe(true)
    expect(campus.contains(mid,31.95)).toBe(false)
    expect(campus.contains(point(-117.511,-43.219),35.42)).toBe(true)
    expect(campus.contains(point(-111.693,-40.669),33.1)).toBe(true)
    expect(campus.contains(point(-109.23,-42.001),33.1)).toBe(true)
  })
  it('圖書館外梯可下到轉角再折返，左右扶手仍能阻擋', () => {
    const at = (u:number,v:number) => point(-109.55+.852*u+.523*v,-30.98-.523*u+.852*v)
    const path = [at(-.5,0),at(3.5,0),at(4.35,.46),at(4.88,.62),at(4.88,2)]
    let p = path[0], h = 32
    for (const route of [path,[...path].reverse()]) {
      for (const q of resample(route,.05)) {
        expect(westStep(p,q,h)).toEqual(q)
        expect(campus.move(p,q,h)).toEqual(q)
        h = floorAt(q.x,q.z,h)!
        expect(Number.isFinite(h)).toBe(true)
        p = q
      }
      expect(h).toBeCloseTo(route === path ? 29.79 : 32,1)
    }
    for (const sign of [-1,1]) {
      const mid = at(2.2,0), other = at(2.2,1.2*sign)
      const hit = campus.move(mid,other,walkHeight(mid.x,mid.z))
      expect(Math.hypot(hit.x-mid.x,hit.z-mid.z)).toBeCloseTo(.595,1)
    }
  })
  it('NPC 與玩家共用校園邊界，其他場景不受影響', () => {
    const obstacles: Obstacle[] = []
    worldRails.set(obstacles,rails)
    expect(new Pavement(obstacles).rails?.contains(point(2,0),10)).toBe(true)
    expect(new Pavement([]).rails).toBeUndefined()
  })
  for (const [name,path] of Object.entries({圖書館:libraryWalk,商店街:shopWalk,圓桌:studioWalk})) {
    it(`${name} 小地圖去回路線均不穿過欄杆`, () => {
      for (const route of [path,[...path].reverse()]) {
        let p = route[0], h = walkHeight(p.x,p.z)
        for (const q of resample(route,.08)) {
          const next = campus.move(p,q,h)
          expect(Math.hypot(next.x-q.x,next.z-q.z),`${q.x}, ${q.z} @ ${h}`).toBeLessThan(1e-5)
          p = q; h = walkHeight(p.x,p.z,h)
        }
      }
    })
  }
  it('NPC 路線避開欄杆與轉角', () => {
    const stops: Record<string, number[]> = map.stops
    for (const {a,b,path} of map.roads) {
      const route = [stops[a],...path,stops[b]].map(([x,z])=>point(x,z))
      let h = walkHeight(route[0].x,route[0].z)
      for (const q of resample(route,.12)) {
        h = walkHeight(q.x,q.z,h)
        if (campus.contains(q,h)) throw Error(`${a} → ${b}: ${q.x}, ${q.z} @ ${h}`)
      }
    }
  })
})
