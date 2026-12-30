import {describe,it,expect} from 'vitest'
import * as THREE from 'three'
import {closeHall,closeReturns,returns} from '../src/campus/surveyJoints'
import {finishYard} from '../src/campus/yardRepairs'
import {finishSite} from '../src/campus/siteLayout'
import {siteFloor} from '../src/campus/siteWalk'
import {floorAt,westStep} from '../src/campus/westWalk'
import {campusLifts} from '../src/campus/campusLifts'
import {onOpenGround,resample} from '../src/campus/geometry'
import {RailIndex,type Rail} from '../src/campus/railCollision'
import {surveyRails} from '../src/campus/surveyRails'
import type {CampusWorld} from '../src/campus/world'

const vec=(x:number,y:number,z:number)=>new THREE.Vector3(x,y,z)
describe('校園實測座標修復',()=>{
  it('從通識大樓廣場實走到橘塔黑門，不會被吸上二樓',()=>{
    const station=campusLifts[0].stops[0]
    expect(station.doorX).toBeCloseTo(-102.615)
    expect(station.doorZ).toBeCloseTo(-32.495)
    let p={x:-100,z:-26}
    for(const q of resample([p,{x:-101,z:-29},station],.08)) {
      expect(westStep(p,q,26.2)).toEqual(q)
      expect(floorAt(q.x,q.z,26.2)).toBeCloseTo(26.2)
      p=q
    }
  })
  it('玻璃塔、海報下方、圖書館上層三處的補牆都有厚度和同層碰撞',()=>{
    const scene=new THREE.Scene(),rails:Rail[]=[]
    for(const name of new Set(returns.map(r=>r.source))) {
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial())
      mesh.name=name;scene.add(mesh)
    }
    closeReturns(scene,rails)
    for(const {name,a:[x,z],b:[X,Z],bottom} of returns) {
      const obj=scene.getObjectByName('join:'+name)!
      const box=new THREE.Box3().setFromObject(obj)
      expect(box.containsPoint(vec((x+X)/2,bottom+1,(z+Z)/2))).toBe(true)
      expect(rails.some(r=>r[0]===x&&r[3]===X&&r[1]>bottom)).toBe(true)
    }
  })
  it('禮堂牆底由斜坡和樹旁均看不到空洞，不延伸到通路',()=>{
    const scene=new THREE.Scene();closeHall(scene,[]);scene.updateMatrixWorld()
    for(const y of [18.5,19.3,20.47]) {
      const east=new THREE.Raycaster(vec(142,y,-42),vec(-1,0,0))
      const north=new THREE.Raycaster(vec(136,y,-48),vec(0,0,1))
      expect(east.intersectObjects(scene.children)[0].point.x).toBeCloseTo(137.21)
      expect(north.intersectObjects(scene.children)[0].point.z).toBeCloseTo(-44.825)
    }
  })
  it('原始 p_yard 弧面覆蓋柱間通道，舊凸台已撤下',()=>{
    const scene=new THREE.Scene(),rails:Rail[]=[]
    for(const i of [34,35,36]) {const obj=new THREE.Group();obj.name=`SE/zone_d/${i}`;scene.add(obj)}
    finishYard({scene,obstacles:[]} as unknown as CampusWorld,rails)
    expect(scene.children.some(o=>o.name.startsWith('SE/zone_d/'))).toBe(false)
    expect(rails).toHaveLength(14)
    const roof=scene.getObjectByName('yard:canopy')!
    for(const [x,z] of [[-45,-50.9],[-37,-52.8],[-30,-49.5]]) {
      const ray=new THREE.Raycaster(vec(x,23,z),vec(0,1,0))
      expect(ray.intersectObject(roof)[0]?.point.y).toBeGreaterThan(25)
    }
  })
  it('沿草地從東側走入 B 棟施工區，避開器材與綠網',()=>{
    expect(onOpenGround({x:-26,z:-14.6})).toBe(true)
    expect(siteFloor(-50,-9)).toBeUndefined()
    const rails:Rail[]=[...surveyRails.west]
    finishSite(new THREE.Scene(),rails)
    const index=new RailIndex(rails)
    let p={x:-34,z:-15.75}
    for(const q of resample([p,{x:-64,z:-15.75},p],.09)) {
      const y=siteFloor(p.x,p.z)!
      expect(Math.abs(floorAt(q.x,q.z,y)!-y)).toBeLessThan(.15)
      const next=index.move(p,q,y)
      expect(Math.hypot(next.x-q.x,next.z-q.z),JSON.stringify(q)).toBeLessThan(.001)
      p=q
    }
  })
})
