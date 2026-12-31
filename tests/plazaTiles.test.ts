import * as THREE from 'three'
import {expect,it} from 'vitest'
import {createPlazaTileGeometry} from '../src/campus/plazaTiles'
import {terrainBaseHeight,walkHeight} from '../src/campus/data'

it('公告欄前的裸地與木梯旁缺口位於同一張連續地磚面內',()=>{
  const mesh=new THREE.Mesh(createPlazaTileGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
  const height=(x:number,z:number)=>new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0]?.point.y
  for(const [x,z] of [[-38.47,-29.35],[-39.78,-32.08],[-42.65,-31.96],[-40,-25.5],[-43.73,-39.22],[-45.36,-46.06]]){
    const h=height(x,z)
    expect(h).toBeGreaterThan(22.25)
    expect(Math.abs(h-terrainBaseHeight(x,z))).toBeLessThan(.45)
  }
  expect(height(-52,-32)).toBeUndefined()
  expect(height(-64,-45)).toBeUndefined()
})

it('公告欄前的行人和玩家踩在同一層磚面，跨分區時不會陷落',()=>{
  const mesh=new THREE.Mesh(createPlazaTileGeometry(),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))
  for(const [x,z] of [[-38,-24.4],[-40,-25.5],[-42,-27],[-43.4,-29.3],[-44.4,-30.4],[-38,-32]]){
    const hit=new THREE.Raycaster(new THREE.Vector3(x,30,z),new THREE.Vector3(0,-1,0)).intersectObject(mesh)[0]
    expect(Math.abs(walkHeight(x,z,22.4)-hit.point.y)).toBeLessThan(.02)
  }
})
