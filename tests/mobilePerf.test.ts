import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { mobileCuller } from '../src/campus/mobileCull'
import { countVisibleDrawables } from '../src/campus/mobilePerf'

function cube(name: string, x: number, z = 0, size = 2): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), new THREE.MeshBasicMaterial())
  mesh.name = name
  mesh.position.set(x, 0, z)
  return mesh
}

function cameraLookingAt(x: number, z: number): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 2000)
  camera.lookAt(x, 0, z)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return camera
}

describe('手機渲染效能安全回歸', () => {
  it('可見繪製量統計會尊重父節點與 InstancedMesh instance 數', () => {
    const scene = new THREE.Scene()
    const visible = new THREE.Group()
    const instances = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial(),
      3,
    )
    for (let i = 0; i < 3; i++) instances.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 4, 0, 0))
    instances.instanceMatrix.needsUpdate = true
    visible.add(instances)
    const hidden = new THREE.Group()
    hidden.visible = false
    hidden.add(cube('hidden', 0))
    scene.add(visible, hidden)

    const result = countVisibleDrawables(scene)
    expect(result.visibleMeshes).toBe(1)
    expect(result.visibleTriangles).toBe(36)
  })

  it('第二次更新只測 sector window 內的候選，不退化成全場掃描', () => {
    const scene = new THREE.Scene()
    for (let ix = -6; ix <= 6; ix++) {
      for (let iz = -6; iz <= 6; iz++) scene.add(cube(`detail-${ix}-${iz}`, ix * 64, iz * 64))
    }
    const cull = mobileCuller(scene)
    const camera = cameraLookingAt(0, -1)
    cull(camera, true) // 初次更新需 full sweep，確保遠件也被關掉
    cull(camera, true)
    const stats = cull.stats()
    expect(stats.registered).toBe(169)
    expect(stats.indexed).toBe(169)
    expect(stats.candidateTests).toBeLessThan(stats.registered / 2)
    expect(stats.activeCandidates).toBe(stats.candidateTests)
  })

  it('手機已關閉 shadowMap 時，150m 內但超過細件距離的 castShadow 物件會裁掉', () => {
    const scene = new THREE.Scene()
    const farShadow = cube('detail-with-shadow', 110)
    farShadow.castShadow = true
    scene.add(farShadow)
    const cull = mobileCuller(scene)
    cull(cameraLookingAt(110, 0), true)
    expect(farShadow.visible).toBe(false)
  })

  it('預設隱藏的 library-six 與共用電梯轎廂不由 culler 接管，啟用或傳送後不丟模型', () => {
    const scene = new THREE.Scene()
    const library = new THREE.Group()
    library.name = 'library-six'
    library.visible = false
    library.position.x = 500
    library.add(cube('library-six-wall', 0))
    const cabin = new THREE.Group()
    cabin.name = 'campus-lifts/shared-cabin'
    cabin.visible = false
    cabin.position.x = -500
    cabin.add(cube('cabin-wall', 0))
    scene.add(library, cabin)

    const cull = mobileCuller(scene)
    const camera = cameraLookingAt(0, -1)
    cull(camera, true)
    expect(library.visible).toBe(false)
    expect(cabin.visible).toBe(false)

    // Access flow enables both after the culler was created; neither is
    // registered, so a distant transfer target is not immediately hidden.
    library.visible = true
    cabin.visible = true
    cull(camera, true)
    expect(library.visible).toBe(true)
    expect(cabin.visible).toBe(true)
  })
})
