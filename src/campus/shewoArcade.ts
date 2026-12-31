import * as THREE from 'three'
import { Batch } from './audPlaza'
import { paveCampus, surface } from './campusFinishes'
import { terrainBaseHeight } from './data'
import type { Rail } from './railCollision'

// Follow the surveyed elliptical stair drum. It also runs to the roof, so only
// reuse its ground-level profile without editing the material of the tower.
export function arcadeProfile(mesh:THREE.Mesh) {
  const p=mesh.geometry.getAttribute('position'),v=new THREE.Vector3()
  const points:THREE.Vector3[]=[]
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrix)
    if(v.y>22.1 || v.x < -1 || v.x>3.3 || v.z< -47.1 || v.z> -42.4) continue
    if(!points.some(q=>q.distanceToSquared(v)<1e-8))points.push(v.clone())
  }
  const angle=(q:THREE.Vector3)=>Math.atan2(q.z+44.735,2.94-q.x)
  return points.sort((a,b)=>angle(a)-angle(b))
}
export function finishShewoArcade(scene:THREE.Scene, rails:Rail[]){
  const shell=scene.getObjectByName('SE/zone_d/5') as THREE.Mesh|undefined
  if(!shell || scene.getObjectByName('shewo:arcade'))return
  const curve=arcadeProfile(shell)
  if(curve.length<10)return
  const root=new THREE.Group(),batch=new Batch()
  root.name='shewo:arcade';scene.add(root)
  const basic=(color:number)=>new THREE.MeshBasicMaterial({color})
  const stone=basic(0xb6aca0), base=basic(0x635952), bronze=basic(0x443d38), glass=basic(0x47606a), light=basic(0xfff4ce)
  const clay=new THREE.MeshLambertMaterial({map:surface('clay'),side:THREE.DoubleSide,emissive:0x493733})
  function wrap(mat:THREE.Material,y0:number,y1:number,offset:number){
    const pos:number[]=[],uv:number[]=[],indices:number[]=[]
    let run=0
    curve.forEach((q,i)=>{
      const dx=q.x-2.94,dz=q.z+44.735,len=Math.hypot(dx,dz)
      if(i)run+=q.distanceTo(curve[i-1])
      for(const y of [y0,y1]){
        pos.push(q.x+offset*dx/len,y,q.z+offset*dz/len);uv.push(run/2.65,(y-22.6)/2.65)
      }
      const k=i*2
      if(i)indices.push(k-2,k,k+1,k-2,k+1,k-1)
    })
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    g.setIndex(indices);g.computeVertexNormals();mat.side=THREE.DoubleSide;batch.add(mat,g)
  }
  wrap(clay,22.29,25.43,.019);wrap(base,22.28,22.6,.042);wrap(stone,22.6,22.66,.045);wrap(stone,25.16,25.43,.04)
  for(let i=1;i<curve.length;i+=2){
    const a=curve[i-1],b=curve[Math.min(i+1,curve.length-1)]
    rails.push([a.x,23.3,a.z,b.x,23.3,b.z,.046])
  }
  // zone_d/37 and /38 are shared across the campus. The existing door reveal
  // runs from x=-1.99 to 1.20. Add only the two masonry cheeks, not a wall across it.
  for(const [a,b] of [[-7.26,-2],[1.22,2.4]]){
    batch.box(clay,a,b,22.26,25.42,-47.847,-47.773,2.65)
    batch.box(base,a,b,22.27,22.61,-47.78,-47.71)
    batch.box(stone,a,b,22.61,22.68,-47.78,-47.7)
  }
  for(let i=0;i<4;i++){
    const x=-1.59+.8*i
    batch.boxAt(glass,.746,2.65,.042,x,23.8,-47.64)
    batch.boxAt(bronze,.047,2.77,.08,x-.383,23.8,-47.6)
    batch.boxAt(stone,.747,.056,.06,x,23.32,-47.598)
  }
  batch.box(stone,-2.08,1.27,25.1,25.36,-47.78,-47.51)
  batch.box(bronze,-2.04,1.28,22.31,22.5,-47.76,-47.57)
  rails.push([-7.23,23.35,-47.65,2.36,23.35,-47.65,.06])
  batch.box(stone,-7.28,2.39,25.35,25.415,-47.88,-41.66)
  for(const x of [-5.62,-3.0,-.39]){
    batch.boxAt(bronze,.43,.067,1.65,x,25.315,-44.81)
    batch.boxAt(light,.36,.031,1.56,x,25.272,-44.81)
  }
  // Cap the actual square post; keep the public path on its south side clear.
  batch.boxAt(base,.58,.41,.48,-3.582,22.46,-41.43)
  batch.boxAt(stone,.625,.084,.525,-3.582,22.694,-41.43)
  rails.push([-3.831,23.3,-41.43,-3.333,23.3,-41.43,.21])
  batch.flush(root,false)
  // Bridge the separate white survey slabs without changing window heights or
  // building footprints. Use the same absolute tile grid as the adjacent path.
  const g=new THREE.PlaneGeometry(21.25,12.63,43,26).rotateX(-Math.PI/2).translate(3.12,0,-41.52)
  const p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    p.setY(i,Math.max(x<2.52?22.36:22.31,terrainBaseHeight(x,z)+.084))
  }
  g.computeVertexNormals()
  const floor=new THREE.Mesh(g,paveCampus(g));floor.receiveShadow=true;floor.name='shewo:arcade-pavers';root.add(floor)
}
