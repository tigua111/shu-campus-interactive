import { describe, expect, it } from 'vitest'
import { shopPoint, shopLocal, lowerShop, atTeaBar, SHOP_Y, SIN, COS } from '../src/campus/shopWalk'
import { westStep } from '../src/campus/westWalk'
import { walkHeight } from '../src/campus/data'
import { resample, resolveMove, type Obstacle } from '../src/campus/geometry'

type Local = readonly [u: number, v: number]
type Point = { x: number; z: number }

const toWorld = ([u, v]: Local): Point => shopPoint(u, v)
const toLocal = (p: Point) => shopLocal(p.x, p.z)
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

function walk(route: readonly Local[]) {
  const points = resample(route.map(toWorld), 0.1)
  let pos = points[0]
  let h = walkHeight(pos.x, pos.z, 25.8)
  expect(Number.isFinite(h), `起點高度無效 (${pos.x}, ${pos.z})`).toBe(true)

  for (const target of points.slice(1)) {
    const raw = resolveMove(pos, target, 0.9, [], undefined, h)
    const next = westStep(pos, raw, h)
    const where = `(${toLocal(target).u.toFixed(2)}, ${toLocal(target).v.toFixed(2)})`
    expect(distance(next, target), `商店街路線被擋在 ${where}`).toBeLessThan(1e-7)
    pos = next
    h = walkHeight(pos.x, pos.z, h)
    expect(Number.isFinite(h), `行走高度無效 ${where}`).toBe(true)
  }

  return { pos, h }
}

const corridor: Local[] = [
  [-2.7, 3.3],
  [-2.7, 1.4],
  [8.15, 1.4],
  [10.12, 1.15],
  [11.6, 0.7],
  [11.6, -6.98],
  [16.7, -6.98],
]

const burger: Local[] = [
  [18.8, 0.6],
  [11.6, 0.7],
  [10.12, 1.15],
  [8.15, 1],
  [8.15, -2.9],
  [5.55, -2.95],
]

describe('商店街實際步行', () => {
  it('十八茶屋由店門直走到原木吧檯，不在門口或路上售賣', () => {
    const yaw = Math.atan2(SIN, COS)
    const { h } = walk([[-3.1, 3.9], [-3.1, 2.75], [-3.1, 1.55], [-3.1, .52]])
    for (const v of [5.38, 3.72, 2.75, 2.17]) expect(atTeaBar(-3.1, v, SHOP_Y, yaw)).toBe(false)
    for (const v of [.52, 1.55]) expect(atTeaBar(-3.1, v, h, yaw)).toBe(true)
    expect(atTeaBar(-3.1, 1.3, h, yaw + Math.PI)).toBe(false)
    expect(atTeaBar(-3.1, 1.3, h, yaw + Math.PI / 2)).toBe(false)
    expect(atTeaBar(-1.1, 1.25, h, yaw)).toBe(false)
    expect(atTeaBar(-3.1, 1.3, 31.6, yaw)).toBe(false)
    expect(atTeaBar(-3.1, -.9, h, yaw)).toBe(false)
    const bar = shopPoint(-3.1, .39)
    expect(lowerShop(bar.x, bar.z)).toBeNull()
  })

  it('灌木移除後可沿紅磚路走過，保留的兩棵樹仍會阻擋人', () => {
    walk([[9.6, 6.7], [23.6, 6.7]])
    for (const tree of [[15.94, 5.74], [17.7, 5.85]] as const) {
      const { x, z } = toWorld(tree)
      expect(lowerShop(x, z)).toBeNull()
    }
  })
  for (const [name, route] of [['走廊', corridor], ['收銀台前漢堡店', burger]] as const) {
    for (const reverse of [false, true]) {
      it(`${name}${reverse ? '回程' : '去程'}可通行`, () => {
        const points = reverse ? [...route].reverse() : route
        const { h } = walk(points)
        expect(h).toBeCloseTo(26.2, 1)
      })
    }
  }
})

function attempt(from: Local, to: Local) {
  const a = toWorld(from)
  const b = toWorld(to)
  const h = walkHeight(a.x, a.z, 25.8)
  const raw = resolveMove(a, b, 0.9, [], undefined, h)
  return { from: a, target: b, next: westStep(a, raw, h), h }
}

describe('商店街實體邊界', () => {
  const barriers: Array<{ name: string; target: Local; approaches: [Local, Local][] }> = [
    {
      name: '柱子',
      target: [10.42, -1.05],
      approaches: [
        [[9.2, -1.05], [10.42, -1.05]],
        [[11.4, -1.05], [10.42, -1.05]],
      ],
    },
    {
      name: '貨架',
      target: [14.2, -5.95],
      approaches: [
        [[14.2, -7.2], [14.2, -5.95]],
        [[14.2, -4.7], [14.2, -5.95]],
      ],
    },
    {
      name: '櫃台',
      target: [20.5, 0],
      approaches: [
        [[20.5, 3.2], [20.5, 0]],
        [[20.5, -3.6], [20.5, 0]],
      ],
    },
    {
      name: '後牆',
      target: [16.7, -12.12],
      approaches: [
        [[16.7, -11.0], [16.7, -12.12]],
        [[16.7, -13.0], [16.7, -12.12]],
      ],
    },
    {
      name: '柵欄',
      target: [8, 4.62],
      approaches: [
        [[8, 4.0], [8, 4.62]],
        [[8, 5.2], [8, 4.62]],
      ],
    },
  ]

  for (const { name, target, approaches } of barriers) {
    for (const [from, to] of approaches) {
      it(`${name}由${from[1] < to[1] ? '內向外' : '外向內'}不可穿越`, () => {
        const blocked = toWorld(target)
        expect(lowerShop(blocked.x, blocked.z), `${name}測試點未落在實體內`).toBeNull()

        const result = attempt(from, to)
        expect(Number.isFinite(result.h), `${name}起點高度無效`).toBe(true)
        expect(distance(result.next, result.target), `${name}穿越 (${target[0]}, ${target[1]})`).toBeGreaterThan(0.05)
      })
    }
  }
})

describe('商店街樓層障礙', () => {
  it('minFloor 讓上層車擋住、但不擋下層行人', () => {
    const start = toWorld([5.9, 1.59])
    const target = toWorld([6.5, 1.59])
    const car = toWorld([6.1, 1.59])
    const vehicle: Obstacle = { x: car.x, z: car.z, r: 0.4, minFloor: 29 }

    const lower = walkHeight(start.x, start.z, 25.8)
    const lowerNext = westStep(start, resolveMove(start, target, 0.9, [vehicle], undefined, lower), lower)
    expect(distance(lowerNext, target), '下層被上層車錯誤擋住').toBeLessThan(1e-7)

    const upper = walkHeight(start.x, start.z, 31.6)
    expect(upper).toBeCloseTo(31.6, 1)
    const upperNext = westStep(start, resolveMove(start, target, 0.9, [vehicle], undefined, upper), upper)
    expect(distance(upperNext, target), '上層車未發生碰撞').toBeGreaterThan(0.05)
  })
})
