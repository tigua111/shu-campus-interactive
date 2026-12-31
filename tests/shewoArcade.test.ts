import * as THREE from 'three'
// @ts-ignore Node is used by Vitest only.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is used by Vitest only.
import { gunzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { arcadeProfile,finishShewoArcade } from '../src/campus/shewoArcade'

it('擷取舍我樓走廊的實際曲牆，不改動上層幾何',()=>{
  const bytes=gunzipSync(readFileSync('public/campus/court.bin'))
  const first=bytes.readUInt32LE(0)+4
  const pack=JSON.parse(bytes.subarray(4,first).toString())
  const o=pack.pieces.find((p:{k:string;j:number})=>p.k==='zone_d'&&p.j===5)
  const pos=new Float32Array(bytes.buffer,bytes.byteOffset+first+o.p[0],o.p[1]/4)
  const mesh=new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',new THREE.BufferAttribute(pos,3)))
  mesh.matrix.fromArray(o.w)
  const original=pos.slice(),profile=arcadeProfile(mesh)
  expect(profile.length).toBeGreaterThan(30)
  expect(Math.min(...profile.map(p=>p.x))).toBeCloseTo(-.641,2)
  expect(profile[0].z).toBeCloseTo(-46.99,1)
  expect(profile.at(-1)!.z).toBeCloseTo(-42.48,1)
  expect(profile.every(p=>p.z< -42.4 && p.y<22.1)).toBe(true)
  expect(pos).toEqual(original)
})
it('沒有現行舍我樓模型時不會在舊校園生成孤立的牆',()=>{
  const scene=new THREE.Scene();finishShewoArcade(scene,[])
  expect(scene.children).toHaveLength(0)
})
