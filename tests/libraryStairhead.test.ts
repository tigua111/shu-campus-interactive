import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
// @ts-ignore Node is only used by the test runner.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is only used by the test runner.
import { gunzipSync } from 'node:zlib'
import { openLibraryPassage } from '../src/campus/libraryOpening'

// Check the rendered meshes independently of the navigation height map.
function model() {
  const data=new Uint8Array(gunzipSync(readFileSync('public/campus/west.bin')))
  const n=new DataView(data.buffer).getUint32(0,true), off=n+4
  const pack=JSON.parse(new TextDecoder().decode(data.subarray(4,off)))
  const scene=new THREE.Scene(), material=new THREE.MeshBasicMaterial({side:THREE.DoubleSide})
  for (const p of pack.pieces) {
    if (p.k!=='p_library' || ![2,10,12,13,18,20].includes(p.j)) continue
    const g=new THREE.BufferGeometry()
    const vertices=new Float32Array(data.buffer,off+p.p[0],p.p[1]/4)
    g.setAttribute('position',new THREE.BufferAttribute(vertices,3))
    const Index=vertices.length/3>65535?Uint32Array:Uint16Array
    g.setIndex(new THREE.BufferAttribute(new Index(data.buffer,off+p.i[0],p.i[1]/Index.BYTES_PER_ELEMENT),1))
    const obj=p.inst?new THREE.InstancedMesh(g,material,p.inst[1]/64):new THREE.Mesh(g,material)
    if(obj instanceof THREE.InstancedMesh) obj.instanceMatrix.array.set(new Float32Array(data.buffer,off+p.inst[0],p.inst[1]/4))
    obj.name=`L/p_library/${p.j}`
    obj.applyMatrix4(new THREE.Matrix4().fromArray(p.w))
    scene.add(obj)
  }
  scene.updateMatrixWorld(true)
  return scene
}

describe('圖書館紅毯前上下梯的實際模型',()=>{
  const scene=model()
  function blocked(u:number,h:number) {
    const start=new THREE.Vector3(-111.253+.475675*u+.879621*.45,h,-46.677+.879621*u-.475675*.45)
    const ray=new THREE.Raycaster(start,new THREE.Vector3(-.879621,0,.475675).normalize(),0,.84)
    return ray.intersectObjects(scene.children,false).length>0
  }
  const samples=[[-3.95,39.3],[-3.61,39.5],[-2.17,39.23],[-3,38.2],[-2.14,38.2],[-1.28,38.2],[-1.7,38.08]]
  const before=samples.map(([u,h])=>blocked(u,h))
  openLibraryPassage(scene)
  it('重現原模型遮擋，打開直柱、斜撐、三個花槽和凸檻的位置',()=>{
    expect(before).toEqual(samples.map(()=>true))
    for(const [u,h] of samples) expect(blocked(u,h),`${u}, ${h}`).toBe(false)
  })
  it('橋側端柱、中央扶手和相鄰橋架仍在',()=>{
    for(const [u,h] of [[-.4,39.3],[-2.6,38.57],[1.37,39.23]]) expect(blocked(u,h),`${u}, ${h}`).toBe(true)
  })
})
