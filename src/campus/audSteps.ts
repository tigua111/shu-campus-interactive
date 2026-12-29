import * as THREE from 'three'
import type { Rail } from './railCollision'

// Measured top faces of p_hall/6. Both flights turn onto the same landing;
// the lower door and its brick stairs run underneath the wide upper flight.
const ends = [
  { foot:101.08, join:102.927, low:20.21, top:21.412, count:7 },
  { foot:139.59, join:136.326, low:18.74, top:20.956, count:13 },
]
function run(x:number,a:number,b:number,low:number,high:number,count:number) {
  const i=Math.min(count,Math.max(1,1+Math.floor(count*(x-a)/(b-a))))
  return low+(high-low)*i/count
}
const rampCorrection=2.5/(136.588-122.14)
function rampDrop(x:number) { return (x-122.14)*rampCorrection }
export function northFloor(x:number,z:number,feet?:number) {
  if (z< -55.04 || z> -44.5 || x<101.08 || x>139.59) return
  if (z<= -50.74) {
    for (const {foot,join,low,top,count} of ends) {
      if ((x-foot)*(x-join)<=0) return run(x,foot,join,low,top,count)
    }
    if (x<106.084) return run(x,102.927,106.084,21.412,22.78,9)
    if (x<107.429) return 22.78
    if (x<111.722) return run(x,107.429,112.12,22.78,25.21,16)
    if (x<=126.903) return 25.21
    if (x<=131.301) return run(x,131.301,126.443,22.78,25.21,16)
    if (x<=132.683) return 22.78
    return run(x,136.326,132.683,20.956,22.78,12)
  }
  if (z>= -47.287 && z<= -44.62 && x>=110.45 && x<=136.588 && (feet===undefined || feet<24.2)) {
    if (x<112.507) return run(x,110.45,112.507,20.03,21.21,7)
    if (x<116.067) return run(x,112.507,116.067,21.21,22.69,10)
    if (x<=122.14) return 22.69
    return 22.69-1.54*(x-122.14)/(136.588-122.14)-rampDrop(x)
  }
  if (x<111.93 || x>126.8 || (feet!==undefined && feet<24.2)) return
  if (z< -50.71) return 25.21
  return run(z,-50.71,-47.13,25.21,26.86,11)
}

// Extend the existing return flights only at the two ends where the simulator's
// terrain sits below the source survey. Share one draw call and close the base.
export function meetNorthGround(east:THREE.Group) {
  const ramp=east.getObjectByName('A/p_hall/6') as THREE.Mesh|undefined
  if (!ramp || ramp.userData.northFitted) return
  ramp.userData.northFitted=true
  const p=ramp.geometry.getAttribute('position'), v=new THREE.Vector3()
  for(let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i).applyMatrix4(ramp.matrix)
    if(v.x<122.13 || v.x>136.6 || v.z< -47.57 || v.z> -44.61 || v.y>22.82) continue
    p.setY(i,(v.y<20.42 ? 18 : v.y-rampDrop(v.x))-ramp.position.y)
  }
  p.needsUpdate=true
  ramp.geometry.computeBoundingSphere()
  // Apply the same shear to complete railing instances, not just their origins.
  const handrail=east.getObjectByName('A/p_hall/10') as THREE.InstancedMesh|undefined
  if(handrail?.isInstancedMesh) {
    handrail.geometry.computeBoundingBox()
    const mid=handrail.geometry.boundingBox!.getCenter(new THREE.Vector3())
    const m=new THREE.Matrix4(), inverse=handrail.matrix.clone().invert()
    const shear=new THREE.Matrix4().set(1,0,0,0,-rampCorrection,1,0,122.14*rampCorrection,0,0,1,0,0,0,0,1)
    for(let i=0;i<handrail.count;i++) {
      handrail.getMatrixAt(i,m);m.premultiply(handrail.matrix)
      v.copy(mid).applyMatrix4(m)
      if(v.x>122.15 && v.x<136.6 && v.z> -47.57 && v.z< -44.61 && v.y<24) handrail.setMatrixAt(i,m.premultiply(shear).premultiply(inverse))
    }
    handrail.instanceMatrix.needsUpdate=true
    handrail.computeBoundingSphere()
  }
  const boxes:number[][]=[]
  for (const {foot,join,low,top,count} of ends) {
    const dx=(join-foot)/count
    for (let i=0;i<count;i++) {
      const x=foot+(i+.5)*dx, y=run(x,foot,join,low,top,count)
      boxes.push([x,y,-52.942,Math.abs(dx),4.19])
    }
  }
  boxes.push([119.627,20.411,-52.942,33.4,4.78])
  boxes.push([119.365,25.21,-50.725,14.868,.034,24.81])
  const dx=(112.507-110.45)/7
  for(let i=0;i<7;i++) {
    const x=110.45+(i+.5)*dx
    boxes.push([x,northFloor(x,-46,20)!,-45.954,dx,2.667])
  }
  boxes.push([117.3235,20.91,-45.954,9.633,2.667])
  const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({color:0xbab8b1,roughness:.95}),boxes.length)
  mesh.name='hall:north-foundation'
  const m=new THREE.Matrix4()
  boxes.forEach(([x,y,z,w,d,base=18],i)=>mesh.setMatrixAt(i,m.makeScale(w,y-base,d).setPosition(x,(y+base)/2,z)))
  mesh.castShadow=mesh.receiveShadow=true
  east.add(mesh)
}

export const northRails:Rail[]=[
  // Lower face of the stair plinth and retaining wall below the brick stairs.
  [102.93,21,-50.57,136.32,20.4,-50.57,.06],
  [111,21,-47.39,136.59,20.42,-47.39,.05],
  [102.71,22.35,-52.91,106.08,23.7,-52.91,.035],
  [106.08,23.7,-52.91,107.43,23.7,-52.91,.035],
  [107.43,23.7,-52.91,111.83,26.14,-52.91,.035],
  [111.83,26.14,-52.91,112.95,26.14,-52.91,.035],
  [125.8,26.14,-52.91,126.75,26.14,-52.91,.035],
  [126.75,26.14,-52.91,131.3,23.7,-52.91,.035],
  [131.3,23.7,-52.91,132.68,23.7,-52.91,.035],
  [132.68,23.7,-52.91,136.6,21.96,-52.91,.035],
]
for (const z of [-55.18,-50.68]) {
  const points=[[101.08,21.12],[106.08,23.7],[107.43,23.7],[111.83,26.14],[126.75,26.14],[131.3,23.7],[132.68,23.7],[139.59,19.72]]
  for(let i=1;i<points.length;i++) {
    const [x,y]=points[i-1], [X,Y]=points[i]
    if(z> -51 && x===111.83) continue
    northRails.push([x,y,z,X,Y,z,.09])
  }
}
for (const x of [111.8,114.49,124.24,126.9]) {
  northRails.push([x,26.12,-50.71,x,27.78,-47.13,.045])
  if (x<112 || x>126) northRails.push([x,27.4,-47.13,x,27.4,-44.6,.12])
}
