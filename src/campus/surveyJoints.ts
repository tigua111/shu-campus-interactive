import * as THREE from 'three'
import type { Rail } from './railCollision'

// End points measured on the imported wall faces. The small overlap is inside
// the jamb, not across the stairs or either working elevator door.
export const returns = [
  {name:'map-jamb',source:'PLAZA/zone_c/8',a:[-104.84,-16.52],b:[-104.30,-16.37],bottom:22.45,top:32.72,width:.21},
  {name:'poster-return',source:'PLAZA/zone_c/8',a:[-104.48,-19.36],b:[-102.59,-17.92],bottom:22.45,top:26.28,width:.24},
  {name:'library-jamb',source:'L/p_library/0',a:[-105.17,-34.56],b:[-104.73,-33.89],bottom:29.65,top:31.95,width:.24},
] as const
export function closeReturns(scene:THREE.Scene,rails:Rail[]) {
  for(const {name,source,a:[x,z],b:[X,Z],bottom,top,width} of returns) {
    const src=scene.getObjectByName(source) as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>
    if(!src) continue
    const material=src.material.clone()
    material.vertexColors=false
    const length=Math.hypot(X-x,Z-z), height=top-bottom
    const g=new THREE.BoxGeometry(length,height,width)
    // Reuse the teacher's metre-based UV scale rather than stretching one tile.
    const p=g.attributes.position, n=g.attributes.normal, uv=g.attributes.uv
    for(let i=0;i<p.count;i++) {
      const u=Math.abs(n.getX(i))>.5?p.getZ(i):p.getX(i)
      const v=Math.abs(n.getY(i))>.5?p.getZ(i):p.getY(i)+(top+bottom)/2-7.85
      uv.setXY(i,u,v)
    }
    const wall=new THREE.Mesh(g,material)
    wall.name='join:'+name
    wall.position.set((X+x)/2,(top+bottom)/2,(Z+z)/2)
    wall.rotation.y=Math.atan2(z-Z,X-x)
    wall.castShadow=wall.receiveShadow=true
    scene.add(wall)
    for(let y=bottom+.92;y<top;y+=1.8) rails.push([x,y,z,X,y,Z,width/2])
  }
}

// p_hall/1's original walls have sheared bottoms after fitting the ramp.
// Recess each exposed face by 6 mm to keep the original wall in front.
export const hallBase = {west:134.448,east:137.21,north:-44.825,south:-33.55,base:17.25,top:20.54}
export function closeHall(scene:THREE.Scene,rails:Rail[]) {
  const {west:x,east:X,north:z,south:Z,base,top}=hallBase
  const pier=new THREE.Mesh(new THREE.BoxGeometry(X-x,top-base,Z-z),new THREE.MeshStandardMaterial({color:0xb8ac95,roughness:.96}))
  pier.position.set((x+X)/2,(base+top)/2,(z+Z)/2)
  pier.name='hall:corner-footing'
  pier.castShadow=pier.receiveShadow=true
  scene.add(pier)
  rails.push([x,19.55,z,X,19.55,z,.015],[X,19.55,z,X,19.55,Z,.015])
}
