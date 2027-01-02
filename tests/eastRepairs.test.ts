import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { entryFloor, entryPoint, finishEastRepairs } from '../src/campus/eastRepairs'
import type { CampusWorld } from '../src/campus/world'
import { packScene } from './packScene'
import { walkHeight } from '../src/campus/data'
import { resample, resolveMove } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'

describe('東區入口鋪面與北梯', () => {
  it('由操場方向沿中央梯走到大門並原路下樓', () => {
    const foot=entryPoint(10), door=entryPoint(-6.52), rails=new RailIndex(surveyRails.east)
    let p=foot,y=walkHeight(p.x,p.z)
    for(const q of resample([foot,door,foot],.08)) {
      const next=resolveMove(p,rails.move(p,q,y),.9,[],undefined,y)
      expect(Math.hypot(next.x-q.x,next.z-q.z),JSON.stringify(q)).toBeLessThan(.001)
      const h=walkHeight(q.x,q.z,y)
      expect(Math.abs(h-y)).toBeLessThan(.19)
      p=next; y=h
    }
    expect(walkHeight(door.x,door.z)).toBeCloseTo(21.708)
    expect(entryFloor(284.52,-6.51)).toBeUndefined()
    const side=entryPoint(1.65,1.98), out=entryPoint(1.65,2.2)
    const end=resolveMove(side,out,.9,[],undefined,walkHeight(side.x,side.z))
    expect(entryFloor(end.x,end.z)).toBeDefined()
  })
  it('北梯上下層都保留原生高度', () => {
    expect(walkHeight(119,-46,20)).toBeCloseTo(22.69)
    expect(walkHeight(119,-46,26.8)).toBeCloseTo(26.86)
  })
  it('只拆傳播大廈校慶掛幅及側邊，保留原外牆與窗框',()=>{
    const banner=['C/p_n6/0','C/p_n6/1']
    const facade=['C/p_comm/3','C/p_comm/4','C/p_comm/15','C/p_n6/2','C/p_n6/3']
    const east=new THREE.Group()
    east.add(...packScene('east',[...banner,...facade]).children.slice())
    expect(east.children).toHaveLength(banner.length+facade.length)
    const keep=facade.map(name=>east.getObjectByName(name))
    east.updateMatrixWorld(true)
    const ray=new THREE.Raycaster(new THREE.Vector3(248,33,-3.14),new THREE.Vector3(1,0,.15).normalize(),0,5)
    expect(ray.intersectObject(east,true)[0]?.object.name).toBe(banner[0])
    finishEastRepairs(east,{obstacles:[]} as unknown as CampusWorld)
    for(const name of banner) expect(east.getObjectByName(name)).toBeUndefined()
    facade.forEach((name,i)=>expect(east.getObjectByName(name)).toBe(keep[i]))
    for(const y of [28,33,38,41.5]) {
      ray.ray.origin.y=y
      expect(ray.intersectObject(east,true)[0]?.object.name).toBe('C/p_comm/4')
    }
  })
  it('延伸樹根至鋪面，不移動樹梢或重複安裝障礙',()=>{
    const east=new THREE.Group()
    east.add(...packScene('east',['A/p_hall/14','C/p_comm/11']).children.slice())
    const stems=east.getObjectByName('A/p_hall/14') as THREE.InstancedMesh
    const before=new THREE.Matrix4(),after=new THREE.Matrix4()
    stems.getMatrixAt(0,before)
    const world={scene:new THREE.Scene(),obstacles:[]} as unknown as CampusWorld
    finishEastRepairs(east,world); finishEastRepairs(east,world)
    stems.getMatrixAt(0,after)
    expect(after.elements[13]+after.elements[5]/2).toBeCloseTo(before.elements[13]+before.elements[5]/2)
    expect(after.elements[13]-after.elements[5]/2+stems.matrix.elements[13]).toBeCloseTo(18.24)
    expect(world.obstacles).toHaveLength(1)
    expect(east.getObjectByName('C/p_comm/11')).toBeUndefined()
    expect(east.children.filter(o=>o.name==='eastRepair:communication-entry')).toHaveLength(1)
  })
})
