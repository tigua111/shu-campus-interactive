import { describe, expect, it, vi } from 'vitest'
import { CrowdSim, STEP, type Witness } from '../src/campus/crowdSim'
import { dist } from '../src/campus/crowdNav'
import { actionText } from '../src/campus/actionText'
import { RailIndex, worldRails } from '../src/campus/railCollision'
import type { Obstacle } from '../src/campus/geometry'

function encounter(count = 1) {
  const sim = new CrowdSim([], 317)
  const [w] = sim.people
  sim.people.length = count
  const { x, z } = w.pos
  const v: Witness = { x, z: z - 1.16, y: w.y, yaw: 0 }
  const go = (seconds: number, enabled = true) => {
    for (let i = 0; i < Math.ceil(seconds/STEP); i++) sim.tick(v, enabled)
  }
  const prepare = () => {
    w.chat = null
    w.yaw = Math.PI
    w.freeAt = 0
    w.rest = 100
    sim.time = 12
  }
  return { sim, w, v, go, prepare }
}

describe('校園近身互動', () => {
  it('高速掃掠會停在路人前方，能後退、側移，路人結束對話並退步生氣', () => {
    const { sim, w, v, go } = encounter()
    const start = { ...w.pos }
    const contact = sim.constrain(v, { x: v.x, z: v.z + 4 }, v.y)
    expect(dist(contact, w.pos)).toBeCloseTo(0.74)
    expect(sim.constrain(contact, v, v.y)).toBe(v)
    const side = { x: contact.x + 1, z: contact.z }
    expect(sim.constrain(contact, side, v.y)).toBe(side)
    expect(w.chat).toBeNull()
    expect(w.pose).toBe('recoil')
    go(0.62)
    expect(w.pose).toBe('angry')
    expect(dist(w.pos, start)).toBeGreaterThan(0.27)
    expect(w.text).toBeTruthy()
    expect(sim.greet(w, v)).toBe(true)
    expect(w.conflict).toBeNull()
    expect(w.text).toBe(actionText.calm)
    go(4)
    expect(w.distance).toBeGreaterThan(0)
  })
  it('貼住不動的行人持續直走時，可沿開放側繞過，不鑽入旁邊的牆', () => {
    const { v } = encounter()
    const obs: Obstacle[] = [], x = v.x + 0.3
    worldRails.set(obs, new RailIndex([[x, v.y + 1, v.z - 1, x, v.y + 1, v.z + 5, 0.04]]))
    const sim = new CrowdSim(obs, 317), w = sim.people[0]
    sim.people.length = 1
    let p = { x: v.x, z: v.z }
    for (let i = 0; i < 60; i++) {
      const next = sim.constrain(p, { x: p.x, z: p.z + 0.06 }, v.y, false)
      expect(sim.pavement.rails!.contains(next, v.y)).toBe(false)
      expect(next.x).toBeLessThanOrEqual(v.x + 1e-6)
      expect(dist(p, next)).toBeLessThanOrEqual(0.061)
      expect(dist(next, w.pos)).toBeGreaterThanOrEqual(0.739)
      p = next
    }
    expect(p.z).toBeGreaterThan(w.pos.z + 0.4)
  })
  it('兩人並排時不擠穿窄縫，可以直接退回來', () => {
    const { sim, w, v } = encounter(2)
    w.pos.x -= 0.5
    Object.assign(sim.people[1].pos, { x: v.x + 0.5, z: w.pos.z })
    sim.people[1].y = w.y
    let p = { x: v.x, z: v.z }
    for (let i = 0; i < 32; i++) {
      p = sim.constrain(p, { x: p.x, z: p.z + 0.06 }, v.y, false)
      for (const other of sim.people) expect(dist(p, other.pos)).toBeGreaterThanOrEqual(0.739)
    }
    expect(p.z).toBeLessThan(w.pos.z)
    expect(sim.constrain(p, v, v.y, false)).toBe(v)
  })
  it('相同出拳距離下蓄力命中會多退一步', () => {
    const recoil = (charged: boolean) => {
      const { sim, w, v, go } = encounter()
      const start = { ...w.pos }
      expect(sim.strike(v, charged)).toBe(w)
      go(0.42)
      return dist(w.pos, start)
    }
    expect(recoil(true)).toBeGreaterThan(recoil(false) + 0.1)
  })
  it('背面、遠距離、不同樓層不命中；高架層不擋地面', () => {
    const { sim, w, v } = encounter()
    expect(sim.strike({ ...v, yaw: Math.PI })).toBeUndefined()
    expect(sim.strike({ ...v, z: v.z - 1 })).toBeUndefined()
    expect(sim.strike({ ...v, y: v.y+3 })).toBeUndefined()
    expect(sim.constrain(v, w.pos, v.y+3)).toBe(w.pos)
    expect(sim.strike(v)).toBe(w)
    expect(w.conflict?.severe).toBe(true)
  })
  it('隔著欄杆、厚牆不能出拳或觸發衝突', () => {
    const { w, v } = encounter()
    const obs: Obstacle[] = [], z = w.pos.z - 0.6
    worldRails.set(obs, new RailIndex([[v.x-2,v.y+1,z,v.x+2,v.y+1,z,0.04]]))
    for (const obstacles of [obs, [{x:v.x,z,r:0.14}]]) {
      const sim = new CrowdSim(obstacles, 317)
      expect(sim.strike(v)).toBeUndefined()
      expect(sim.people[0].conflict).toBeNull()
    }
  })
  it('靠近一次只抽一次，不會每幀抽；剛離開又折返有冷卻', () => {
    const { sim, w, v, go, prepare } = encounter()
    prepare()
    const roll = vi.spyOn(sim as unknown as {random: () => number}, 'random').mockReturnValue(0.04)
    go(3)
    expect(roll).toHaveBeenCalledTimes(1)
    expect(w.conflict).toBeNull()
    sim.tick({ ...v, x: v.x+11 })
    go(1)
    expect(roll).toHaveBeenCalledTimes(1)
  })
  it.each(['命中','躲開','道歉','坐下'])('主動出拳有預備動作，且只在命中幀判定：%s', (mode) => {
    const { sim, w, v, go, prepare } = encounter()
    prepare()
    const struck = vi.fn()
    sim.onImpact = struck
    vi.spyOn(sim as unknown as {random: () => number}, 'random').mockReturnValue(0.01)
    go(0.55)
    expect(w.pose).toBe('guard')
    expect(struck).not.toHaveBeenCalled()
    go(0.27)
    expect(w.pose).toBe('punch')
    if (mode === '躲開') v.x += 2.1
    if (mode === '道歉') expect(sim.greet(w, v)).toBe(true)
    go(3, mode !== '坐下')
    expect(struck).toHaveBeenCalledTimes(mode === '命中' ? 1 : 0)
  })
  it('開場及背對時不突襲，坐著的角色不會脫離座位或沿空路徑走動', () => {
    const { sim, w, go, v, prepare } = encounter()
    prepare()
    sim.time = 0
    vi.spyOn(sim as unknown as {random: () => number}, 'random').mockReturnValue(0)
    go(1)
    expect(w.conflict).toBeNull()
    w.yaw = 0
    w.noticed = false
    sim.time = 55
    go(1)
    expect(w.conflict).toBeNull()
    w.seated = true
    w.path = []
    const origin = { ...w.pos }
    expect(sim.strike(v)).toBe(w)
    go(8)
    expect(w.pos).toEqual(origin)
    expect(w.pose).toBe('sit')
  })
})
