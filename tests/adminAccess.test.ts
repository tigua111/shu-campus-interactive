import { describe, expect, it } from 'vitest'
import { adminPoint as p, adminFloor } from '../src/campus/adminAccess'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resample } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'

const rails=new RailIndex(surveyRails.west)
describe('行政大樓正門與大廳',()=>{
  for(const u of [-3.8,0,3.8]) it(`從柱間 ${u} m 走進大廳、繞過告示再走出`,()=>{
    const path=[p(u,5),p(u,2.1),p(0,2.1),p(0,-2),p(0,-5.8),p(1.8,-6),p(1.8,-8.2),p(-1.8,-8.2),p(-1.8,-6),p(0,-5.8),p(0,2.1),p(u,2.1),p(u,5)]
    let prev=path[0], h=32.21
    for (const q of resample(path,.05)) {
      expect(rails.move(prev,q,h)).toEqual(q)
      expect(westStep(prev,q,h)).toEqual(q)
      h=floorAt(q.x,q.z,h)!
      expect(Math.abs(h-32.21)).toBeLessThan(.02)
      prev=q
    }
  })
  it('四柱、門框、花盆、室內設施和後牆保留碰撞',()=>{
    for(const [u,v] of [[-6.06,3.73],[-2.01,3.73],[2.03,3.73],[5.97,3.73],[1.1,.15],[3.38,.6],[0,-7.2],[3.9,-4],[0,-9.8]]) {
      const {x,z}=p(u,v)
      expect(floorAt(x,z,32.21)).toBeUndefined()
    }
  })
  it('不覆蓋其他樓層',()=>{
    const {x,z}=p(0,-3)
    expect(adminFloor(x,z,26.2)).toBeUndefined()
    expect(adminFloor(x,z,32.21)).toBeCloseTo(32.207)
  })
})
