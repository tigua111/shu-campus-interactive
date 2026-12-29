import { expect, describe, it } from 'vitest'
import { stairPoint as s, stairLocal } from '../src/campus/libraryRoute'
import { plazaPoint as p } from '../src/campus/plazaWalk'
import { westStep, floorAt } from '../src/campus/westWalk'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'
import { resample } from '../src/campus/geometry'

const index = new RailIndex(surveyRails.west)
const side=[s(-.6,0),s(3.55,0),s(4.78,.21),s(4.99,1.84),s(3.73,1.81),s(.4,2.04),s(-1.78,2.71),s(-1.86,4.09),s(-1.18,6.58),s(-1.11,7.42),s(1.25,7.37),s(3.73,7.36)]
const east=[p(22.53,.86),p(24.78,.86),p(31.07,.86)]
const west=[p(7.95,.61),p(6.33,.61),p(-.1,.76)]
describe('外梯與紅磚梯的建模銜接',()=>{
  for (const [label,path,top,bottom] of [['圖書館',side,32,26.2],['東側紅磚梯',east,23.55,26.2],['西側紅磚梯',west,23.55,26.2]] as const) {
    for (const reverse of [true,false]) it(label+(reverse?'折返':'去程'),()=>{
      const nodes=resample(reverse?[...path].reverse():path,.055)
      let prev=nodes[0], h:number=reverse?bottom:top
      for(const q of nodes) {
        const info=JSON.stringify([q,stairLocal(q.x,q.z),h])
        expect(index.contains(q,h),info).toBe(false)
        expect(westStep(prev,q,h),info).toEqual(q)
        const level=floorAt(q.x,q.z,h)
        expect(level,info).toBeDefined()
        expect(Math.abs(level!-h),info).toBeLessThan(.31)
        prev=q;h=level!
      }
      expect(Math.abs(h-(reverse?top:bottom))).toBeLessThan(.09)
    })
  }
  it('兩層走道共用平面座標仍分層',()=>{
    const q=s(-1.82,4.1)
    expect(floorAt(q.x,q.z,28)).toBeLessThan(28.36)
    expect(floorAt(q.x,q.z,32)).toBeGreaterThan(32)
  })
  it('長椅、導覽牆和立柱不可穿越',()=>{
    for (const [x,z] of [[-111.12,-32.36],[-113.13,-34.14],[-113.15,-35.53]]) expect(index.contains({x,z},31.95)).toBe(true)
  })
})
