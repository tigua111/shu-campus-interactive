import * as THREE from 'three'
import { expect, it } from 'vitest'
import { makePatrolOfficer } from '../src/campus/patrolOfficer'

it('建立臺灣風格虛構巡警，新增制服零件使用不帶貼圖幾何', () => {
  const officer = makePatrolOfficer()

  expect(officer.root.name).toBe('patrol-officer')
  expect(officer.root.userData.patrolRole).toBe('fictional campus patrol officer')
  expect(officer.root.userData.uniform).toContain('deep navy')
  expect(officer.root.userData.profile.identity).toBe('teacher')
  expect(officer.root.getObjectByName('patrol-cap-crown')).toBeInstanceOf(THREE.Mesh)
  expect(officer.root.getObjectByName('patrol-cap-badge')).toBeInstanceOf(THREE.Mesh)
  expect(officer.root.getObjectByName('patrol-reflective-chest-band')).toBeInstanceOf(THREE.Mesh)
  expect(officer.root.getObjectByName('patrol-radio-body')).toBeInstanceOf(THREE.Mesh)

  const patrolMeshes: THREE.Mesh[] = []
  officer.root.traverse((object) => {
    if (object instanceof THREE.Mesh && object.name.startsWith('patrol-')) patrolMeshes.push(object)
  })
  expect(patrolMeshes.length).toBeGreaterThan(12)
  for (const mesh of patrolMeshes) {
    expect(mesh.geometry.userData.atlas).toBeUndefined()
    expect((mesh.material as THREE.MeshLambertMaterial).map).toBeFalsy()
  }
})

it('guard 以分開的開掌制止，talk 平和勸導，jog 沿用跑步動畫且永遠空手', () => {
  const officer = makePatrolOfficer()
  const leftHand = officer.root.getObjectByName('patrol-officer-left-hand')!
  const rightHand = officer.root.getObjectByName('patrol-officer-right-hand')!
  const before = new THREE.Vector3()

  officer.animate('guard', 1.4, 0, 0.5, 0, 1 / 60, 0.4)
  officer.root.updateMatrixWorld(true)
  leftHand.getWorldPosition(before)
  const leftGuard = before.clone()
  rightHand.getWorldPosition(before)
  const rightGuard = before.clone()
  expect(leftGuard.x).toBeLessThan(-0.02)
  expect(rightGuard.x).toBeGreaterThan(0.02)
  expect(leftGuard.z).toBeGreaterThan(0.08)
  expect(rightGuard.z).toBeGreaterThan(0.08)
  expect(leftHand.rotation.y).toBeLessThan(-0.02)
  expect(rightHand.rotation.y).toBeGreaterThan(0.02)

  officer.animate('talk', 2.1, 0, 0.5, 0.05, 1 / 30)
  expect(Math.abs(leftHand.rotation.y)).toBeLessThan(0.4)
  expect(Math.abs(rightHand.rotation.y)).toBeLessThan(0.4)

  officer.animate('jog', 2.8, 2.3, 1.7, 0, 1 / 60)
  expect(officer.root.getObjectByName('patrol-officer-left-hand')?.visible).toBe(true)
  expect(officer.root.getObjectByName('patrol-officer-right-hand')?.visible).toBe(true)
  expect(officer.root.getObjectByName('patrol-officer-clipboard')?.visible ?? false).toBe(false)
  expect(officer.root.getObjectByName('patrol-radio')).toBeInstanceOf(THREE.Group)
})

it('animate 不接管呼叫端的 root 位置與旋轉', () => {
  const officer = makePatrolOfficer()
  officer.root.position.set(4.2, 0.37, -8.6)
  officer.root.rotation.set(0.04, -1.1, 0.08)
  const position = officer.root.position.clone()
  const rotation = officer.root.rotation.clone()

  officer.animate('guard', 3, 0, 2, 0.2, 0.1, 0.6)

  expect(officer.root.position.toArray()).toEqual(position.toArray())
  expect(officer.root.rotation.toArray()).toEqual(rotation.toArray())
})
