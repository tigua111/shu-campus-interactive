import * as THREE from 'three'
import { expect, it } from 'vitest'
import { makeShopperActor, type ShopperFrame } from '../src/campus/shopperActor'
import { COS, SIN, shopPoint } from '../src/campus/shopWalk'

const frame = (overrides: Partial<ShopperFrame> = {}): ShopperFrame => ({
  pos: { u: 16.25, v: -2.1, y: 26.2 },
  yaw: 0.37,
  speed: 1.1,
  distance: 4.2,
  time: 3.4,
  action: 'walk',
  progress: 0.2,
  sku: 4,
  ...overrides,
})

it('將 shopper local 座標與 yaw 轉成世界座標，並維持 crowd ground offset', () => {
  const shopper = makeShopperActor(1)
  shopper.root.visible = false
  shopper.update(frame(), 1 / 60)

  const point = shopPoint(16.25, -2.1)
  expect(shopper.root.position.x).toBeCloseTo(point.x, 8)
  expect(shopper.root.position.z).toBeCloseTo(point.z, 8)
  expect(shopper.root.position.y).toBeCloseTo(26.2 + shopper.root.userData.profile.groundOffset, 8)
  expect(shopper.root.rotation.y).toBeCloseTo(0.37 + Math.atan2(SIN, COS), 8)
  expect(shopper.root.visible).toBe(false)
  expect(shopper.root.userData.shopperRole).toBe('student')
})

it('固定重用每個 SKU 的 held model，拿取/吃喝跟隨右手，sku null 隱藏商品', () => {
  const shopper = makeShopperActor(7)
  shopper.update(frame({ action: 'pick', progress: 0.8 }), 0.1)
  shopper.root.updateMatrixWorld(true)
  const riceBall = shopper.root.getObjectByName('held-model/4')
  expect(riceBall).toBeInstanceOf(THREE.Group)
  expect(riceBall?.visible).toBe(true)
  expect(riceBall?.parent).not.toBe(shopper.root)

  shopper.update(frame({ action: 'eat', progress: 0.5 }), 0.1)
  expect(shopper.root.getObjectByName('held-model/4')).toBe(riceBall)

  shopper.update(frame({ action: 'drink', progress: 0.5, sku: 8 }), 0.1)
  const drink = shopper.root.getObjectByName('held-model/8')
  expect(drink).toBeInstanceOf(THREE.Group)
  expect(drink?.visible).toBe(true)
  expect(riceBall?.visible).toBe(false)

  shopper.update(frame({ action: 'idle', sku: null }), 0.1)
  expect(drink?.visible).toBe(false)
  expect(riceBall?.visible).toBe(false)
})

it('look 依 progress 原地掃視並低頭看價，且不持有商品', () => {
  const shopper = makeShopperActor(7)
  shopper.update(frame({ action: 'pick', progress: 0.8 }), 0.1)
  const held = shopper.root.getObjectByName('held-model/4')
  expect(held?.visible).toBe(true)

  let head: THREE.Group | undefined
  shopper.root.traverse((object) => {
    if (
      object instanceof THREE.Group &&
      Math.abs(object.position.y - 0.595) < 0.001 &&
      Math.abs(object.position.z - 0.019) < 0.001
    )
      head = object
  })
  expect(head).toBeDefined()

  shopper.update(frame({ action: 'look', progress: 0, sku: 4 }), 0.1)
  const firstLook = head!.rotation.clone()
  const anchoredPosition = shopper.root.position.clone()
  shopper.update(frame({ action: 'look', progress: 0.5, sku: 4 }), 0.1)
  const priceLook = head!.rotation.clone()
  shopper.update(frame({ action: 'look', progress: 1, sku: 4 }), 0.1)

  expect(shopper.root.position.x).toBeCloseTo(anchoredPosition.x, 8)
  expect(shopper.root.position.y).toBeCloseTo(anchoredPosition.y, 8)
  expect(shopper.root.position.z).toBeCloseTo(anchoredPosition.z, 8)
  expect(priceLook.x).toBeGreaterThan(firstLook.x + 0.05)
  expect(head!.rotation.y).toBeGreaterThan(firstLook.y + 0.15)
  expect(held?.visible).toBe(false)
})

it('依 id 決定學生/老師外觀，且 teacher shopper 不露出 clipboard', () => {
  const teacher = makeShopperActor(0)
  const student = makeShopperActor(1)
  expect(teacher.root.userData.profile.identity).toBe('teacher')
  expect(student.root.userData.profile.identity).toBe('student')

  teacher.update(frame({ sku: null, action: 'idle' }), 0.1)
  let leftShoulder: THREE.Group | undefined
  teacher.root.traverse((object) => {
    if (
      object instanceof THREE.Group &&
      Math.abs(object.position.x + 0.196) < 0.03 &&
      Math.abs(object.position.y - 0.488) < 0.03
    )
      leftShoulder = object
  })
  expect(leftShoulder).toBeDefined()
  const clipboard: THREE.Group[] = []
  leftShoulder?.traverse((object) => {
    if (
      object instanceof THREE.Group &&
      object.children.length === 2 &&
      object.children.every((child) => child instanceof THREE.Mesh)
    )
      clipboard.push(object)
  })
  expect(clipboard).toHaveLength(1)
  expect(clipboard[0].visible).toBe(false)
})
