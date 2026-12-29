import { it, expect } from 'vitest'
import * as THREE from 'three'
import { fitFacadeSigns } from '../src/campus/facadeSigns'
import { packScene } from './packScene'

it('通識大樓只保留一面貼柱的電梯箭頭，不移動其他牌面',()=>{
  const scene=packScene('west',['SIGNS/p_signs/0','GLASS/p_plaza3/5','PLAZA/zone_c/0'])
  const sign=scene.getObjectByName('SIGNS/p_signs/0') as THREE.Mesh
  const maps=scene.getObjectByName('GLASS/p_plaza3/5') as THREE.Mesh
  const idx=maps.geometry.index!.count, p=sign.geometry.getAttribute('position')
  const before=p.clone()
  fitFacadeSigns(scene); fitFacadeSigns(scene)
  scene.updateMatrixWorld(true)
  expect(maps.geometry.index!.count).toBe(idx-6)
  let moved=0
  for (let i=0;i<p.count;i++) {
    if(before.getX(i)===p.getX(i)) continue
    const pt=new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(sign.matrixWorld)
    const old=new THREE.Vector3().fromBufferAttribute(before,i).applyMatrix4(sign.matrixWorld)
    expect(Math.abs(old.x+99.039)).toBeLessThan(.35)
    const ray=new THREE.Raycaster(pt,new THREE.Vector3(-.478,0,-.878).normalize(),0,.02)
    expect(ray.intersectObject(scene.getObjectByName('PLAZA/zone_c/0')!).length).toBeGreaterThan(0)
    moved++
  }
  expect(moved).toBeGreaterThanOrEqual(8)
})
