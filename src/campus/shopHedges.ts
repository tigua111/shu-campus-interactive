import * as THREE from 'three'
import { SHOP_Y, shopLocal } from './shopWalk'

export function trimShopHedges(scene: THREE.Scene): void {
  // The same leaf cards are used for low hedges and the crowns of two trees.
  // In this survey their centres are separated by the shop floor elevation.
  const leaves = scene.getObjectByName('SHOPS/p_shops2/12') as THREE.InstancedMesh | undefined
  if (leaves?.isInstancedMesh) {
    const matrix = new THREE.Matrix4()
    let kept = 0
    for (let i = 0; i < leaves.count; i++) {
      leaves.getMatrixAt(i, matrix)
      if (matrix.elements[13] + leaves.position.y < SHOP_Y) continue
      leaves.setMatrixAt(kept, matrix)
      // Preserve the normalized byte colours without a float round-trip.
      leaves.instanceColor?.array.copyWithin(kept * 3, i * 3, i * 3 + 3)
      kept++
    }
    leaves.count = kept
    leaves.instanceMatrix.needsUpdate = true
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true
    leaves.computeBoundingSphere()
  }

  // Small blossoms are baked into the facade meshes. Remove only complete triangles
  // inside the two shrub beds, leaving the railing, trees and taller planting intact.
  function clearBed(id: number, left: number, right: number, near: number, far: number) {
    const mesh = scene.getObjectByName(`SHOPS/p_shops2/${id}`) as THREE.Mesh | undefined
    const index = mesh?.geometry.index
    if (!mesh || !index) return
    const pos = mesh.geometry.getAttribute('position')
    const inside = new Uint8Array(pos.count)
    const p = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix)
      const { u, v } = shopLocal(p.x, p.z)
      if (p.y < SHOP_Y && u > left && u < right && v > near && v < far) inside[i] = 1
    }
    const indices: number[] = []
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      if (!inside[a] || !inside[b] || !inside[c]) indices.push(a, b, c)
    }
    mesh.geometry.setIndex(indices)
  }
  clearBed(2, 12.7, 19.5, 4.68, 4.91)
  clearBed(3, 9.75, 13.5, 4.9, 5.85)
}
