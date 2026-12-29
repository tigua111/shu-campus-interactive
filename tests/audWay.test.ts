import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
// @ts-ignore Node is used by Vitest only.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is used by Vitest only.
import { gunzipSync } from 'node:zlib'
import { audFloor, audRails, fitAudWay } from '../src/campus/audWay'
import { walkHeight } from '../src/campus/data'
import { insideSolid, onPaved, resample, resolveMove } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'

function loadWay() {
  const data = new Uint8Array(gunzipSync(readFileSync('public/campus/audway.bin')))
  const offset = 4 + new DataView(data.buffer).getUint32(0,true)
  const pack = JSON.parse(new TextDecoder().decode(data.subarray(4,offset)))
  const group=new THREE.Group()
  for (const {p,i,k,j,b,m} of pack.pieces) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(data.buffer,offset+p[0],p[1]/4),3))
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(data.buffer,offset+i[0],i[1]/2),1))
    const mesh = new THREE.Mesh(g,new THREE.MeshBasicMaterial({side:m.side}))
    mesh.name=`${b}/${k}/${j}`
    group.add(mesh)
  }
  fitAudWay(group)
  return group
}
const group=loadWay(), rails=new RailIndex(audRails)
const pt=([x,z]:number[])=>({x,z})
const fromPlaza=[[96.5,-4],[96.5,13],[97.5,18.7],[99,19.6],[139,19.6],[141.05,18.95],[141.05,15.4]]
const branches={
  '網球場西側下層磚道':[[141.05,-4],[142,-18],[142,-39]],
  '坡道與攝製基地前平台':[[142.7,15.25],[142.7,-.97],[150,-.97]],
}

describe('大禮堂右側：八風舞台至操場',()=>{
  for (const [name,branch] of Object.entries(branches)) it(`${name} 可雙向通行且腳底貼合匯入模型`,()=>{
    const route=[...fromPlaza,...branch].map(pt)
    const ray=new THREE.Raycaster(), down=new THREE.Vector3(0,-1,0)
    let p=route[0], y=walkHeight(p.x,p.z), peak=0
    for (const q of resample([...route,...route.slice(0,-1).reverse()],.13)) {
      const h=audFloor(q.x,q.z)
      if (h===undefined || !onPaved(q)) throw Error(`路面缺口 ${q.x}, ${q.z}`)
      const r=resolveMove(p,rails.move(p,q,y),.9,[],undefined,y)
      if (Math.hypot(q.x-r.x,q.z-r.z)>.001) throw Error(`碰撞錯位 ${q.x}, ${q.z}`)
      ray.set(new THREE.Vector3(q.x,h+.4,q.z),down)
      const hit=ray.intersectObjects(group.children,false)[0]
      if (!hit || Math.abs(hit.point.y-h)>.012) throw Error(`腳底與鋪面不同高 ${q.x}, ${q.z}`)
      peak=Math.max(peak,Math.abs(h-y))
      y=h; p=q
    }
    expect(peak).toBeLessThan(.2)
  })
  it('斜坡保留約 65 cm 高差，低路不被坡頂吸上去',()=>{
    expect(walkHeight(142.7,-1)-walkHeight(142.7,14)).toBeCloseTo(.65,1)
    expect(walkHeight(142.7,-1)-walkHeight(141.1,-1)).toBeCloseTo(.65,1)
    expect(Math.abs(walkHeight(142.7,-1)-walkHeight(146,-1))).toBeLessThan(.03)
  })
  it('外側圍牆、兩側扶手及坡頂有碰撞，東側留出口',()=>{
    for (const [x,z] of [[105,20.93],[127,21.635],[141.83,7],[143.61,7],[142.7,-2.06]]) {
      expect(rails.contains({x,z},walkHeight(x,z))).toBe(true)
    }
    expect(rails.contains({x:143.61,z:-1},walkHeight(143.61,-1))).toBe(false)
  })
  it('凸出的兩座側梯及後院網牆不可穿過',()=>{
    for (const [x,z] of [[105,17.5],[130,17.5],[139.5,10]]) expect(insideSolid({x,z})).toBe(true)
  })
})
