import * as THREE from 'three'

/** The two arrows are in different atlases. Keep the solid t51 sign and
 * remove only the duplicate t199 quad, not the maps and studio labels. */
export function fitFacadeSigns(scene: THREE.Scene) {
  const sign = scene.getObjectByName('SIGNS/p_signs/0') as THREE.Mesh | undefined
  const extra = scene.getObjectByName('GLASS/p_plaza3/5') as THREE.Mesh | undefined
  if (!sign || !extra?.geometry.index || sign.userData.arrowMounted) return
  const p = sign.geometry.getAttribute('position')
  const q = extra.geometry.getAttribute('position'), idx = extra.geometry.index
  const keep: number[] = [], corners: number[] = []
  const v = new THREE.Vector3()
  sign.updateWorldMatrix(true,false,true)
  extra.updateWorldMatrix(true,false,true)
  for (let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i).applyMatrix4(sign.matrixWorld)
    if (Math.abs(v.x+99.039)<.35 && Math.abs(v.y-28.135)<.12 && Math.abs(v.z+31.179)<.2) corners.push(i)
  }
  function duplicate(i:number) {
    v.fromBufferAttribute(q,i).applyMatrix4(extra!.matrixWorld)
    return Math.abs(v.x+98.336)<.46 && Math.abs(v.y-27.95)<.14 && Math.abs(v.z+30.831)<.26
  }
  for (let i=0;i<idx.count;i+=3) {
    const a=idx.getX(i), b=idx.getX(i+1), c=idx.getX(i+2)
    if (!(duplicate(a)&&duplicate(b)&&duplicate(c))) keep.push(a,b,c)
  }
  if (!corners.length || idx.count-keep.length!==6) return
  // PLAZA/zone_c/0 pier front: (-99.753,-30.800) to (-99.191,-31.106).
  // Match its 64 cm face, retaining the sign's depth, lettering and arrow.
  const inverse=sign.matrixWorld.clone().invert()
  for (const i of corners) {
    v.fromBufferAttribute(p,i).applyMatrix4(sign.matrixWorld)
    v.set(-99.472+.73*(v.x+99.039)+.004, 28.125+.73*(v.y-28.135), -30.953+.73*(v.z+31.179)+.007)
    v.applyMatrix4(inverse)
    p.setXYZ(i,v.x,v.y,v.z)
  }
  p.needsUpdate=true
  sign.geometry.computeBoundingSphere()
  extra.geometry.setIndex(keep)
  sign.userData.arrowMounted=true
}
