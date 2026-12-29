import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { crownGeometry, hedgeGeometry, palmGeometry, treeStem } from '../src/campus/foliage'

function bounds(g: THREE.BufferGeometry) {
  g.computeBoundingBox()
  return g.boundingBox!.getSize(new THREE.Vector3())
}

describe('校園樹木', () => {
  it('所有葉叢與樹幹都有完整可用的座標、法線與圖集映射', () => {
    for (const g of [crownGeometry(2.4), crownGeometry(.6, 'pine'), crownGeometry(.3, 'flower'),
      hedgeGeometry(3, 1, 1), treeStem(), treeStem(10, .28, true), palmGeometry(), palmGeometry(true)]) {
      const { position, normal, uv } = g.attributes
      expect(position.count).toBe(uv.count)
      expect(position.count).toBe(normal.count)
      expect(position.array.every(Number.isFinite)).toBe(true)
      expect(normal.array.every(Number.isFinite)).toBe(true)
      expect(uv.array.every(v => v > 0 && v < 1)).toBe(true)
      expect(g.index!.array.every(i => i < position.count)).toBe(true)
      expect(Math.min(...bounds(g).toArray())).toBeGreaterThan(0)
    }
  })
  it('山林樹冠有多層交錯枝葉，從地面與上空都能看見', () => {
    const g = crownGeometry(2.4)
    const normal = g.getAttribute('normal')
    const elevations = Array.from({ length: normal.count }, (_, i) => Math.abs(normal.getY(i)))
    expect(Math.max(...elevations)).toBeGreaterThan(.9)
    expect(Math.min(...elevations)).toBeLessThan(.2)
    expect(bounds(g).y).toBeGreaterThan(4)
    expect(g.index!.count / 3).toBeLessThanOrEqual(80)
    expect((g.index!.count + treeStem().index!.count) / 3).toBeLessThanOrEqual(136)
  })
  it('樹幹在原有樹穴上分枝，樹冠不再是單一直立面', () => {
    const stem = treeStem()
    expect(bounds(stem).x).toBeGreaterThan(1.5)
    expect(stem.boundingBox!.min.y).toBeLessThanOrEqual(-1.5)
    const c = bounds(crownGeometry(1))
    expect(Math.min(c.x, c.z)).toBeGreaterThan(1.8)
  })
  it('大王椰子與蒲葵保留不同的葉形與彎曲高度', () => {
    const feather = palmGeometry(), fan = palmGeometry(true)
    expect(bounds(feather).y).toBeGreaterThan(2.5)
    expect(bounds(fan).x).toBeGreaterThan(3)
    expect(fan.index!.count).not.toEqual(feather.index!.count)
    expect(bounds(treeStem(10, .28, true)).y).toBeCloseTo(10)
  })
  it('羅漢松下寬上窄，樹籬可沿不同方向延伸', () => {
    const p = crownGeometry(.6, 'pine').getAttribute('position')
    const extent = (side: number) => Math.max(...Array.from({ length:p.count }, (_, i) =>
      p.getY(i) * side > .26 ? Math.hypot(p.getX(i), p.getZ(i)) : 0))
    expect(extent(-1)).toBeGreaterThan(extent(1))
    expect(bounds(hedgeGeometry(6, 1, .55)).x).toBeGreaterThan(5.5)
    expect(bounds(hedgeGeometry(.55, 1, 6)).z).toBeGreaterThan(5.5)
  })
})
