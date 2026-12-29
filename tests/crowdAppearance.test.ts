import * as THREE from 'three'
import { it, expect } from 'vitest'
import { makeCrowdActor } from '../src/campus/crowdActor'
import { CrowdSim } from '../src/campus/crowdSim'

it('行人身分決定臉部與衣著分區；所有姿態原點固定，網格在人體範圍內', () => {
  const people = new CrowdSim([], 438).people
  const heads = new Set<number>(),
    looks = new Set<number>()
  const checked = new Set<THREE.BufferGeometry>()
  for (const person of people) {
    const { root, animate } = makeCrowdActor(person.id, person.role)
    const { face, top, identity } = root.userData.profile
    expect(identity).toBe(person.identity)
    expect(face >= 8).toBe(identity === 'teacher')
    expect(top === 3 || top === 4).toBe(identity === 'teacher')
    expect(top === 5).toBe(person.role === 'runner')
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
    expect(box.max.y).toBeGreaterThan(1.45)
    expect(box.max.y).toBeLessThan(1.92)
  }
  expect(heads.size).toBe(12)
  expect(looks.size).toBe(6)
})
