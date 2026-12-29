import * as THREE from 'three'
import { restoreColumns } from '../src/campus/mobileGeometry'
// @ts-ignore Node's builtins are used only in Vitest.
import { readFileSync } from 'node:fs'
// @ts-ignore Node's builtins are used only in Vitest.
import { gunzipSync } from 'node:zlib'

export function packScene(key:'west'|'east'|'court', names:string[], mobile=false) {
  const raw=new Uint8Array(gunzipSync(readFileSync(`public/campus/${mobile?'mobile/':''}${key}.bin`)))
  const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength)
  const offset=4+view.getUint32(0,true)
  const {pieces,columns}=JSON.parse(new TextDecoder().decode(raw.subarray(4,offset)))
  restoreColumns(raw.subarray(offset),columns)
  const floats=([p,n]:number[])=>new Float32Array(raw.buffer,offset+p,n/4)
  const bytes=([p,n]:number[])=>new Uint8Array(raw.buffer,offset+p,n)
  const scene=new THREE.Scene()
  for(const o of pieces) {
    const name=`${o.b}/${o.k}/${o.j}`
    if(!names.includes(name)) continue
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.BufferAttribute(floats(o.p),3))
    if(o.n) g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(raw.buffer,offset+o.n[0],o.n[1]),3,true))
    if(o.c) g.setAttribute('color',new THREE.BufferAttribute(bytes(o.c),o.c[1]/(o.p[1]/12),true))
    const type=o.p[1]/12>65535 ? Uint32Array : Uint16Array
    g.setIndex(new THREE.BufferAttribute(new type(raw.buffer,offset+o.i[0],o.i[1]/type.BYTES_PER_ELEMENT),1))
    const mat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide})
    const mesh=o.inst ? new THREE.InstancedMesh(g,mat,o.inst[1]/64) : new THREE.Mesh(g,mat)
    if(mesh instanceof THREE.InstancedMesh) mesh.instanceMatrix.array.set(floats(o.inst))
    mesh.name=name
    mesh.matrix.fromArray(o.w)
    mesh.matrix.decompose(mesh.position,mesh.quaternion,mesh.scale)
    mesh.matrixAutoUpdate=false
    scene.add(mesh)
  }
  // Production applies geometry corrections before rendering the first frame.
  return scene
}
