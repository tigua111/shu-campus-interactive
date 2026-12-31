import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { makeCrowdActor } from '../src/campus/crowdActor'
import { makeBlackSuit, makeDirector } from '../src/campus/directorCrew'

type CrewRoot = ReturnType<typeof makeDirector>['root']

function named(root: CrewRoot, name: string): THREE.Object3D {
  const object = root.getObjectByName(name)
  if (!object) throw new Error(`missing crew mesh: ${name}`)
  return object
}

function effectivelyVisible(object: THREE.Object3D): boolean {
  let current: THREE.Object3D | null = object
  while (current) {
    if (!current.visible) return false
    current = current.parent
  }
  return true
}

function firstWearMaterial(root: CrewRoot): THREE.Material | null {
  let material: THREE.Material | null = null
  root.traverse((object) => {
    if (
      !material &&
      object instanceof THREE.Mesh &&
      object.geometry.userData.atlas === 'wear' &&
      object.material instanceof THREE.Material
    )
      material = object.material
  })
  return material
}

describe('director crew 3D actors', () => {
  it('returns the same root/animate contract as a crowd actor', () => {
    const actor: Pick<ReturnType<typeof makeCrowdActor>, 'root' | 'animate'> = makeDirector()
    expect(actor.root).toBeInstanceOf(THREE.Group)
    expect(actor.animate).toEqual(expect.any(Function))
  })

  it('builds a mature female director with visible red suit, white blouse and ID card', () => {
    const director = makeDirector()

    expect(director.root.name).toBe('director')
    expect(director.root.userData.crewRole).toBe('director')
    expect(director.root.userData.baseCrowdId).toBe(118)
    expect(director.root.userData.gender).toBe('female')
    expect(director.root.userData.hat).toBe(false)
    expect(director.root.userData.profile.face).toBe(10)
    expect(director.root.userData.hairstyle).toContain('long')

    for (const part of [
      'director-crew-director-jacket-left',
      'director-crew-director-jacket-right',
      'director-crew-white-blouse-front',
      'director-crew-director-id-card',
      'director-crew-director-id-strip',
    ]) {
      expect(effectivelyVisible(named(director.root, part))).toBe(true)
    }

    const forbidden = ['patrol', 'radio', 'cap']
    const names: string[] = []
    director.root.traverse((object) => names.push(object.name.toLowerCase()))
    for (const word of forbidden) expect(names.some((name) => name.includes(word))).toBe(false)
  })

  it('builds exactly six distinct male black suits with white collars, ties, shoes and sunglasses', () => {
    const actors = Array.from({ length: 6 }, (_, index) => makeBlackSuit(index))
    expect(new Set(actors.map(({ root }) => root.name)).size).toBe(6)
    expect(new Set(actors.map(({ root }) => root.scale.y)).size).toBeGreaterThan(1)

    actors.forEach(({ root }, index) => {
      expect(root.name).toBe(`black-suit-${index}`)
      expect(root.userData.crewRole).toBe('black-suit')
      expect(root.userData.suitIndex).toBe(index)
      expect(root.userData.gender).toBe('male')
      expect([8, 9]).toContain(root.userData.profile.face)
      expect(root.userData.sunglasses).toBe(true)
      expect(root.userData.emptyHands).toBe(true)

      for (const part of [
        'black-jacket-left',
        'black-jacket-right',
        'white-shirt-front',
        'black-tie',
        'black-tie-knot',
        'sunglasses-left',
        'sunglasses-right',
      ]) {
        expect(effectivelyVisible(named(root, `director-crew-${part}`))).toBe(true)
      }
    })
  })

  it('keeps every crew member empty-handed and never lets animate translate the root', () => {
    const actors = [makeDirector(), ...Array.from({ length: 6 }, (_, index) => makeBlackSuit(index))]
    const poses = ['guard', 'talk', 'listen', 'jog', 'walk'] as const

    for (const { root, animate } of actors) {
      root.position.set(2.4, 0.73, -1.6)
      root.rotation.set(0.11, -0.42, 0.07)
      const position = root.position.clone()
      const rotation = root.rotation.clone()

      poses.forEach((pose, frame) => animate(pose, frame * 0.17, 1.2, frame * 0.3, 0.05, 1 / 60, frame / poses.length))

      expect(root.position.equals(position)).toBe(true)
      expect(root.rotation.x).toBe(rotation.x)
      expect(root.rotation.y).toBe(rotation.y)
      expect(root.rotation.z).toBe(rotation.z)
      expect(root.userData.emptyHands).toBe(true)
    }
  })

  it('clones atlas materials instead of mutating the shared crowd wardrobe', () => {
    const ordinary = makeCrowdActor(9, 'teacher')
    const director = makeDirector()
    const ordinaryWear = firstWearMaterial(ordinary.root)
    const directorWear = firstWearMaterial(director.root)

    expect(ordinaryWear).not.toBeNull()
    expect(directorWear).not.toBeNull()
    expect(directorWear).not.toBe(ordinaryWear)
  })

  it('rejects indexes outside the six-person black-suit crew', () => {
    expect(() => makeBlackSuit(-1)).toThrow(RangeError)
    expect(() => makeBlackSuit(6)).toThrow(RangeError)
    expect(() => makeBlackSuit(1.5)).toThrow(RangeError)
  })
})
