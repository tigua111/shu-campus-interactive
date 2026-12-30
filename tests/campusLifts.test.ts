import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { CampusWorld } from '../src/campus/world'
import { walkHeight, type Vec2 } from '../src/campus/data'
import { floorAt, westStep } from '../src/campus/westWalk'
import { resample, resolveMove } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'
import { accessStep } from '../src/campus/accessWalk'
import { campusLifts, finishCampusLifts, liftBlocked, liftCabin, liftFloor, setCabinVisible } from '../src/campus/campusLifts'

const rails = new RailIndex(surveyRails.west)
function walk(from:Vec2,to:Vec2,y:number) {
  const q=resolveMove(from,rails.move(from,to,y),.9,[],undefined,y)
  return accessStep(from,rails.move(from,westStep(from,q,y),y,false),y,liftBlocked)
}
describe('三座校園電梯',()=>{
  it('通識大樓黑門、圖書館連廊與上平台是三個獨立站點',()=>{
    expect(campusLifts.map(l=>l.stops.map(p=>[p.label,p.y]))).toEqual([
      [['1F',26.2],['2F',31.95],['3F',38.05]], [['1F',26.33],['2F',36.5]], [['1F',23.47],['2F',32.85]],
    ])
  })
  for(const l of campusLifts) for(const s of l.stops) it(`${l.name} ${s.label} 可步出且不能穿門`,()=>{
    expect(walkHeight(s.x,s.z,s.y)).toBeCloseTo(s.y)
    expect(floorAt(s.x,s.z,s.y)).toBeCloseTo(s.y)
    expect(liftBlocked(s.doorX,s.doorZ,s.y,.32)).toBe(true)
    expect(liftBlocked(s.x,s.z,s.y,.32)).toBe(false)
    let reach=0
    for(let i=0;i<16;i++) {
      let p:Vec2=s, y=s.y
      for(let k=0;k<25;k++) {
        p=walk(p,{x:p.x+.08*Math.cos(i*Math.PI/8),z:p.z+.08*Math.sin(i*Math.PI/8)},y)
        y=walkHeight(p.x,p.z,y)
        if(Math.abs(s.y-y)>.55) break
        reach=Math.max(reach,Math.hypot(p.x-s.x,p.z-s.z))
      }
    }
    expect(reach).toBeGreaterThan(1.25)
  })
  it('校園地圖二樓在外門之外，可走到圖書館平台且不能倒退穿入玻璃廊',()=>{
    const p=campusLifts[2].stops[1]
    expect(Math.hypot(p.x+102.94,p.z+17.42)).toBeGreaterThan(3.3)
    const wall=accessStep(p,{x:-102.94,z:-17.42},p.y,liftBlocked)
    expect(Math.hypot(wall.x-p.doorX,wall.z-p.doorZ)).toBeGreaterThan(.31)
    let q:Vec2=p
    for(const next of resample([p,{x:p.x-1.35,z:p.z-1.85}],.08)) {
      q=walk(q,next,32.85)
      expect(Math.hypot(q.x-next.x,q.z-next.z)).toBeLessThan(.01)
    }
  })
  it('宿舍空橋可來回，走下方不會被吸上樓',()=>{
    const start=campusLifts[1].stops[1]
    const via={x:-132.28,z:22.47}, end={x:-146,z:32}
    let p:Vec2=start
    for (const q of resample([start,via,end,via,start],.08)) {
      p=walk(p,q,start.y)
      expect(Math.hypot(p.x-q.x,p.z-q.z),JSON.stringify(q)).toBeLessThan(.01)
      expect(walkHeight(p.x,p.z,36.5)).toBe(36.5)
      expect(liftFloor(p.x,p.z,26.33)).not.toBe(36.5)
    }
  })
  it('重複安裝仍只有一個轎廂，預設隱藏',()=>{
    const world={scene:new THREE.Scene()} as CampusWorld
    finishCampusLifts(world); finishCampusLifts(world)
    const cabin=world.scene.getObjectByName('campus-lifts/shared-cabin')!
    expect(world.scene.children).toHaveLength(1)
    expect(cabin.visible).toBe(false)
    expect(liftFloor(liftCabin.x,liftCabin.z,liftCabin.y)).toBe(liftCabin.y)
    setCabinVisible(true); expect(cabin.visible).toBe(true)
    setCabinVisible(false); expect(cabin.visible).toBe(false)
  })
})
