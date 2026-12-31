import { describe, expect, it, vi } from 'vitest'
import { CrowdSim, STEP, type Walker, type Witness } from '../src/campus/crowdSim'
import { bearing, dist } from '../src/campus/crowdNav'
import { eastPost, railEnd, railStart } from '../src/campus/backGateBreak'
import { groundHeight, walkHeight } from '../src/campus/data'
import { RailIndex, worldRails } from '../src/campus/railCollision'
import type { Obstacle } from '../src/campus/geometry'

function scene(seed = 317) {
  const obs: Obstacle[] = []
  const a = eastPost, b = railEnd
  worldRails.set(obs, new RailIndex([[a.x, groundHeight(a.x,a.z) + 1, a.z, b.x, groundHeight(b.x,b.z) + 1, b.z, .21]]))
  const sim = new CrowdSim(obs, seed)
  const row = sim.people.filter(w => w.rail)
  const target = row[1]
  const {x,z} = railStart.pos
  const v: Witness = {x,z,y:walkHeight(x,z),yaw:bearing({x,z},target.pos)}
  const impact = vi.fn()
  sim.onImpact = impact
  function pass(seconds: number) { for (let t = 0; t < seconds; t += STEP) sim.tick(v) }
  return { sim, row, target, v, impact, pass }
}
function approach(w: Walker, distance: number) {
  const x = w.pos.x + Math.sin(w.yaw) * distance, z = w.pos.z + Math.cos(w.yaw) * distance
  return {x,z,y:walkHeight(x,z),yaw:bearing({x,z},w.pos)}
}

describe('後校門欄杆', () => {
  it('六人和捷徑均在圍牆外，面向試院路，校內不能隔牆剪菸', () => {
    const {sim,row,v} = scene()
    const dz = railEnd.z - eastPost.z, dx = railEnd.x - eastPost.x
    const outside = (p: {x: number, z: number}) =>
      ((p.x - eastPost.x) * dz - (p.z - eastPost.z) * dx) / Math.hypot(dx, dz)
    expect(outside(v)).toBeGreaterThan(2)
    for (const w of row) {
      expect(outside(w.pos)).toBeGreaterThan(.46)
      expect(outside(w.pos)).toBeLessThan(.51)
      expect(outside(approach(w,1.5))).toBeGreaterThan(1.8)
      const inside = approach(w,-1.55)
      expect(outside(inside)).toBeLessThan(-.8)
      expect(sim.canCut(w,inside)).toBe(false)
    }
  })
  it('六人同層分散，皆能走近，留出後門入口和欄杆前的人行帶', () => {
    const {sim,row,v,target} = scene()
    expect(row).toHaveLength(6)
    expect(sim.pavement.canStep(v,v.y)).toBe(true)
    for (const w of row) {
      expect(w.identity).toBe('student')
      expect(w.pose).toBe('smoke')
      expect(sim.pavement.canStep(w.pos,w.y)).toBe(true)
      expect(sim.pavement.rails?.contains(approach(w,-.12),w.y)).toBe(true)
      expect(sim.people.every(o => o === w || dist(w.pos,o.pos) >= 1.24)).toBe(true)
      const near = approach(w,1.56)
      expect(sim.pavement.canStep(near,near.y)).toBe(true)
      expect(sim.canCut(w,near)).toBe(true)
      expect(sim.canCut(w,v)).toBe(w === target)
    }
  })
  it('背向、過遠、隔層、隔著圍欄或一般路人沒有剪菸互動', () => {
    const {sim,target,v} = scene()
    for (const p of [{...v, yaw:v.yaw + 1.2}, approach(target,2.3), {...v,y:v.y + 1}, approach(target,-1.5)])
      expect(sim.cutCigarette(target, p)).toBe(false)
    expect(sim.cutCigarette(sim.people[0],v)).toBe(false)
    expect(target.conflict).toBeNull()
  })
  it('實體擋住前進，碰撞不會剪菸或先動手，仍可退開', () => {
    const {sim,target,v,pass,impact} = scene()
    const p = sim.constrain(v,target.pos,v.y)
    expect(dist(p,target.pos)).toBeCloseTo(.74,2)
    expect(sim.constrain(p,v,v.y)).toEqual(v)
    pass(1.7)
    expect(sim.canCut(target,v)).toBe(true)
    expect(target.conflict).toBeNull()
    expect(impact).not.toHaveBeenCalled()
  })
  it('同一根只能剪一次，只有當事人追近揮拳，冷卻後實際走回原位', () => {
    const {sim,target,row,v,pass,impact} = scene()
    const d = dist(v,target.pos)
    expect(sim.cutCigarette(target,v)).toBe(true)
    expect(sim.cutCigarette(target,v)).toBe(false)
    expect(sim.greet(target,v)).toBe(false)
    expect(target.pose).toBe('guard')
    pass(1.35)
    expect(target.pose).toBe('punch')
    expect(dist(v,target.pos)).toBeLessThan(d)
    expect(row.every(w=> w===target || (!w.conflict && w.pose==='smoke'))).toBe(true)
    pass(6)
    expect(impact).toHaveBeenCalledTimes(1)
    expect(sim.canCut(target,v)).toBe(false)
    pass(8)
    expect(dist(target.pos,target.rail!)).toBeLessThan(.08)
    expect(sim.canCut(target,v)).toBe(true)
    expect(row.every(w=> !w.chat && !w.moment && !sim.disputes.involved(w))).toBe(true)
  })
  it('玩家後退跑遠，或在揮拳途中側移，均不算命中', () => {
    for (const side of [false,true]) {
      const {sim,target,v,impact,pass} = scene()
      expect(sim.cutCigarette(target,v)).toBe(true)
      if (side) {
        pass(1.21)
        expect(target.pose).toBe('punch')
        v.x = target.pos.x - 1.22
        v.z = target.pos.z - .22
      } else v.z -= 4
      pass(3)
      expect(impact).not.toHaveBeenCalled()
    }
  })
  it('突發聲響不會將固定站位送進空的巡迴路線', () => {
    const {sim,target,pass,v} = scene()
    sim.startle(target.pos)
    pass(.25)
    expect(sim.canCut(target,v)).toBe(false)
    pass(3)
    expect(sim.canCut(target,v)).toBe(true)
    expect(target.stopIndex).toBe(0)
  })
  it('原本的左鍵出拳及投擲命中仍然有效', () => {
    const {sim,target,row} = scene()
    const v = approach(target,1.38)
    expect(sim.strike(v)).toBe(target)
    expect(target.pose).toBe('recoil')
    sim.hitByItem(row[3],v)
    expect(row[3].pose).toBe('recoil')
  })
})
