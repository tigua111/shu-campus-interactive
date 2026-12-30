import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { HeldView } from '../src/campus/heldView'
import { makeHeldModel } from '../src/campus/heldModels'

describe('held product view', () => {
  it('builds all store and tea-house products as metre-scale independent groups', () => {
    const models = Array.from({ length: 11 }, (_, sku) => makeHeldModel(sku))

    expect(new Set(models).size).toBe(11)
    for (const [sku, model] of models.entries()) {
      model.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(model)
      expect(model.userData.sku).toBe(sku)
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.01)
      expect(bounds.max.y).toBeLessThan(0.70)
      expect(bounds.getSize(new THREE.Vector3()).length()).toBeLessThan(0.80)
      model.traverse((object) => expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }

    expect(models[8].userData.brand).toBe('十八茶屋')
    expect(models[9].getObjectByName('lemon-slice')).toBeTruthy()
    expect(models[10].getObjectByName('winter-melon-foam')).toBeTruthy()
    expect(models[8].getObjectByName('pearl')).toBeTruthy()
  })

  it('keeps the previous SKU visible while an action is busy, then applies the queued SKU', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100)
    camera.position.set(3, 1.7, 5)
    camera.rotation.set(-0.08, 0.35, 0, 'YXZ')
    camera.updateMatrixWorld(true)
    const cameraMatrix = camera.matrixWorld.clone()
    const view = new HeldView(scene, camera)
    const root = scene.getObjectByName('player-held-view') as THREE.Group

    view.update(1 / 60, 4, true, false)
    expect(root.visible).toBe(true)
    expect(root.getObjectByName('right-hand-thumb')).toBeTruthy()
    expect(root.getObjectByName('right-hand-finger-0')).toBeTruthy()
    expect(camera.matrixWorld.equals(cameraMatrix)).toBe(true)

    view.play('eat')
    expect(view.busy).toBe(true)
    view.update(0.20, 8, true, false)
    expect(view.busy).toBe(true)
    expect(root.getObjectByName('held-model/4')).toBeTruthy()
    expect(root.getObjectByName('held-model/8')).toBeFalsy()

    view.update(0.70, 8, true, true)
    expect(view.busy).toBe(false)
    expect(root.getObjectByName('held-model/4')).toBeFalsy()
    expect(root.getObjectByName('held-model/8')).toBeTruthy()
    expect(root.matrixWorld.elements.every(Number.isFinite)).toBe(true)
  })

  it('retains a thrown visual until release completes, then hides with null SKU', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(70, 1, 0.56, 100)
    camera.updateMatrixWorld(true)
    const view = new HeldView(scene, camera)
    const root = scene.getObjectByName('player-held-view') as THREE.Group

    view.update(1 / 60, 10, true, false)
    view.play('throw')
    view.update(0.32, null, false, true)
    expect(view.busy).toBe(true)
    expect(root.visible).toBe(true)
    expect(root.getObjectByName('held-model/10')).toBeTruthy()

    view.update(0.40, null, false, false)
    expect(view.busy).toBe(false)
    expect(root.visible).toBe(false)
    expect(root.getObjectByName('held-model/10')).toBeFalsy()
  })
})
