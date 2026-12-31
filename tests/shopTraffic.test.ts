import { describe, expect, it } from 'vitest'
import { ShopperSim } from '../src/campus/shopperSim'
import { StoreCart } from '../src/campus/storeCart'
import { createStoreGoods } from '../src/campus/storeGoods'
import { SHOP_Y, lowerShop, shopPoint } from '../src/campus/shopWalk'
import { dist } from '../src/campus/storeRoute'
import { floorAt } from '../src/campus/westWalk'

const { slots } = createStoreGoods()
const viewer = { u: 9.8, v: 1.85, y: SHOP_Y }

function open(seed = 39) {
  const absent = new Set<number>()
  const cart = new StoreCart(slots, (id, visible) => visible ? absent.delete(id) : absent.add(id))
  let state = seed
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296)
  return { sim: new ShopperSim(slots, cart, random), absent }
}

describe('商店顧客交通層', () => {
  it('保留原 0..3 身分並擴至七人，茶客各有服務站位', () => {
    const { sim } = open()
    expect(sim.people).toHaveLength(7)
    expect(sim.people.slice(0, 4).map(a => [a.id, a.aisle])).toEqual([
      [0, 'east'], [1, 'west'], [2, 'west'], [3, 'tea'],
    ])
    expect(sim.people.filter(a => a.aisle === 'tea')).toHaveLength(2)
    expect(dist(sim.people[3].pos, sim.people[4].pos)).toBeGreaterThan(.45)
  })

  it('reaction 凍結只暫停行為，yieldToPlayer 每次至多挪十公分且不進牆或人', () => {
    const { sim } = open()
    const a = sim.people[0]
    a.start('browse', [], 4)
    a.reaction = .3
    const before = { ...a.pos }
    sim.update(.1, viewer)
    expect(a.reaction).toBeCloseTo(.2)
    expect(a.pos).toEqual(before)

    sim.update(.1, viewer)
    sim.update(.1, viewer)
    const contact = { u: a.pos.u - .24, v: a.pos.v, y: a.pos.y }
    const next = { u: contact.u + .1, v: contact.v, y: contact.y }
    sim.yieldToPlayer(a, contact, next)
    expect(dist(before, a.pos)).toBeGreaterThan(.05)
    expect(dist(before, a.pos)).toBeLessThanOrEqual(.100001)
    const q = shopPoint(a.pos.u, a.pos.v)
    expect(lowerShop(q.x, q.z)).not.toBeNull()
    expect(floorAt(q.x, q.z, a.pos.y)).toBeDefined()
    expect(sim.people.filter(b => b !== a).every(b => dist(a.pos, b.pos) >= .489)).toBe(true)
  })

  it('玩家長駐入口或貨架前，七名顧客仍能離店並且不穿過玩家', () => {
    for (const [seed, u, v] of [[100, 11.69, .46], [103, 13.4, -6.96]]) {
      const { sim } = open(seed)
      const player = { u, v, y: SHOP_Y }
      let closest = Infinity
      for (let i = 0; i < 3500; i++) {
        sim.update(.04, player)
        for (const a of sim.people) closest = Math.min(closest, dist(a.pos, player))
      }
      expect(closest).toBeGreaterThan(.49)
      expect(sim.people.every(a => a.visits > 0)).toBe(true)
      expect(sim.totals.purchases).toBeGreaterThan(4)
      expect(sim.totals.caught).toBeGreaterThan(0)
    }
  })

  it('長時間行走維持合法地形、非重疊且茶客會進入事件', () => {
    const { sim } = open(71)
    const phases = new Set<string>()
    for (let i = 0; i < 900; i++) {
      sim.update(.1, viewer)
      for (const a of sim.people) {
        phases.add(a.phase)
        const q = shopPoint(a.pos.u, a.pos.v)
        expect(lowerShop(q.x, q.z)).not.toBeNull()
        expect(floorAt(q.x, q.z, a.pos.y)).toBeDefined()
      }
      for (let a = 0; a < sim.people.length; a++) for (let b = a + 1; b < sim.people.length; b++) {
        expect(dist(sim.people[a].pos, sim.people[b].pos)).toBeGreaterThanOrEqual(.489)
      }
    }
    expect(phases.has('order')).toBe(true)
  })
})
