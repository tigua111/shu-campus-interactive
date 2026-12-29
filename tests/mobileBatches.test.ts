import {it,expect} from 'vitest'
import * as THREE from 'three'
import {mobileBatches} from '../src/campus/mobileBatches'

it('離開手機步行時還原地形所有三角形和頂點順序',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(65,1,.1,50)
  const terrain=new THREE.Mesh(new THREE.PlaneGeometry(400,400,120,120),new THREE.MeshBasicMaterial())
  terrain.name='terrain';terrain.rotation.x=-Math.PI/2;scene.add(terrain)
  const index=terrain.geometry.index!, original=index.array.slice()
  const run=mobileBatches(scene)
  camera.position.y=5;camera.updateMatrixWorld();run(camera,true)
  expect(terrain.geometry.drawRange.count).toBeGreaterThan(0)
  expect(terrain.geometry.drawRange.count).toBeLessThan(index.count/2)
  const version=index.version
  run(camera,true);expect(index.version).toBe(version)
  camera.rotation.y=Math.PI;camera.updateMatrixWorld();run(camera,true)
  expect(index.version).toBeGreaterThan(version)
  run(camera,false)
  expect(terrain.geometry.drawRange.count).toBe(Infinity)
  expect(original.every((n,i)=>index.array[i]===n)).toBe(true)
})
it('旋轉鏡頭不丟失樹木、葉色或導覽時的原始 instance 順序',()=>{
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(70,1,.1,70)
  const trees=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,6),new THREE.MeshBasicMaterial(),300)
  trees.name='tree-leaf';scene.add(trees)
  const m=new THREE.Matrix4()
  for(let i=0;i<300;i++) {
    trees.setMatrixAt(i,m.makeTranslation(i%3===0?50:0,0,i%3===1?-25:25))
    trees.setColorAt(i,new THREE.Color(i%3===1?0x33ff33:0xff33aa))
  }
  const colors=trees.instanceColor!.array.slice(), matrices=trees.instanceMatrix.array.slice()
  const run=mobileBatches(scene);camera.updateMatrixWorld();run(camera,true)
  expect(trees.count).toBe(100)
  expect(trees.instanceColor!.array[1]).toBe(1)
  camera.rotation.y=Math.PI;camera.updateMatrixWorld();run(camera,true)
  expect(trees.count).toBe(100);expect(trees.instanceColor!.array[0]).toBe(1)
  run(camera,false);expect(trees.count).toBe(300)
  expect(trees.instanceMatrix.array).toEqual(matrices)
  expect(trees.instanceColor!.array).toEqual(colors)
})
