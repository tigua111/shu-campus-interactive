import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { makeCrowdActor } from '../src/campus/crowdActor'

function visibleRailParts(actor: ReturnType<typeof makeCrowdActor>) {
  const names: string[] = []
  actor.root.traverseVisible((object) => {
    if (object.name === 'rail-cigarette' || object.name === 'rail-ember') names.push(object.name)
  })
  return names
}

describe('欄杆 smoke pose', () => {
  it('沿用雙腿骨架，第一次 smoke 才建立命名持物 Mesh，並以共用資源渲染', () => {
    const actor = makeCrowdActor(211, 'student')
    expect(actor.hands.legs).toHaveLength(2)
    expect(actor.root.getObjectByName('rail-cigarette')).toBeUndefined()
    expect(actor.root.getObjectByName('rail-ember')).toBeUndefined()

    actor.animate('idle', 0, 0, 0, 0, 1 / 30)
    expect(actor.root.getObjectByName('rail-ember')).toBeUndefined()

    for (let i = 0; i < 18; i++) actor.animate('smoke', i / 30, 0, 0, 0, 1 / 30)
    actor.root.updateMatrixWorld(true)

    const cigarette = actor.root.getObjectByName('rail-cigarette')
    const filter = actor.root.getObjectByName('rail-filter')
    const ember = actor.root.getObjectByName('rail-ember')
    expect(cigarette).toBeInstanceOf(THREE.Mesh)
    expect(filter).toBeInstanceOf(THREE.Mesh)
    expect(ember).toBeInstanceOf(THREE.Mesh)
    expect(visibleRailParts(actor)).toEqual(['rail-cigarette', 'rail-ember'])
    expect((cigarette as THREE.Mesh).geometry).toBeInstanceOf(THREE.CylinderGeometry)
    expect((filter as THREE.Mesh).geometry).toBeInstanceOf(THREE.CylinderGeometry)
    expect((ember as THREE.Mesh).geometry).toBeInstanceOf(THREE.SphereGeometry)
    expect(((cigarette as THREE.Mesh).geometry as THREE.CylinderGeometry).parameters.height).toBeCloseTo(0.07)
    expect(((filter as THREE.Mesh).geometry as THREE.CylinderGeometry).parameters.height).toBeCloseTo(0.022)
    expect(((ember as THREE.Mesh).geometry as THREE.SphereGeometry).parameters.radius).toBeCloseTo(0.008)

    const other = makeCrowdActor(212, 'student')
    other.animate('smoke', 1, 0, 0, 0, 1 / 30)
    const otherCigarette = other.root.getObjectByName('rail-cigarette') as THREE.Mesh
    const otherEmber = other.root.getObjectByName('rail-ember') as THREE.Mesh
    expect((cigarette as THREE.Mesh).geometry).toBe(otherCigarette.geometry)
    expect((cigarette as THREE.Mesh).material).toBe(otherCigarette.material)
    expect((ember as THREE.Mesh).geometry).toBe(otherEmber.geometry)
    expect((ember as THREE.Mesh).material).toBe(otherEmber.material)
  })

  it('右手會週期舉到臉側再放下，切離 smoke 時持物不進批次可見集合', () => {
    const actor = makeCrowdActor(213, 'student')
    const emberY: number[] = []
    const emberPositions: THREE.Vector3[] = []
    for (let i = 0; i <= 32; i++) {
      actor.animate('smoke', i * 0.2, 0, 0, 0, 0.2)
      actor.root.updateMatrixWorld(true)
      const ember = actor.root.getObjectByName('rail-ember')!
      const position = new THREE.Vector3()
      ember.getWorldPosition(position)
      emberY.push(position.y)
      emberPositions.push(position)
      actor.root.traverse((object) => expect(object.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
    expect(Math.max(...emberY) - Math.min(...emberY)).toBeGreaterThan(0.04)

    const raised = emberPositions[emberY.indexOf(Math.max(...emberY))]
    const head = new THREE.Vector3()
    actor.hands.head.getWorldPosition(head)
    expect(raised.z).toBeGreaterThan(head.z + 0.02)

    actor.animate('idle', 7, 0, 0, 0, 0.2)
    actor.root.updateMatrixWorld(true)
    expect(visibleRailParts(actor)).toEqual([])
    expect(actor.root.getObjectByName('rail-cigarette-hold')!.visible).toBe(false)

    actor.animate('smoke', 8, 0, 0, 0, 0.2)
    expect(actor.root.getObjectByName('rail-cigarette')).toBeDefined()
    expect(actor.root.getObjectByName('rail-ember')).toBeDefined()
  })
})
