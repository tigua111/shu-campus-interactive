import * as THREE from 'three'
import { stairLocal } from './libraryRoute'

// The first two canopy posts straddle the path, not the stair drop. The low
// glass has one quad per bay; the four steel bars instead span the entire run.
export function openLibraryPassage(scene:THREE.Scene) {
  const get=(id:number)=>scene.getObjectByName(`L/p_library/${id}`)
  const glass=get(10) as THREE.Mesh|undefined
  if (!glass?.geometry.index) return
  const pos=glass.geometry.getAttribute('position'), index=glass.geometry.index
  const lowerPane=(i:number)=>{
    const h=pos.getY(i)+glass.position.y
    if (h<32.21 || h>32.76) return false
    const {u,v}=stairLocal(pos.getX(i)+glass.position.x,pos.getZ(i)+glass.position.z)
    return u> -1.76 && u<.51 && v> -1.45 && v< -1.37
  }
  const keep:number[]=[]
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
    if (!(lowerPane(a)&&lowerPane(b)&&lowerPane(c))) keep.push(a,b,c)
  }
  glass.geometry.setIndex(keep)

  const m=new THREE.Matrix4(), world=new THREE.Matrix4(), rgb=new THREE.Color()
  for (const id of [12,13,18]) {
    const mesh=get(id) as THREE.InstancedMesh|undefined
    if (!mesh?.isInstancedMesh) continue
    let count=0
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,m)
      world.multiplyMatrices(mesh.matrix,m)
      const [x,y,z]=world.elements.slice(12,15)
      const {u,v}=stairLocal(x,z)
      // Remove only the seat in the opening, including legs and end fittings.
      if (u> -1.4 && u<.2 && v> -2.25 && v< -1.54 && y>31.93 && y<32.85) continue
      if (id===12 && Math.abs(x+108.513)<.01 && Math.abs(z+33.21)<.01 && y>32.18 && y<33.10) {
        // Unit boxes, local X along the rail. Hold the far end fixed.
        const cut=2.4/Math.hypot(world.elements[0],world.elements[2])
        for(let k=0;k<3;k++) {
          m.elements[12+k]+=m.elements[k]*cut/2
          m.elements[k]*=1-cut
        }
      }
      mesh.setMatrixAt(count,m)
      if (mesh.instanceColor && count!==i) {
        mesh.getColorAt(i,rgb)
        mesh.setColorAt(count,rgb)
      }
      count++
    }
    mesh.count=count
    mesh.instanceMatrix.needsUpdate=true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    mesh.computeBoundingSphere()
  }
}
