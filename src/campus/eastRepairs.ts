import * as THREE from 'three'
import type { CampusWorld } from './world'

// C/p_comm/12: the outer edge of the landing. Local +d goes towards the track.
const angle = Math.atan(.15), c = Math.cos(angle), s = Math.sin(angle)
const x0 = 276.84, z0 = .715, top = 20.708, base = 18.205
const count = 18, run = .435, rise = (top-base)/count
export function entryPoint(d:number,side=0) {
  return {x:x0+d*c-side*s, z:z0+d*s+side*c}
}
export function entryFloor(x:number,z:number):number|undefined {
  if (x<269 || x>286 || z< -3 || z>5) return
  const d=(x-x0)*c+(z-z0)*s, side=(z-z0)*c-(x-x0)*s
  if (d< -6.73 || d>=run*count+.78 || Math.abs(side)>1.99) return
  // Entry paving sits 9.5 cm above the underlying terrain mesh.
  if (d>=run*count) return 18.08
  if (d>=0) return top-rise*(1+Math.floor(d/run))
  // Preserve the upper eight treads supplied by C/p_comm/8.
  if (d< -3.69) return top+.125*Math.min(8,Math.ceil((-3.69-d)/.354))
  return top
}

function buildEntry(east:THREE.Group) {
  // Only 19 partial triangles. Retain /8 (upper treads) and /12 (landing).
  east.getObjectByName('C/p_comm/11')?.removeFromParent()
  const steps=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial({color:0xb5b2aa,roughness:.94}),count*2)
  steps.name='eastRepair:communication-entry'
  steps.rotation.y=-angle
  steps.position.set(x0,0,z0)
  const m=new THREE.Matrix4()
  for(let i=0;i<count;i++) {
    const y=top-rise*(i+1), h=y-17.74
    steps.setMatrixAt(i,m.makeScale(run+.002,h,4.6).setPosition((i+.5)*run,y-h/2,0))
    steps.setColorAt(i,new THREE.Color(0xe4e2dc))
    steps.setMatrixAt(count+i,m.makeScale(.065,.032,4.6).setPosition((i+1)*run-.016,y-.012,0))
    steps.setColorAt(count+i,new THREE.Color(0xffffff))
  }
  steps.castShadow=steps.receiveShadow=true
  east.add(steps)
}

// Reach the paving with the trunk only, fixing the tip at the original fork.
// Moving all branches down puts them below the crown and through the ramp.
function rootTree(east:THREE.Group,world:CampusWorld) {
  const stems=east.getObjectByName('A/p_hall/14') as THREE.InstancedMesh|undefined
  if (!stems?.isInstancedMesh) return
  stems.geometry.computeBoundingBox()
  const bounds=stems.geometry.boundingBox!, m=new THREE.Matrix4()
  for(let i=0;i<stems.count;i++) {
    stems.getMatrixAt(i,m)
    const center=new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(stems.matrix)
    if (Math.hypot(center.x-139.67,center.z+43.76)>.5 || center.y>23) continue
    const length=(bounds.max.y-bounds.min.y)*m.elements[5]
    const delta=center.y-length/2-18.24
    if(delta<=0) continue
    m.elements[5]+=delta/(bounds.max.y-bounds.min.y)
    m.elements[13]-=delta/2
    stems.setMatrixAt(i,m)
    stems.instanceMatrix.needsUpdate=true
    stems.computeBoundingBox(); stems.computeBoundingSphere()
    if(!world.obstacles.some(o=>Math.hypot(o.x-center.x,o.z-center.z)<.35)) world.obstacles.push({x:center.x,z:center.z,r:.25})
    break
  }
}
export function finishEastRepairs(east:THREE.Group,world:CampusWorld) {
  if (east.userData.eastRepairsFinished) return
  east.userData.eastRepairsFinished=true
  // 傳播大廈校慶掛幅：只拆印刷面與側邊，後面的拱窗屬於原建築。
  east.getObjectByName('C/p_n6/0')?.removeFromParent()
  east.getObjectByName('C/p_n6/1')?.removeFromParent()
  buildEntry(east)
  rootTree(east,world)
}
