import * as THREE from 'three'
import { it, expect } from 'vitest'
import { ADULT_STATURE_SCALE } from '../src/campus/crowdWear'
import { makeCrowdActor, PLAYER_EYE_HEIGHT } from '../src/campus/crowdActor'
import { CrowdSim } from '../src/campus/crowdSim'

it('行人身分決定臉部與衣著分區；所有姿態原點固定，網格在人體範圍內', () => {
  const people = new CrowdSim([], 438).people
  const heads = new Set<number>(),
    looks = new Set<number>()
  const checked = new Set<THREE.BufferGeometry>()
  for (const person of people) {
    const { root, animate } = makeCrowdActor(person.id, person.role)
    const { face, top, identity, statureScale, groundOffset } = root.userData.profile
    expect(identity).toBe(person.identity)
    expect(face >= 8).toBe(identity === 'teacher')
    expect(top === 3 || top === 4).toBe(identity === 'teacher')
    expect(top === 5).toBe(person.role === 'runner')
    expect(statureScale).toBe(ADULT_STATURE_SCALE)
    expect(statureScale).toBeCloseTo(0.91, 3)
    expect(root.scale.y).toBeGreaterThan(0.82)
    expect(root.scale.y).toBeLessThan(0.96)
    expect(root.scale.z).toBeCloseTo((root.scale.x + root.scale.y) * 0.5, 6)
    heads.add(face)
    looks.add(top)
    animate('idle', 0, 0, 0, 0, 0)
    root.updateMatrixWorld(true)
    const counts = new Map<THREE.BufferGeometry, number>()
    const maps: string[] = []
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      const g: THREE.BufferGeometry = node.geometry
      counts.set(g, (counts.get(g) ?? 0) + 1)
      if (g.userData.atlas) maps.push(g.userData.atlas)
      if (checked.has(g)) return
      checked.add(g)
      const pos = g.getAttribute('position')
      if (g.index) expect(g.index.array.every((v) => v < pos.count)).toBe(true)
      expect(pos.array.every(Number.isFinite)).toBe(true)
      if (g.userData.atlas) {
        const uv = g.getAttribute('uv')
        expect(uv.count).toBe(pos.count)
        expect(uv.array.every((t) => t >= 0 && t <= 1)).toBe(true)
      }
    })
    expect(maps.filter((m) => m === 'face')).toHaveLength(1)
    expect(maps.filter((m) => m === 'wear')).toHaveLength(person.role === 'runner' ? 3 : 5)
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(4)
    const box = new THREE.Box3().setFromObject(root)
    expect(box.min.y).toBeCloseTo(-0.055 * root.scale.y, 3)
    expect(groundOffset).toBeCloseTo(-box.min.y, 3)
    expect(box.min.y + groundOffset).toBeCloseTo(0, 4)
    expect(box.max.y).toBeGreaterThan(1.3)
    expect(box.max.y).toBeLessThan(1.62)
  }
  expect(heads.size).toBe(12)
  expect(looks.size).toBe(6)
})

it('坐姿以實際骨盆支撐點對齊座面；近距離與遠距離不改變角色尺寸', () => {
  const near = makeCrowdActor(2, 'student'),
    far = makeCrowdActor(2, 'student')
  near.animate('idle', 0, 0, 0.5, 0, 0.1)
  far.animate('idle', 0, 0, 48, 0, 0.1)
  near.root.updateMatrixWorld(true)
  far.root.updateMatrixWorld(true)
  const nearBox = new THREE.Box3().setFromObject(near.root),
    farBox = new THREE.Box3().setFromObject(far.root),
    nearSize = nearBox.getSize(new THREE.Vector3()),
    farSize = farBox.getSize(new THREE.Vector3())
  expect(near.root.scale.toArray()).toEqual(far.root.scale.toArray())
  expect(nearSize.toArray()).toEqual(farSize.toArray())
  expect(near.root.userData.profile.groundOffset).toBe(far.root.userData.profile.groundOffset)

  for (const [pose, speed] of [
    ['walk', 1.1],
    ['jog', 2.3],
  ] as const) {
    const moving = makeCrowdActor(2, 'student')
    for (let i = 0; i < 20; i++) moving.animate(pose, 1.7, speed, 2, 0, 0.1)
    moving.root.updateMatrixWorld(true)
    const movingBox = new THREE.Box3().setFromObject(moving.root)
    expect(movingBox.min.y + moving.root.userData.profile.groundOffset).toBeCloseTo(0, 4)
  }

  const seated = makeCrowdActor(2, 'student')
  for (let i = 0; i < 12; i++) seated.animate('sit', 0, 0, 0, 0, 0.1)
  const profile = seated.root.userData.profile,
    pelvisBottom = 0.88 - 0.088,
    supportY = profile.groundOffset + (pelvisBottom + profile.seatRigY) * seated.root.scale.y
  expect(profile.playerEyeHeight).toBe(PLAYER_EYE_HEIGHT)
  expect(profile.playerEyeHeight).toBeCloseTo(1.65, 3)
  expect(profile.seatSupportOffset).toBeCloseTo(0.418, 3)
  expect(supportY).toBeCloseTo(profile.seatSupportOffset, 4)
})

it('手搖飲隨姿勢收起；受擊、戒備和放鬆使用不同臉部網格，結束後回復', () => {
  const { root, animate } = makeCrowdActor(0, 'student')
  const cup = root.getObjectByName('campus-tea')!
  let face!: THREE.Mesh
  root.traverse(o => { if (o instanceof THREE.Mesh && o.geometry.userData.atlas === 'face') face = o })
  animate('talk', 1, 0, 0, 0, 0.1)
  expect(cup.visible).toBe(true)
  const relaxed = face.geometry
  animate('recoil', 2, 0, 0, 0, 0.1, 0.25)
  const flinch = face.geometry
  expect(cup.visible).toBe(false)
  animate('guard', 3, 0, 0, 0, 0.1)
  expect(new Set([relaxed, flinch, face.geometry]).size).toBe(3)
  expect(cup.visible).toBe(false)
  animate('idle', 4, 0, 0, 0, 0.1)
  expect(cup.visible).toBe(true)
  expect(face.geometry).toBe(relaxed)
  expect(makeCrowdActor(8, 'teacher').root.getObjectByName('campus-tea')).toBeUndefined()
})
