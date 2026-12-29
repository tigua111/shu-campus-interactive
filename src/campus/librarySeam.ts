import * as THREE from 'three'
import { stairLocal } from './libraryRoute'

/** Remove the old grille and dark backing within the rebuilt stair landing.
 * The poster at zone_c/27 and the rail at zone_c/59 are independent objects. */
export function removeLibraryLandingSign(scene: THREE.Scene) {
  for (const id of [60,52]) {
    const mesh=scene.getObjectByName(`PLAZA/zone_c/${id}`) as THREE.InstancedMesh|undefined
    if (!mesh?.isInstancedMesh) continue
    mesh.updateWorldMatrix(true,false,true)
    mesh.geometry.computeBoundingBox()
    const center=mesh.geometry.boundingBox!.getCenter(new THREE.Vector3())
    const m=new THREE.Matrix4(), p=new THREE.Vector3()
    let kept=0
    for (let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,m)
      p.copy(center).applyMatrix4(m).applyMatrix4(mesh.matrixWorld)
      const {u,v}=stairLocal(p.x,p.z)
      if (id===60 && u> -1.58 && u< -1.29 && v>6.77 && v<8.26 && p.y>26.82 && p.y<28.94) continue
      if (id===52 && Math.abs(u+1.96)<.08 && Math.abs(v-7.57)<.08 && Math.abs(p.y-29.195)<.05) continue
      if (kept!==i) {
        mesh.setMatrixAt(kept,m)
        mesh.instanceColor?.copyAt(kept,mesh.instanceColor,i)
      }
      kept++
    }
    if (kept===mesh.count) continue
    mesh.count=kept
    mesh.instanceMatrix.needsUpdate=true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    mesh.computeBoundingSphere()
  }
}
