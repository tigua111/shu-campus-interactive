import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { SeasonTrees } from '../src/campus/seasonTrees'

function cameraAt(x = 0, y = 8, z = 18): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 800)
  camera.position.set(x, y, z)
  camera.lookAt(0, 2, 0)
  camera.updateMatrixWorld(true)
  return camera
}

function treeScene(instanced = true): { scene: THREE.Scene; leaves: THREE.Mesh | THREE.InstancedMesh; bark: THREE.Mesh } {
  const scene = new THREE.Scene()
  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x4f9d58, roughness: 0.62 })
  leafMaterial.name = 'campus-leaf'
  const hook = () => undefined
  leafMaterial.onBeforeCompile = hook
  const barkMaterial = new THREE.MeshStandardMaterial({ color: 0x76513d, roughness: 0.9 })
  barkMaterial.name = 'campus-bark'

  const bark = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 3, 6), barkMaterial)
  bark.name = 'tree-trunk'
  bark.position.y = 1.5
  scene.add(bark)

  let leaves: THREE.Mesh | THREE.InstancedMesh
  if (instanced) {
    const batch = new THREE.InstancedMesh(new THREE.SphereGeometry(1.4, 8, 5), leafMaterial, 6)
    batch.name = 'tree-leaf'
    for (let i = 0; i < batch.count; i++) {
      batch.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 4 - 10, 4.2 + (i % 2) * 0.2, 0))
      batch.setColorAt(i, new THREE.Color(0.7 + i * 0.02, 0.86, 0.72))
    }
    batch.instanceMatrix.needsUpdate = true
    batch.instanceColor!.needsUpdate = true
    leaves = batch
  } else {
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.4, 8, 5), leafMaterial)
    crown.name = 'tree-leaf'
    crown.position.y = 4.2
    leaves = crown
    scene.add(crown)
  }
  if (instanced) scene.add(leaves)
  return { scene, leaves, bark }
}

describe('SeasonTrees', () => {
  it('只控制有樹訊號的葉材質，不改樹幹且保留既有 shader hook', () => {
    const { scene, leaves, bark } = treeScene(false)
    const source = leaves.material as THREE.MeshStandardMaterial
    const hook = source.onBeforeCompile
    new SeasonTrees(scene, false, false).update(1, cameraAt(), 'spring', 0, false)
    const changed = (leaves.material as THREE.MeshStandardMaterial)
    expect(changed).not.toBe(source)
    expect(changed.onBeforeCompile).toBe(hook)
    expect(changed.color.g).toBeGreaterThan(changed.color.r)
    expect((bark.material as THREE.MeshStandardMaterial).color.getHex()).toBe(0x76513d)
  })

  it('夏季恢復原色，秋季在同一批次產生橙黃楓紅多層，常綠材質保持綠色', () => {
    const { scene, leaves } = treeScene(true)
    const batch = leaves as THREE.InstancedMesh
    const original = batch.instanceColor!.array.slice()
    const controller = new SeasonTrees(scene, false, false)
    const camera = cameraAt(0, 8, 30)
    controller.update(1, camera, 'autumn', 0, false)
    const autumn = batch.instanceColor!.array.slice()
    expect(autumn).not.toEqual(original)
    const autumnColors = new Set<string>()
    for (let i = 0; i < batch.count; i++) autumnColors.add(Array.from(autumn.slice(i * 3, i * 3 + 3)).map(v => Number(v).toFixed(3)).join(','))
    expect(autumnColors.size).toBeGreaterThanOrEqual(3)
    controller.update(1, camera, 'summer', 0, false)
    expect(Array.from(batch.instanceColor!.array)).toEqual(Array.from(original))
  })

  it('花瓣／落葉與積雪都各自只有單一批次，inside 隱藏、snow>0 顯示樹梢積雪', () => {
    const { scene } = treeScene(true)
    const controller = new SeasonTrees(scene, false, false)
    const camera = cameraAt(0, 8, 30)
    controller.update(1, camera, 'spring', 0, false)
    const fall = scene.getObjectByName('season-tree-fall') as THREE.Points
    const snow = scene.getObjectByName('season-tree-snow') as THREE.InstancedMesh
    expect(fall).toBeDefined()
    expect(fall.visible).toBe(true)
    expect(snow.visible).toBe(false)
    controller.update(1, camera, 'winter', 0.8, false)
    expect(snow.visible).toBe(true)
    expect((snow.material as THREE.MeshStandardMaterial).opacity).toBeGreaterThan(0)
    controller.update(1, camera, 'winter', 0.8, true)
    expect(fall.visible).toBe(false)
    expect(snow.visible).toBe(false)
  })

  it('coarse/reduced 裝置仍有效果但降低點與積雪實例數，更新不需再次掃描場景', () => {
    const { scene } = treeScene(true)
    const controller = new SeasonTrees(scene, true, true)
    const camera = cameraAt(0, 8, 30)
    controller.update(1, camera, 'autumn', 1, false)
    const fall = scene.getObjectByName('season-tree-fall') as THREE.Points
    const snow = scene.getObjectByName('season-tree-snow') as THREE.InstancedMesh
    expect(fall.geometry.getAttribute('position').count).toBeLessThanOrEqual(44)
    expect(snow.count).toBeLessThanOrEqual(64)
    const traverse = scene.traverse
    let traversed = 0
    scene.traverse = ((callback: (object: THREE.Object3D) => void) => {
      traversed++
      return traverse.call(scene, callback)
    }) as THREE.Scene['traverse']
    controller.update(0.016, camera, 'autumn', 1, false)
    expect(traversed).toBe(0)
  })
})
