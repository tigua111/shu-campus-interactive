import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { hideOriginalShopNames, SHOP_DISPLAY_LAYOUT, SHOP_SHELF_FOOTPRINTS, SHOP_SIGN_TRIM } from '../src/campus/shopDisplay'
import { lowerShop, shopPoint } from '../src/campus/shopWalk'

describe('商店街展示內容', () => {
  it('四個門面名稱與使用者指定順序一致', () => {
    expect(SHOP_DISPLAY_LAYOUT.map(shop => shop.title)).toEqual(['十八茶屋', '醜有辦法', '摩斯福爾', 'SEVEN SEVEN'])
    expect(SHOP_DISPLAY_LAYOUT.map(shop => shop.id)).toEqual(['tea', 'beauty', 'burger', 'convenience'])
  })

  it('每個門面有獨立、副標與不重疊的局部座標', () => {
    expect(SHOP_DISPLAY_LAYOUT.every(shop => shop.width > 0 && shop.width < 11)).toBe(true)
    expect(SHOP_DISPLAY_LAYOUT.map(shop => shop.subtitle)).not.toContain('手作茶屋')
    expect(SHOP_DISPLAY_LAYOUT.map(shop => shop.subtitle)).not.toContain('美妝生活')
    for (let i = 1; i < SHOP_DISPLAY_LAYOUT.length; i++) {
      const previous = SHOP_DISPLAY_LAYOUT[i - 1]
      const current = SHOP_DISPLAY_LAYOUT[i]
      expect(previous.centerU + previous.width / 2).toBeLessThan(current.centerU - current.width / 2 + 0.5)
      expect(current.subtitle.length).toBeGreaterThan(0)
    }
  })

  it('亮燈門面左茶屋、右美妝，外框完整落在各自門柱之間', () => {
    for (const [id, left, right] of [['tea', -4.4, -1.8], ['beauty', -1.18, 2.16]] as const) {
      const shop = SHOP_DISPLAY_LAYOUT.find(s => s.id === id)!
      expect(shop.recessed).toBe(true)
      expect(shop.centerU).toBeCloseTo((left + right) / 2)
      expect(shop.width).toBeCloseTo(right - left)
      const half = (shop.width * SHOP_SIGN_TRIM.frontWidthScale + 0.28) / 2
      expect(shop.centerU - half).toBeGreaterThan(left)
      expect(shop.centerU + half).toBeLessThan(right)
    }
    expect(SHOP_DISPLAY_LAYOUT.filter(s => !s.recessed).map(s => [s.id, s.centerU, s.width])).toEqual([
      ['burger', 6.75, 5.15], ['convenience', 16.55, 10.25],
    ])
  })

  it('外部與內部招牌採用顯著縮小的板面與字面比例', () => {
    expect(SHOP_SIGN_TRIM.frontWidthScale).toBeLessThan(0.85)
    expect(SHOP_SIGN_TRIM.frontPanelHeight).toBeLessThan(1.3)
    expect(SHOP_SIGN_TRIM.frontFaceHeight).toBeLessThan(0.9)
    expect(SHOP_SIGN_TRIM.interiorWidthScale).toBeLessThan(0.8)
    expect(SHOP_SIGN_TRIM.interiorPanelHeight).toBeLessThan(1)
    expect(SHOP_SIGN_TRIM.interiorFaceHeight).toBeLessThan(0.65)
  })

  it('貨架中心落在既有 lowerShop 實體矩形，行走通道仍留在矩形外', () => {
    for (const rack of SHOP_SHELF_FOOTPRINTS) {
      const p = shopPoint((rack.u0 + rack.u1) / 2, (rack.v0 + rack.v1) / 2)
      expect(lowerShop(p.x, p.z), `${rack.id} 沒有碰撞`).toBeNull()
      expect(rack.u1 - rack.u0).toBeGreaterThan(2.5)
      expect(rack.v1 - rack.v0).toBeGreaterThan(0.7)
    }
    for (const [u, v] of [[11.6, -6.98], [16.7, -6.98], [8.15, 1.4]] as const) {
      const p = shopPoint(u, v)
      expect(lowerShop(p.x, p.z), `通道 (${u},${v}) 被貨架占用`).not.toBeNull()
    }
  })

  it('會停用店面 atlas、窄招牌帶與室內重複貼圖節點', () => {
    const scene = new THREE.Scene()
    for (const name of [
      'SHOPS/p_shops2/4',
      'SHOPS/p_shops2/7',
      'SIGNS/p_signs/1',
      'SHOPS/i_food2/0',
      'SHOPS/i_food2/2',
      'SHOPS/i_food2/3',
      'SHOPS/i_food2/7',
      'SHOPS/i_food2/10',
      'SHOPS/i_food2/13',
    ]) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial())
      mesh.name = name
      scene.add(mesh)
    }
    hideOriginalShopNames(scene)
    scene.traverse(object => {
      if (object.name.startsWith('SHOPS/p_shops2/') || object.name.startsWith('SIGNS/p_signs/') || object.name.startsWith('SHOPS/i_food2/')) {
        expect(object.visible, `${object.name} 仍可能透出舊名`).toBe(false)
      }
    })
  })
})
