import { describe, expect, it } from 'vitest'
import { surveyRails } from '../src/campus/surveyRails'
import { RailIndex } from '../src/campus/railCollision'
import { stairPoint } from '../src/campus/libraryRoute'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resample } from '../src/campus/geometry'

const rails=new RailIndex(surveyRails.west)
describe('圖書館棚架下的平面通路',()=>{
  for(const lane of [-1.25,-.75,-.4]) it(`通過原末節玻璃與短椅，偏移 ${lane} m`,()=>{
    const a=stairPoint(lane,0), b=stairPoint(lane,-3.8)
    let p=a, h=32
    for(const q of resample([a,b,a],.05)) {
      expect(rails.move(p,q,h)).toEqual(q)
      expect(westStep(p,q,h)).toEqual(q)
      h=floorAt(q.x,q.z,h)!
      expect(Math.abs(h-31.95)).toBeLessThan(.12)
      p=q
    }
  })
  it('兩旁支柱、相鄰玻璃和其他座椅仍然擋人',()=>{
    for(const [x,z] of [[-111.852,-31.239],[-109.784,-32.46],[-108.406,-33.276],[-108,-34.17]]) {
      expect(rails.contains({x,z},31.95)).toBe(true)
    }
  })
})
