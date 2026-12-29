import * as THREE from 'three'
import { plazaLocal, plazaPoint } from './plazaWalk'
import { studioU } from './studioWall'

// The outdoor packs contain opaque stand-ins at r=7.11 and 7.24. Their
// baked window images hide the actual studio behind the r=7.16 glass.
// Only remove these panels, not the curved sill, framing, or sign.
function clearStudioGlass(scene: THREE.Scene) {
  const glass = scene.getObjectByName('STUDIO/i_food/19') as THREE.Mesh | undefined
  if (!glass?.geometry.index) return
  for (const name of ['PLAZA/zone_c/44','PLAZA/zone_c/45','GLASS/p_plaza3/2']) {
    scene.getObjectByName(name)?.removeFromParent()
  }
  // Don't tint the view through the window or mutate a shared material.
  if (glass.userData.clearPane) return
  glass.material = new THREE.MeshBasicMaterial({
    color: 0xebf8ff, transparent: true, opacity: .035, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  })
  glass.castShadow = glass.receiveShadow = false
  glass.userData.clearPane = true
}

// Cut complete panel bays, including the sill, without cutting the sign above.
export function openStudioEntry(scene:THREE.Scene) {
  clearStudioGlass(scene)
  const point = new THREE.Vector3()
  for (const name of ['PLAZA/zone_c/32','GLASS/p_plaza3/3','STUDIO/i_food/18','STUDIO/i_food/19']) {
    const mesh = scene.getObjectByName(name) as THREE.Mesh | undefined
    if (!mesh?.geometry.index) continue
    const index = mesh.geometry.index, pos = mesh.geometry.getAttribute('position')
    const width = name.startsWith('PLAZA') ? 1.13 : .97
    const part = new Uint8Array(pos.count)
    for (let i=0; i<pos.count; i++) {
      point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix)
      if (point.y < 23.4 || point.y > 26.03) continue
      const {u,v} = plazaLocal(point.x,point.z)
      if (Math.abs(u-studioU)<width && v>4.8 && v<5.48) part[i] = 1
    }
    const keep:number[] = []
    for (let i=0; i<index.count; i+=3) {
      const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
      if (!(part[a] && part[b] && part[c])) keep.push(a,b,c)
    }
    mesh.geometry.setIndex(keep)
  }
  const posts = scene.getObjectByName('PLAZA/zone_c/60') as THREE.InstancedMesh | undefined
  if (!posts?.isInstancedMesh || scene.getObjectByName('plaza:studio-threshold')) return
  const m = new THREE.Matrix4(), color = new THREE.Color()
  for (let i=0; i<posts.count; i++) {
    posts.getMatrixAt(i,m)
    point.setFromMatrixPosition(m).applyMatrix4(posts.matrix)
    const {u,v} = plazaLocal(point.x,point.z)
    if (Math.abs(u-studioU)>.10 || Math.abs(v-5.2)>.08 || Math.abs(point.y-24.85)>.1) continue
    posts.getMatrixAt(posts.count-1,m)
    posts.setMatrixAt(i,m)
    if (posts.instanceColor) {
      posts.getColorAt(posts.count-1,color)
      posts.setColorAt(i,color)
      posts.instanceColor.needsUpdate = true
    }
    posts.count--
    posts.instanceMatrix.needsUpdate = true
    break
  }
  const pos = plazaPoint(studioU,5.13), axis = plazaPoint(studioU+1,5.13)
  const threshold = new THREE.Mesh(new THREE.BoxGeometry(1.94,.12,.62), new THREE.MeshStandardMaterial({color:0x77716b, roughness:.75}))
  threshold.name = 'plaza:studio-threshold'
  threshold.rotation.y = Math.atan2(pos.z-axis.z,axis.x-pos.x)
  threshold.position.set(pos.x,23.535,pos.z)
  threshold.receiveShadow = true
  posts.parent?.add(threshold)
}
