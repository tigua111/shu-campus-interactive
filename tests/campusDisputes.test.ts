import { describe, it, expect, vi } from 'vitest'
import { CrowdSim, STEP } from '../src/campus/crowdSim'
import { disputes, disputeText } from '../src/campus/disputeLines'
import { dist } from '../src/campus/crowdNav'
import { walkHeight } from '../src/campus/data'

function stage() {
  const sim = new CrowdSim([], 317)
  const viewer = { x:87.3, z:-3.65, y:walkHeight(87.3,-3.65), yaw:0 }
  const ds = sim.disputes
  const go = (seconds:number, enabled = true) => {
    for (let i = 0; i < Math.ceil(seconds / STEP); i++) sim.tick(viewer, enabled)
  }
  return {ds, sim, go, viewer, director:ds.director}
}

describe('口角、目擊者和主任與黑衣人', () => {
  it('五種不同的爭執都有來回對話、澄清和道歉', () => {
    expect(new Set(disputes.map(s=>s.topic)).size).toBeGreaterThanOrEqual(5)
    for (const s of disputes) expect(new Set([s.accuse,s.defend,s.escalate,s.clarify,s.apology]).size).toBe(5)
  })
  it('只在可互動且同層可見時觸發；主任和黑衣人跑來調解、離開，當事人恢復活動', () => {
    const {ds,sim,go,director,viewer} = stage()
    const count = sim.people.length
    go(6.2,false)
    expect(ds.current).toBeNull()
    viewer.y += 8
    go(.3)
    expect(ds.current).toBeNull()
    viewer.y -= 8
    go(1.2)
    const c = ds.current!
    expect(c.phase).toBe('argument')
    expect(c.witnesses.length).toBeGreaterThan(0)
    expect(c.first.text).toBe(c.script.accuse)
    expect(c.first.pose).toBe('angry')
    expect(c.second.pose).toBe('listen')
    const path = c.first.path, rest = c.first.rest
    go(3)
    expect(c.second.text).toBe(c.script.defend)
    expect(c.first.path).toBe(path)
    expect(c.first.rest).toBe(rest)
    go(5.7)
    expect(c.phase).toBe('called')
    expect(sim.people).toHaveLength(count + 7)
    expect(ds.crew).toHaveLength(7)
    expect(new Set(ds.crew.map(w=>w.id)).size).toBe(7)
    expect(ds.crew.every(w=>ds.involved(w))).toBe(true)
    expect(c.witnesses[0].text).toBe(disputeText.call)
    const from = {...director.pos}
    go(1.1)
    expect(director.pose).toBe('jog')
    expect(dist(from,director.pos)).toBeGreaterThan(1)
    for (let i=0;i<120 && c.phase==='called';i++) go(STEP)
    expect(c.phase).toBe('meeting')
    expect(director.text).toBe(disputeText.stop)
    expect(director.pose).toBe('guard')
    expect(dist(director.pos,c.arrival![0].stop)).toBeLessThan(.3)
    expect(director.pos.z).toBeLessThan(1.15)
    go(6)
    ds.crew.forEach((w,i)=>{
      expect(dist(w.pos,c.arrival![i].stop)).toBeLessThan(.2)
      expect(w.pos.z).toBeLessThan(1.15)
      for(const other of ds.crew.slice(i+1)) expect(dist(w.pos,other.pos)).toBeGreaterThan(.735)
    })
    expect(c.second.text).toBe(c.script.clarify)
    go(3.5)
    expect(c.first.text).toBe(c.script.apology)
    go(5.5)
    expect(c.phase).toBe('return')
    expect(ds.involved(c.first)).toBe(false)
    go(13)
    expect(ds.current).toBeNull()
    expect(sim.people).toHaveLength(count)
    expect(sim.people).not.toContain(director)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
    expect(c.first.distance).toBeGreaterThan(1)
    expect(c.second.distance).toBeGreaterThan(1)
  })
  it('不能跨層、穿牆或遠距勸架，靠近任一方可以立即和解，不派主任和黑衣人', () => {
    const {ds,sim,go,viewer,director} = stage()
    go(7)
    const c = ds.current!
    const v = {...viewer, x:c.second.pos.x, z:c.second.pos.z-2, y:c.second.y}
    expect(sim.greet(c.second,viewer)).toBe(false)
    expect(sim.greet(c.second,{...v,y:v.y+2})).toBe(false)
    const blocked = vi.spyOn(sim.pavement,'reachable').mockReturnValue(false)
    expect(sim.greet(c.second,v)).toBe(false)
    blocked.mockRestore()
    expect(sim.greet(c.second,v)).toBe(true)
    go(.2)
    expect(c.first.text).toBe(disputeText.thanks)
    expect(sim.greet(c.first,v)).toBe(false)
    go(10)
    expect(c.arrival).toBeUndefined()
    expect(ds.current).toBeNull()
    expect(sim.people).not.toContain(director)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
  })
  it('主任與黑衣人趕來途中仍能勸架，不會重複派人或覆蓋道謝', () => {
    const {ds,sim,go,viewer,director} = stage()
    go(15.5)
    const c = ds.current!
    expect(c.phase).toBe('called')
    expect(sim.greet(c.first,{...viewer,x:c.first.pos.x,z:c.first.pos.z-2,y:c.first.y})).toBe(true)
    go(.4)
    expect(c.first.text).toBe(disputeText.thanks)
    expect(c.phase).toBe('peace')
    expect(sim.people.filter(w=>w===director)).toHaveLength(1)
    go(23)
    expect(ds.current).toBeNull()
    expect(sim.people).not.toContain(director)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
  })
  it('一般路上的同學也能起爭執，事件後仍走原有路線', () => {
    const {ds,sim} = stage()
    sim.people.length = 4
    const [a,b] = sim.people.slice(2,4)
    const v = {x:59,z:-23,y:walkHeight(59,-23),yaw:0}
    for (const [w,x] of [[a,58],[b,60]] as const) {
      Object.assign(w.pos,{x,z:-21})
      w.y=walkHeight(x,-21)
      w.freeAt = 0
    }
    const path = a.path, index = a.targetIndex
    ds.tick(6.1,v,true)
    expect(ds.current?.first).toBe(a)
    expect(ds.current?.second).toBe(b)
    expect(ds.mediate(a,v)).toBe(true)
    ds.tick(16,v,true)
    expect(ds.current).toBeNull()
    expect(a.path).toBe(path)
    expect(a.targetIndex).toBe(index)
  })
  it('物品擊中時保留原有受擊和道歉，不會卡住主任和黑衣人或其他人', () => {
    const {ds,sim,go,viewer,director} = stage()
    go(7)
    const c=ds.current!
    sim.hitByItem(c.first,viewer)
    expect(c.first.pose).toBe('recoil')
    expect(ds.involved(c.first)).toBe(false)
    expect(c.phase).toBe('warning')
    expect(sim.greet(c.first,{...viewer,x:c.first.pos.x,z:c.first.pos.z-1,y:c.first.y})).toBe(true)
    go(1)
    expect(director.text).toBe(disputeText.warn)
    go(21)
    expect(ds.current).toBeNull()
    expect(sim.people).not.toContain(director)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
  })
  it('黑衣人被丟擲的物品擊中時，由主任出聲制止，全隊只出現一次', () => {
    const {ds,sim,go,viewer,director} = stage()
    const count = sim.people.length
    go(19)
    expect(ds.current?.phase).toBe('meeting')
    sim.hitByItem(ds.crew[4],viewer)
    go(.3)
    expect(ds.current?.phase).toBe('warning')
    expect(director.text).toBe(disputeText.warn)
    expect(ds.crew.slice(1).every(w=>!w.text && ds.involved(w))).toBe(true)
    expect(sim.people).toHaveLength(count+7)
    go(21)
    expect(ds.current).toBeNull()
    expect(sim.people).toHaveLength(count)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
  })
  it('沒有可走的進場路線時不穿牆，兩人自行澄清', () => {
    const {ds,sim,go,director} = stage()
    go(7)
    const c=ds.current!
    const block = vi.spyOn(sim.pavement,'canStep').mockReturnValue(false)
    go(8)
    block.mockRestore()
    expect(c.phase).toBe('peace')
    expect(sim.people).not.toContain(director)
    expect(ds.crew.some(w=>sim.people.includes(w)||ds.involved(w))).toBe(false)
    go(10)
    expect(ds.current).toBeNull()
  })
})
