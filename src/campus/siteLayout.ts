import * as THREE from 'three'
import type { Rail } from './railCollision'
import {siteFloor} from './siteWalk'

// Work in survey space, not local instance coordinates. The mobile pack may
// drop distant instances, so select groups by size and footprint, not ordinal.
function restack(scene:THREE.Scene,j:number) {
  const mesh=scene.getObjectByName(`B/p_broadcast/${j}`) as THREE.InstancedMesh
  if(!mesh?.isInstancedMesh) return
  const m=new THREE.Matrix4(),inv=mesh.matrix.clone().invert(),color=new THREE.Color()
  let n=0
  for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,m)
    m.premultiply(mesh.matrix)
    const [x,y,z]=m.elements.slice(12,15)
    if(j===11 && x> -44 && x< -34 && z> -17.2 && z< -15.4 && y<23.6 &&
      (Math.hypot(...m.elements.slice(0,3))>8 || Math.hypot(...m.elements.slice(8,11))>1.8)) continue
    if(j===17 && z> -16 && z< -15 && y<24) {
      if(x> -45 && x< -44) m.setPosition(x+3.8,siteFloor(-40.7,-13.85)!+.68,z+1.6)
      else if(x> -48 && x< -46) m.setPosition(x-2,y+.43,z+1.35)
    }
    mesh.setMatrixAt(n,m.premultiply(inv))
    if(n!==i && mesh.instanceColor) { mesh.getColorAt(i,color);mesh.setColorAt(n,color) }
    n++
  }
  mesh.count=n
  mesh.instanceMatrix.needsUpdate=true
  if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true
  mesh.computeBoundingSphere()
}
export function finishSite(scene:THREE.Scene,rails:Rail[]) {
  restack(scene,11);restack(scene,17)
  const boxes:THREE.Matrix4[]=[],colors:number[]=[]
  const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>{
    boxes.push(new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z));colors.push(color)
  }
  const orange=0xe67a22, dark=0x293139, metal=0x949c9e
  const gx=-44.7,gz=-14.08,base=siteFloor(gx,gz)!
  // Portable diesel generator with vents, feet and lifting handle.
  box(gx,base+.22,gz,2.15,.21,1.05,dark)
  box(gx,base+.84,gz,2.04,1.05,.97,orange)
  box(gx,base+1.39,gz,2.1,.07,1,metal)
  for(const s of [-1,1]) {
    box(gx+s*.74,base+.07,gz,.16,.26,.95,dark)
    box(gx+s*.22,base+1.5,gz,.06,.17,.07,dark)
    for(let i=0;i<7;i++) box(gx+s*1.026,base+.62+i*.078,gz,.025,.04,.71,dark)
    for(let i=0;i<9;i++) box(gx+.18+i*.073,base+.86,gz+s*.493,.037,.62,.023,dark)
    box(gx-.53,base+.85,gz+s*.493,.6,.35,.026,dark)
    box(gx-.58,base+.87,gz+s*.51,.35,.16,.02,metal)
  }
  box(gx,base+1.6,gz,.49,.055,.07,dark)
  const x=-39.65,z=-17.38,h=siteFloor(x,z)!
  for(const dx of [-1.1,0,1.1]) box(x+dx,h+.085,z,.15,.27,1.18,0x865736)
  for(let layer=0;layer<4;layer++) for(let i=0;i<5;i++)
    box(x,h+.265+layer*.104,z-.44+i*.22,3.4,.098,.2,(layer+i)%2?0xba8351:0xd3a16c)
  for(const dx of [-1.08,1.08]) box(x+dx,h+.468,z,.045,.5,1.12,dark)
  const cones=[[-36.6,-16.8],[-37.4,-14.1],[-42,-17.4],[-46.3,-14.12]]
  const ring=new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,1,12),new THREE.MeshStandardMaterial(),cones.length*3)
  cones.forEach(([x,z],i)=>{
    const b=siteFloor(x,z)!
    box(x,b+.03,z,.48,.1,.48,dark)
    for(let k=0;k<3;k++) {
      const r=[.16,.105,.058][k]
      ring.setMatrixAt(3*i+k,new THREE.Matrix4().makeScale(r,.21,r).setPosition(x,b+.17+.21*k,z))
      ring.setColorAt(3*i+k,new THREE.Color(k===1?0xfff6df:orange))
    }
  })
  const parts=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({roughness:.74}),boxes.length)
  boxes.forEach((m,i)=>{parts.setMatrixAt(i,m);parts.setColorAt(i,new THREE.Color(colors[i]))})
  parts.name='site:materials';ring.name='site:cones'
  parts.castShadow=parts.receiveShadow=ring.castShadow=ring.receiveShadow=true
  scene.add(parts,ring)
  rails.push([-45.4,24.12,gz,-44,24.12,gz,.51],[-41,23.82,z,-38.3,23.82,z,.54],
    [-41,24.24,-13.85,-40.4,24.24,-13.85,.42],[-49.65,24.13,-13.95,-48.62,24.13,-13.95,.83],
    [-67.5,24.4,-13.04,-37,24.4,-12.23,.14])
}
