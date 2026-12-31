import { describe, expect, it, vi } from 'vitest'
import { TaskBodies } from '../src/campus/taskBodies'
import { Pavement, bearing, dist } from '../src/campus/crowdNav'
import { SHOP_Y, shopPoint, shopLocal, lowerShop } from '../src/campus/shopWalk'
import { ShopperSim } from '../src/campus/shopperSim'
import { StoreCart } from '../src/campus/storeCart'
import { createStoreGoods } from '../src/campus/storeGoods'

const at=(u:number,v:number)=>({...shopPoint(u,v),y:SHOP_Y})
const point=at(17.6,-1.5)
const player=at(16.5,-1.5)
const make=()=>new TaskBodies(new Pavement([]),[])

describe('任務角色和玩家共用實體',()=>{
  it('同層的高速移動不能貫穿，也不限制玩家退後、上樓或離場',()=>{
    const tasks=make(), end=at(19,-1.5)
    let visible=true
    tasks.register(()=>visible?point:undefined)
    tasks.sync(player)
    const stop=tasks.constrain(player,end,SHOP_Y)
    expect(dist(stop,point)).toBeCloseTo(.5,2)
    expect(tasks.constrain(stop,player,SHOP_Y)).toBe(player)
    expect(tasks.constrain(player,end,SHOP_Y+3)).toBe(end)
    visible=false; tasks.sync(player)
    expect(tasks.constrain(player,end,SHOP_Y)).toBe(end)
  })
  it('迎面直走能沿身側繞過靜止角色，沒有隱形牆或瞬移',()=>{
    const tasks=make()
    tasks.register(()=>point)
    tasks.sync(player)
    let q={x:player.x,z:player.z}
    for(let i=0;i<40;i++){
      const p=shopLocal(q.x,q.z)
      const next=tasks.constrain(q,at(p.u+.06,p.v),SHOP_Y)
      expect(dist(next,point)).toBeGreaterThan(.499)
      expect(dist(q,next)).toBeLessThan(.061)
      expect(lowerShop(next.x,next.z)).not.toBeNull()
      q=next
    }
    expect(shopLocal(q.x,q.z).u).toBeGreaterThan(18)
  })
  it('命中會傳回同一名角色；隔層、背後和穿過貨架不能打到',()=>{
    const tasks=make(), hit=vi.fn()
    const id=tasks.register(()=>point,{hit})
    tasks.sync(player)
    const v={...player,yaw:bearing(player,point)}
    expect(tasks.strike({...v,yaw:v.yaw+Math.PI})).toBeUndefined()
    expect(tasks.strike({...v,y:v.y+4})).toBeUndefined()
    expect(tasks.strike(v)?.id).toBe(id)
    expect(tasks.hitItem({...player,y:SHOP_Y+1},{...point,y:SHOP_Y+1})?.id).toBe(id)
    expect(hit.mock.calls.map(a=>a[1])).toEqual(['punch','item'])
    const front=at(14,-6.7), back=at(14,-5.2)
    tasks.register(()=>back,{hit})
    tasks.sync(front)
    expect(tasks.strike({...front,yaw:bearing(front,back)})).toBeUndefined()
    expect(hit).toHaveBeenCalledTimes(2)
  })
  it('避讓時改變的是顧客本人，不會新增替身或改變購物籃',()=>{
    const {slots}=createStoreGoods(), cart=new StoreCart(slots,()=>{})
    const sim=new ShopperSim(slots,cart,()=>.37), a=sim.people[0]
    const tasks=make()
    Object.assign(a.pos,{u:17.6,v:-1.5})
    const sample=()=>at(a.pos.u,a.pos.v)
    tasks.register(sample,{yield:(p,q)=>sim.yieldToPlayer(a,{...shopLocal(p.x,p.z),y:p.y},{...shopLocal(q.x,q.z),y:q.y})})
    tasks.sync(player)
    const slot=a.slot
    const next=tasks.constrain(at(17.08,-1.5),at(17.18,-1.5),SHOP_Y)
    expect(dist(sample(),point)).toBeGreaterThan(.01)
    expect(dist(next,sample())).toBeGreaterThan(.499)
    expect(a.slot).toBe(slot)
    expect(cart.pending).toHaveLength(0)
  })
})
