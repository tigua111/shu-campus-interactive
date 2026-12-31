import * as THREE from 'three'
import {expect,it} from 'vitest'
import {finishTerraceFix,terraceFloor} from '../src/campus/terraceFix'
import { walkHeight } from '../src/campus/data'
import type {Rail} from '../src/campus/railCollision'

it('老師綠棚的斜向主廊和轉角保持同高，不把旁邊草坡當露台',()=>{
  expect(terraceFloor(-46.5,-50.4)).toBeCloseTo(22.985,3)
  for(let x=-46.25;x<-23.5;x+=.25){
    const z=-50.4-(x+46.5)*.232
    expect(terraceFloor(x,z)).toBeCloseTo(22.966,3)
    expect(walkHeight(x,z)).toBeCloseTo(22.966,3)
  }
  expect(terraceFloor(-30,-46)).toBeCloseTo(22.966)
  expect(terraceFloor(-39,-46)).toBeUndefined()
  expect(terraceFloor(-39,-56)).toBeUndefined()
})
it('通往舍我庭院的踏階逐級下降',()=>{
  const h=[-45.05,-44.6,-44.2,-43.8].map(z=>terraceFloor(-30,z))
  expect(h.map(x=>x?.toFixed(2))).toEqual(['22.97','22.80','22.63','22.46'])
})
it('原始平台共用白色石材，保留木梯，護欄在通道兩側而非入口',()=>{
  const scene=new THREE.Scene(),source=new THREE.Mesh();source.name='STATUE/p_yard/1';scene.add(source)
  const rails:Rail[]=[];finishTerraceFix(scene,rails);finishTerraceFix(scene,rails)
  const slab=scene.getObjectByName('yard:terrace') as THREE.Mesh
  expect(slab.material).toBe(source.material)
  expect(scene.children).toHaveLength(3)
  expect(rails.filter(r=>r[1]>23.95)).toHaveLength(6)
  expect((scene.getObjectByName('yard:terrace-wood') as THREE.InstancedMesh).count).toBeGreaterThan(600)
})

it('長椅底座沿用老師模型的深色，不將位元組色值直接當作線性色彩',()=>{
  const scene=new THREE.Scene(), source=new THREE.Mesh()
  source.name='STATUE/p_yard/1';scene.add(source)
  const model=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),1)
  model.name='STATUE/p_yard/15'
  model.instanceColor=new THREE.InstancedBufferAttribute(new Uint8Array([3,3,4]),3,true)
  scene.add(model);finishTerraceFix(scene,[])
  const bases=scene.getObjectByName('yard:bench-bases') as THREE.InstancedMesh
  expect(bases.count).toBe(22)
  expect(bases.instanceColor!.getZ(21)).toBeCloseTo(4/255,5)
})
