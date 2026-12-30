import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { SHELF_GOODS } from '../src/campus/storeCart'
import { SHOP_SHELF_FOOTPRINTS } from '../src/campus/shopDisplay'
import { createStoreGoods } from '../src/campus/storeGoods'

function zeroMatrixCount(root: THREE.Group): number {
  let count = 0
  root.traverse(object => {
    if (!(object instanceof THREE.InstancedMesh)) return
    const values = object.instanceMatrix.array
    for (let offset = 0; offset < values.length; offset += 16) {
      // Matrix4.makeScale(0, 0, 0) keeps the homogeneous [15] entry at 1.
      if (values[offset] === 0 && values[offset + 5] === 0 && values[offset + 10] === 0 && values[offset + 15] === 1) count++
    }
  })
  return count
}

describe('便利店五座貨架與商品模型', () => {
  it('維持 shop-local 原點，並為五座貨架建立雙面商品槽位', () => {
    const goods = createStoreGoods()
    expect(goods.root.position.toArray()).toEqual([0, 0, 0])
    expect(goods.root.rotation.toArray()).toEqual([0, 0, 0, 'XYZ'])
    expect(goods.root.scale.toArray()).toEqual([1, 1, 1])
    expect(goods.slots.length).toBeGreaterThan(300)
    expect(new Set(goods.slots.map(slot => slot.side))).toEqual(new Set([-1, 1]))
    expect(new Set(goods.slots.map(slot => slot.sku))).toEqual(new Set(SHELF_GOODS.map((_, index) => index)))
    expect(new Set(goods.slots.map(slot => slot.rack))).toEqual(new Set([0, 1, 2, 3, 4]))
  })

  it('商品中心、貨架邊界與高度都留在指定 footprint 內', () => {
    const { root, slots } = createStoreGoods()
    for (const slot of slots) {
      const footprint = SHOP_SHELF_FOOTPRINTS[slot.rack]
      expect(slot.u).toBeGreaterThan(footprint.u0)
      expect(slot.u).toBeLessThan(footprint.u1)
      expect(slot.v).toBeGreaterThan(footprint.v0)
      expect(slot.v).toBeLessThan(footprint.v1)
      expect(slot.y).toBeGreaterThan(0.2)
      expect(slot.y).toBeLessThan(1.6)
    }
    expect(root.children.length).toBeLessThan(30)
    expect(root.children.every(child => child instanceof THREE.InstancedMesh)).toBe(true)
  })

  it('所有批次使用純幾何材質，不載入 texture 圖片', () => {
    const { root } = createStoreGoods()
    root.traverse(object => {
      if (!(object instanceof THREE.InstancedMesh)) return
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      for (const material of materials) {
        expect(material).toBeInstanceOf(THREE.MeshStandardMaterial)
        expect(object.instanceColor).toBeTruthy()
        expect(material.vertexColors && !object.geometry.hasAttribute('color')).toBe(false)
        expect(material.map).toBeNull()
      }
    })
  })

  it('setVisible 只隱藏指定槽位的 instanced components 並可恢復', () => {
    const goods = createStoreGoods()
    expect(zeroMatrixCount(goods.root)).toBe(0)
    goods.setVisible(0, false)
    expect(zeroMatrixCount(goods.root)).toBeGreaterThan(0)
    goods.setVisible(0, true)
    expect(zeroMatrixCount(goods.root)).toBe(0)
    goods.setVisible(-1, false)
    goods.setVisible(goods.slots.length, false)
  })
})
