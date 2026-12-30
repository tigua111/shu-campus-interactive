import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { makeCrowdActor, type CampusPose } from '../src/campus/crowdActor'
import { FistView } from '../src/campus/fistView'

describe('campus gesture animation', () => {
  it('supports the four gesture poses without moving the actor anchor or feet', () => {
    const actor = makeCrowdActor(73, 'student')
    actor.root.position.set(2, actor.root.userData.profile.groundOffset, 4)
    const poses: CampusPose[] = ['recoil', 'angry', 'punch', 'guard']

    for (const pose of poses) {
      for (let frame = 0; frame < 24; frame++) {
        const progress = pose === 'punch' ? frame / 23 : 0
        actor.animate(pose, frame / 60, 0, 0, 0, 1 / 60, progress)
      }
      actor.root.updateMatrixWorld(true)
      const bounds = new THREE.Box3().setFromObject(actor.root)
      expect(actor.root.position.toArray()).toEqual([2, actor.root.userData.profile.groundOffset, 4])
      expect(bounds.min.y).toBeCloseTo(0, 3)
      actor.root.traverse((object) => expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
  })

  it('reaches the forward punch target at progress 0.48 and accepts old six-argument calls', () => {
    const actor = makeCrowdActor(74, 'student')
    for (let frame = 0; frame < 40; frame++) actor.animate('punch', 0, 0, 0, 0, 1 / 30, 0)
    actor.root.updateMatrixWorld(true)
    const start = new THREE.Box3().setFromObject(actor.root)

    for (let frame = 0; frame < 40; frame++) actor.animate('punch', 0, 0, 0, 0, 1 / 30, 0.48)
    actor.root.updateMatrixWorld(true)
    const hit = new THREE.Box3().setFromObject(actor.root)
    expect(hit.max.z).toBeGreaterThan(start.max.z + 0.04)

    actor.animate('idle', 0, 0, 0, 0, 1 / 60)
    actor.root.updateMatrixWorld(true)
    expect(actor.root.matrixWorld.elements.every(Number.isFinite)).toBe(true)
  })

  it('shows one sleeve fist, alternates sides, follows camera world transform, and hides below zero', () => {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100)
    camera.position.set(3, 1.7, 5)
    camera.rotation.set(-0.08, 0.35, 0, 'YXZ')
    camera.updateMatrixWorld(true)
    const cameraMatrix = camera.matrixWorld.clone()
    const view = new FistView(scene)
    const root = scene.getObjectByName('player-fist-view') as THREE.Group

    view.update(camera, 0, true)
    expect(camera.matrixWorld.equals(cameraMatrix)).toBe(true)
    expect(root.visible).toBe(true)
    expect(root.children).toHaveLength(2)
    expect(root.children[0].visible).toBe(true)
    expect(root.children[1].visible).toBe(false)
    const startDepth = root.children[0].position.z

    view.update(camera, 0.45, false)
    expect(root.children[0].visible).toBe(false)
    expect(root.children[1].visible).toBe(true)
    expect(root.children[1].position.z).toBeLessThan(startDepth)
    expect(root.matrixWorld.elements.every(Number.isFinite)).toBe(true)
    expect(scene.children.includes(camera)).toBe(false)

    view.update(camera, -1, true)
    expect(root.visible).toBe(false)
    expect(root.children.every((child) => !child.visible)).toBe(true)
  })
})
