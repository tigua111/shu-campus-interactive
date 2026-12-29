import * as THREE from 'three'

/**
 * 手機 culler 的最後一次更新摘要。這些數字是 CPU 裁切工作量，不是 FPS；
 * 可用於無 GPU 的回歸比較，確認候選數沒有退化成全場掃描。
 */
export interface MobileCullStats {
  frames: number
  registered: number
  indexed: number
  permanent: number
  candidateTests: number
  activeCandidates: number
  visibilityChanges: number
  hiddenByCuller: number
}

export interface MobileDrawStats {
  visibleMeshes: number
  visibleTriangles: number
  visibleLines: number
  visibleSprites: number
}

/**
 * 估算目前 scene 會交給 renderer 的可見 primitive 數量。
 *
 * 這不是 renderer.info.render.calls 的替代品：同材質/幾何可能合批與拆批，
 * 但它能在 node/vitest 沒有 WebGL 的情況下穩定比較 culler 前後的可見模型量。
 */
export function countVisibleDrawables(root: THREE.Object3D): MobileDrawStats {
  const result: MobileDrawStats = { visibleMeshes: 0, visibleTriangles: 0, visibleLines: 0, visibleSprites: 0 }
  const visit = (object: THREE.Object3D, parentVisible: boolean): void => {
    const visible = parentVisible && object.visible
    if (!visible) return
    if (object instanceof THREE.Mesh) {
      result.visibleMeshes++
      const index = object.geometry.getIndex()
      const vertices = object.geometry.getAttribute('position')?.count ?? 0
      const triangles = index ? index.count / 3 : vertices / 3
      result.visibleTriangles += triangles * (object instanceof THREE.InstancedMesh ? object.count : 1)
    } else if (object instanceof THREE.Line) {
      result.visibleLines++
    } else if (object instanceof THREE.Sprite) {
      result.visibleSprites++
    }
    for (const child of object.children) visit(child, visible)
  }
  visit(root, true)
  return result
}
