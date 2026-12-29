import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import type { CampusWorld } from '../src/campus/world'
import { accessStep } from '../src/campus/accessWalk'
import { resample, resolveMove } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'
import { floorAt, westStep } from '../src/campus/westWalk'
import { packScene } from './packScene'
import { finishLibrarySix, libraryBlocked, libraryDoor, libraryExits, libraryFloor, libraryInside, libraryOutside, libraryPoint, setLibraryInside } from '../src/campus/librarySix'

const room = { blocked: libraryBlocked, surface: libraryFloor }
describe('圖書館 F2 紅毯 → 原模型 F6', () => {
  it('移除 F1–F5 而非把四樓舍我講堂當成六樓；保留六樓地板和完整外觀', () => {
    const keys = ['L/p_library/7','L/i_library4/0','L1/i_library/0','L1/i_library/7','L/i_library2/0','L/i_library2/3','L/i_library2/8','L/i_library2/15']
    const scene = new THREE.Scene(), west = new THREE.Group()
    west.name = 'survey:west'
    west.add(...packScene('west', keys).children.slice())
    scene.add(west)
    finishLibrarySix({ scene } as CampusWorld)
    expect(west.children.map(o=>o.name)).toEqual(['L/p_library/7'])
    const six = scene.getObjectByName('library-six')!
    expect(six.visible).toBe(false)
    expect(six.getObjectByName('library-six-stair-linings')?.children).toHaveLength(8)
    expect(six.children.map(o=>o.name).filter(name=>name.startsWith('L')).sort()).toEqual([keys[2],keys[5],keys[6],keys[7]].sort())
    expect((six.getObjectByName(keys[7]) as THREE.InstancedMesh).count).toBe(25)
    const mesh = six.getObjectByName(keys[5]) as THREE.Mesh
    const heights = Array.from(mesh.geometry.index!.array, i => mesh.geometry.attributes.position.getY(i)+mesh.position.y)
    expect(Math.min(...heights)).toBeCloseTo(54.4)
    setLibraryInside(true); expect(six.visible).toBe(true)
    setLibraryInside(false); expect(six.visible).toBe(false)
  })
  it('電梯上層經橘色天橋走至開館時間貼紙外並可原路折返', () => {
    const index = new RailIndex(surveyRails.west)
    let p = {x:-103.87,z:-34.87}
    const turn = libraryPoint(-.65,1.65)
    for (const q of resample([p,turn,libraryOutside,libraryDoor,libraryOutside,turn,p],.08)) {
      const h = 38.05
      expect(floorAt(q.x,q.z,h)).toBeCloseTo(h)
      const next = westStep(p,resolveMove(p,index.move(p,q,h),.9,[],undefined,h),h)
      const moved = accessStep(p,next,h,libraryBlocked)
      expect(Math.hypot(moved.x-q.x,moved.z-q.z),JSON.stringify(q)).toBeLessThan(.001)
      p = moved
    }
  })
  it('衝刺也不能穿過入口玻璃、門側大理石或門框', () => {
    for (const [u,v] of [[1,-1],[-2,-1],[-.8,-2.5]]) {
      const to=libraryPoint(u,v,38.05)
      const stop=accessStep(libraryDoor,to,38.05,libraryBlocked)
      expect(Math.hypot(to.x-stop.x,to.z-stop.z)).toBeGreaterThan(.3)
    }
  })
  for (const [i,exit] of libraryExits.entries()) it(`由作者六樓鏡位走到第 ${i+1} 個原生樓梯出口`,()=>{
    let p = {x:libraryInside.x,z:libraryInside.z}
    const path = [p,libraryPoint(17.4,-19.95),libraryPoint(i ? 26.7 : 7.9,-19.95),libraryPoint(i ? 26.7 : 7.9,-16.7),exit]
    for (const q of resample(path,.14)) {
      const moved = accessStep(p,q,54.4,libraryBlocked,room)
      expect(Math.hypot(moved.x-q.x,moved.z-q.z),JSON.stringify(q)).toBeLessThan(.001)
      p = moved
    }
  })
  it('家具、外牆與樓梯井不能穿越，其他高度不吸附上六樓',()=>{
    for (const [u,v] of [[17.4,-24],[9.5,-18.5],[.1,-22],[6.1,-16.8]]) {
      const p=libraryPoint(u,v)
      expect(libraryBlocked(p.x,p.z,54.4,.32)).toBe(true)
    }
    expect(libraryFloor(libraryInside.x,libraryInside.z,46.65)).toBeUndefined()
  })
})
