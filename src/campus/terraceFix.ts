import * as THREE from 'three'
import type { Rail } from './railCollision'
import data from './terraceSurvey.json'

// Authorized p_yard/1 and /13, outside the west pack's centroid cut
// (x < 128 && z < -84 in survey metres). Keep the actual T-shaped deck,
// the opening onto the wooden stairs, the benches and the four eastern steps.
const { xyz, index } = data
const tops: number[][] = []
for (let i=0;i<index.length;i+=3) {
  const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3
  if (xyz[a+1]!==xyz[b+1] || xyz[b+1]!==xyz[c+1]) continue
  const dx=xyz[b]-xyz[a],dz=xyz[b+2]-xyz[a+2],ex=xyz[c]-xyz[a],ez=xyz[c+2]-xyz[a+2]
  const det=dx*ez-dz*ex
  if (det<0) tops.push([xyz[a],xyz[a+2],dx,dz,ex,ez,det,xyz[a+1]*.001])
}
export function terraceFloor(x:number,z:number) {
  if (x < -50 || x > -22 || z < -57.5 || z > -43.4) return
  // Four timber treads in the existing west pack lead to the new landing.
  const u=.9689*(x+49.312)-.2474*(z+48.005), v=-.2474*(x+49.312)-.9689*(z+48.005)
  if(u>0 && u<3.45 && v>=0 && v<=2.52) return 22.52+.155*Math.min(3,Math.floor(v/.38))
  let highest:number|undefined
  for (const [ax,az,dx,dz,ex,ez,det,h] of tops) {
    const u=x*1000-ax,v=z*1000-az
    const r=(u*ez-v*ex)/det,s=(dx*v-dz*u)/det
    if (r>=-1e-6 && s>=-1e-6 && r+s<=1.000001 && (highest===undefined || h>highest)) highest=h
  }
  return highest
}

export function finishTerraceFix(scene:THREE.Scene, rails:Rail[]) {
  if (scene.getObjectByName('yard:terrace')) return
  const source=scene.getObjectByName('STATUE/p_yard/1') as THREE.Mesh | undefined
  if (!source) return
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz.map(n=>n*.001),3))
  g.setAttribute('uv',new THREE.Float32BufferAttribute(data.uv.map(n=>n*.001),2))
  g.setAttribute('color',new THREE.Uint8BufferAttribute(data.rgb,3,true))
  g.setIndex(index);g.computeVertexNormals()
  const deck=new THREE.Mesh(g,source.material)
  deck.name='yard:terrace';deck.receiveShadow=true;scene.add(deck)
  const wood=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.82}),data.boxes.length)
  const m=new THREE.Matrix4(),colors=data.colors.map(([r,g,b])=>new THREE.Color(r/255,g/255,b/255))
  data.boxes.forEach((row,i)=>{
    const [a,b,c,x,d,e,f,y,h,k,l,z]=row.map(n=>n*.001)
    wood.setMatrixAt(i,m.set(a,b,c,x,d,e,f,y,h,k,l,z,0,0,0,1));wood.setColorAt(i,colors[row[12]])
    // One solid per continuous cap, not one per baluster or slat.
    if (y>23.95 && Math.hypot(a,h)>1) rails.push([x-a/2,y-d/2,z-h/2,x+a/2,y+d/2,z+h/2,.064])
  })
  // The west pack retained two complete bench bases. Restore the remaining
  // p_yard/15 instances with that same geometry, including the transverse row.
  const template=scene.getObjectByName('STATUE/p_yard/15') as THREE.InstancedMesh | undefined
  if (template?.isInstancedMesh) {
    const feet=new THREE.InstancedMesh(template.geometry,template.material,data.feet.length)
    const color=new THREE.Color(.011,.012,.014)
    if(template.instanceColor) color.fromBufferAttribute(template.instanceColor,0)
    data.feet.forEach((row,i)=>{
      const [a,b,c,x,d,e,f,y,h,k,l,z]=row.map(n=>n*.001)
      feet.setMatrixAt(i,m.set(a,b,c,x,d,e,f,y,h,k,l,z,0,0,0,1));feet.setColorAt(i,color)
      rails.push([x-a*.62,y+.42,z-h*.62,x+a*.62,y+.42,z+h*.62,.235])
    })
    feet.name='yard:bench-bases';feet.receiveShadow=true;scene.add(feet)
  }
  wood.name='yard:terrace-wood';wood.receiveShadow=true;wood.castShadow=true
  scene.add(wood)
}
