import { describe, expect, it } from 'vitest'
import { plazaLocal, plazaPoint } from '../src/campus/plazaWalk'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resample, resolveMove } from '../src/campus/geometry'
import { walkHeight } from '../src/campus/data'

const point = plazaPoint
function floor(u: number, v: number) {
  const {x,z} = point(u,v)
  return floorAt(x,z,24)
}

describe('圓桌旁紅磚梯與學務處', () => {
  const route = [point(15.16,5.04), point(15.06,9.73), point(9,9.5), point(7.48,5),
    point(7.48,0.82), point(3,0.82), point(-2.5,0.82), point(-2.68,-4.9)]
  for (const reverse of [false,true]) {
    it(reverse ? '從上層平台下樓回到圓桌' : '由圓桌繞過花台，經兩段樓梯抵達上層平台', () => {
      const nodes = resample(reverse ? [...route].reverse() : route, .075)
      let p = nodes[0]
      let height = walkHeight(p.x,p.z)
      for (const dest of nodes.slice(1)) {
        const next = westStep(p,resolveMove(p,dest,.9,[],undefined,height),height)
        expect(Math.hypot(next.x-dest.x,next.z-dest.z),JSON.stringify(plazaLocal(dest.x,dest.z))).toBeLessThan(.001)
        const h = walkHeight(next.x,next.z,height)
        expect(Math.abs(h-height)).toBeLessThan(.35)
        p = next
        height = h
      }
      expect(height).toBeCloseTo(reverse ? 23.58 : 26.20,1)
    })
  }
  it('路燈位於磚牆外，梯頂入口與外側走廊保持暢通', () => {
    for (const v of [.29, .81, 1.27, -1.2]) {
      for (let u=-1; u<2; u+=.05) expect(floor(u,v)).toBeDefined()
    }
    expect(floor(1.5,-.64)).toBeUndefined()
    expect(floor(1.5,-1.15)).toBeCloseTo(26.2,2)
  })
  it('每一級踏面與模型相符，中央平台水平', () => {
    for (let i=0; i<9; i++) {
      expect(floor((i+.5)*2.56/9,.81)).toBeCloseTo(26.20-i*1.38/9,3)
      expect(floor(3.42+(i+.5)*2.98/9,.81)).toBeCloseTo(24.82-i*1.28/9,3)
    }
    expect(floor(2.61,.81)).toBeCloseTo(24.82,3)
    expect(floor(3.39,.81)).toBeCloseTo(24.82,3)
  })
  it('兩段梯側與中間平台護牆均不能以每幀半公尺的速度穿過', () => {
    for (let u=.1; u<=6.4; u+=.1) {
      for (const sign of [-1,1]) {
        const p = point(u,.81+sign*.47)
        const height = floorAt(p.x,p.z,24)!
        expect(height).toBeDefined()
        for (const drift of [-.15,0,.15]) {
          const target = point(u+drift,.81+sign*.94)
          const next = westStep(p,resolveMove(p,target,.9,[],undefined,height),height)
          const {v} = plazaLocal(next.x,next.z)
          expect(v).toBeGreaterThan(.265)
          expect(v).toBeLessThan(1.305)
        }
      }
    }
  })
  it('花台、鐵門、磚牆背面與階梯轉角都不能站入', () => {
    for (const [u,v] of [[5,4.3],[2,2.64],[-.53,4.2],[-.58,2.8],[-.5,1.6],[-2,5.2],[3,-.2],[6.6,1.72]]) {
      expect(floor(u,v),`${u},${v}`).toBeUndefined()
    }
    expect(floor(.4,4.24)).toBeDefined()
    expect(floor(3,-.85)).toBeCloseTo(26.2,2)
  })
})
