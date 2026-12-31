import { describe, expect, it } from 'vitest'
import { ShopperSim, SECOND_TILL } from '../src/campus/shopperSim'
import { StoreCart } from '../src/campus/storeCart'
import { createStoreGoods } from '../src/campus/storeGoods'
import { SHOP_Y, lowerShop, shopPoint, atTeaBar, COS, SIN } from '../src/campus/shopWalk'
import { ClerkRoute, atTill, crossedExit, dist, inside } from '../src/campus/storeRoute'
import { floorAt } from '../src/campus/westWalk'

const viewer = {u:9.8,v:1.85,y:SHOP_Y}
const {slots} = createStoreGoods()
function open(seed=29) {
  const removed=new Set<number>()
  const player=new StoreCart(slots,(id,show)=>show?removed.delete(id):removed.add(id))
  const sim=new ShopperSim(slots,player,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296))
  return {sim,player,removed}
}

describe('商店街的自主顧客',()=>{
  it('搶先拿走同件商品時顧客改選，不侵占玩家的購物籃和庫存',()=>{
    const {sim,player,removed}=open()
    const a=sim.people[0], id=a.slot
    expect(player.take(id)).toBe(true)
    for(let i=0;i<300 && a.sku===null;i++) sim.update(.05,viewer)
    expect(a.sku).not.toBeNull();expect(a.slot).not.toBe(id)
    expect(player.take(a.slot)).toBe(false)
    expect(player.pending).toEqual([id]);expect(player.pay()).toBe(true)
    const cash=player.cash
    for(let i=0;i<2600;i++)sim.update(.05,viewer)
    expect(removed.has(id)).toBe(true);expect(player.cash).toBe(cash)
    expect(player.owned).toEqual([slots[id].sku]);expect(player.pending).toEqual([])
    expect(sim.totals.caught).toBeGreaterThan(0)
  })
  it('只在未付款顧客跨出真實門口時追，抓人後收回原商品，與玩家追逐互不影響',()=>{
    const {sim,player,removed}=open(76)
    const original=new ClerkRoute();player.take(0)
    let before, id=-1, sawChase=false, returned=false
    for(let i=0;i<2000;i++){
      const a=sim.runner
      before=a && {...a.pos}
      const old=sim.route.phase
      sim.update(.025,viewer)
      if(sim.route.phase==='chase'&&old==='till'){
        expect(crossedExit(before!,a!.pos)).toBe(true)
        id=a!.slot;expect(removed.has(id)).toBe(true);sawChase=true
        original.trigger(viewer)
      }
      if(sawChase)original.update(.025,viewer)
      if(sim.route.phase==='punch')expect(dist(sim.route.pos,sim.runner!.pos)).toBeLessThan(1.13)
      if(sim.route.phase==='down'){
        expect(removed.has(id)).toBe(false);expect(sim.runner!.cart.pending).toHaveLength(0)
        expect(sim.runner!.sku).toBeNull();expect(sim.runner!.phase).toMatch(/fall|rise/)
      }
      if(sawChase&&sim.route.phase==='till'){returned=true;break}
    }
    expect(returned).toBe(true);expect(sim.route.pos).toEqual(SECOND_TILL)
    expect(player.cash).toBe(500);expect(player.pending).toEqual([0]);expect(removed.has(0)).toBe(true)
  })
  it('顧客不穿貨架、圍欄或櫃檯，後吧檯能點飲料，結帳後才吃喝，能反覆回店',()=>{
    for(const dt of [.016,.04,.1]){
      const {sim,player}=open(Math.round(dt*1000))
      let bad=''
      const phases = new Set<string>()
      for(let t=0;t<180;t+=dt){
        const prev=sim.people.map(a=>({...a.pos}))
        sim.update(dt,viewer)
        if(sim.line.slice(1).some(a=>a.phase==='pay'))bad='jumped queue'
        for(const a of sim.people){
          phases.add(a.phase)
          const {u,v,y}=a.pos, p=shopPoint(u,v)
          if(lowerShop(p.x,p.z)===null||floorAt(p.x,p.z,y)===undefined||Math.abs(y-SHOP_Y)>1.5||dist(prev[a.id],a.pos)>dt*4.16) {
            bad=JSON.stringify([a.id,a.phase,t,u,v,y,prev[a.id]]);break
          }
          if(a.phase==='order'&&!atTeaBar(u,v,y,Math.atan2(SIN,COS)))bad='wrong bar'
          if(a.phase==='pay'&&!atTill(a.pos))bad='wrong till'
          if(a.phase==='snack'&&(inside(a.pos)||a.cart.pending.length||!a.cart.owned.length))bad='unpaid food'
        }
        if(bad)break
      }
      expect(bad).toBe('')
      for(const p of ['order','pay','queue','bolt','fall','rise','snack','phone'])expect(phases.has(p),p).toBe(true)
      expect(sim.totals.purchases).toBeGreaterThan(3);expect(sim.totals.drinks).toBeGreaterThan(2)
      expect(sim.totals.caught).toBeGreaterThan(1);expect(sim.totals.snacks).toBeGreaterThan(4)
      expect(sim.people.every(a=>a.visits>0)).toBe(true)
      expect(player.cash).toBe(500);expect(player.pending).toHaveLength(0)
    }
  })
})
