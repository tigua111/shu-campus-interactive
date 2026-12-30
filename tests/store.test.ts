import { describe, it, expect } from 'vitest'
import { StoreCart, SHELF_GOODS } from '../src/campus/storeCart'
import { TILL, atTill, crossedExit, inside, ClerkRoute, selectStock } from '../src/campus/storeRoute'
import { SHOP_Y, shopPoint, lowerShop } from '../src/campus/shopWalk'
import { makeFixtures } from '../src/campus/storeFixtures'
import { createStoreGoods } from '../src/campus/storeGoods'

const pos=(u:number,v:number,y=SHOP_Y)=>({u,v,y})
const basket=()=>{
  const visible=new Set<number>()
  const cart=new StoreCart(Array.from({length:20},(_,i)=>({sku:i<2?i:5})),(i,show)=>show?visible.delete(i):visible.add(i))
  return {cart,visible}
}

describe('SEVEN SEVEN 購物',()=>{
  it('價格對應實體商品；同一件不重複加入，放回恢復原位',()=>{
    expect(SHELF_GOODS.map(p=>p.price)).toEqual([20,25,35,30,35,49,39,29])
    const {cart,visible}=basket()
    expect(cart.take(0)).toBe(true);expect(cart.take(0)).toBe(false);expect(cart.take(-1)).toBe(false)
    cart.take(1);expect(cart.total).toBe(45);cart.putBack();expect(cart.total).toBe(20)
    expect([...visible]).toEqual([0]);expect(cart.cash).toBe(500)
  })
  it('結帳只扣一次，不會沒收付過款的東西',()=>{
    const {cart,visible}=basket();cart.take(0);cart.take(1)
    expect(cart.pay()).toBe(true);expect(cart.pay()).toBe(false);expect(cart.cash).toBe(455)
    cart.take(3);cart.reclaim();expect(cart.pending).toHaveLength(0);expect(cart.owned).toEqual([0,1]);expect([...visible]).toEqual([0,1])
  })
  it('超過餘額不能付，退掉商品後可再結帳',()=>{
    const {cart}=basket();for(let i=2;i<14;i++)cart.take(i)
    expect(cart.take(14)).toBe(false);expect(cart.pay()).toBe(false);expect(cart.cash).toBe(500)
    cart.putBack();cart.putBack();expect(cart.pay()).toBe(true);expect(cart.cash).toBe(10)
  })
  it('只有離開該樓層的實際門口才算逃單',()=>{
    const a=pos(10.2,1.1),b=pos(9.97,1.1)
    expect(inside(a)).toBe(true);expect(crossedExit(a,b)).toBe(true);expect(crossedExit(b,a)).toBe(false)
    expect(crossedExit(pos(10.47,-5),pos(9.7,-5))).toBe(false)
    expect(crossedExit(pos(10.2,1.1,31.6),b)).toBe(false)
    expect(atTill(pos(18.6,.22))).toBe(true);expect(atTill(pos(18.6,.22,31.6))).toBe(false)
  })
  it('每款都可以從某個走道瞄準，隔著層架不會選到背面',()=>{
    const {slots}=createStoreGoods(),sku=new Set<number>()
    slots.forEach((s,id)=>{
      const p=pos(s.u,s.v+.74*s.side),w=shopPoint(p.u,p.v)
      if(lowerShop(w.x,w.z)===null)return
      const found=selectStock(slots,new Set(),p,1.65,s.side===1?0:Math.PI,Math.atan2(s.y-1.65,.74))
      if(found===id)sku.add(s.sku)
      expect(selectStock([s],new Set(),pos(s.u,s.v-.75*s.side),1.65,s.side===1?Math.PI:0,-.45)).toBe(-1)
    })
    expect(sku.size).toBe(8)
  })
  it('兩側冷藏櫃都能取物，使用無貼圖立體幾何',()=>{
    const fridge=makeFixtures()
    for(const o of fridge.root.children)expect((o as any).material.map).toBeFalsy()
    const front=selectStock(fridge.slots,new Set(),pos(18.5,-10.54),1.65,0,-.22)
    const side=selectStock(fridge.slots,new Set(),pos(20.64,-5.34),1.65,-Math.PI/2,-.22)
    expect(fridge.slots[front].rack).toBe(5);expect(fridge.slots[side].rack).toBe(6)
    fridge.setVisible(front,false);fridge.setVisible(front,true)
  })
  it('店員從工作通道跑出來，通過門框、出拳倒地後沿路回櫃台',()=>{
    const r=new ClerkRoute(), stop=pos(7.5,1.1);r.trigger(pos(10,1.1))
    const phases=new Set<string>()
    for(let i=0;i<620;i++) {
      r.update(.02,stop);phases.add(r.phase)
      const q=shopPoint(r.pos.u,r.pos.v)
      if(r.pos.u<19.08)expect(lowerShop(q.x,q.z)).not.toBeNull()
      if(r.phase==='punch')expect(r.pos.u).toBeLessThan(9)
      if(r.phase==='till')break
    }
    expect([...phases]).toEqual(['chase','punch','down','return','till']);expect(r.pos).toEqual(TILL)
  })
  it('玩家全速跑過轉角，店員仍跟隨實際路徑追上、回櫃',()=>{
    const r=new ClerkRoute(), p=pos(10,1.14)
    r.trigger(p)
    const waypoints=[pos(5.84,1.14),pos(5.84,3.17),pos(-.3,3.17),pos(-.3,5.05),pos(-.3,115)]
    let i=0, caught=false
    // Simulate 32 s: sprint, knockdown and the full 100 m return at 5.4 m/s.
    for(let frame=0;frame<1600;frame++){
      if(r.phase==='chase'){
        const goal=waypoints[i],d=Math.hypot(goal.u-p.u,goal.v-p.v)
        const step=Math.min(1,.2/d)
        p.u+=(goal.u-p.u)*step;p.v+=(goal.v-p.v)*step
        if(step===1)i++
      }
      r.update(.02,p)
      const q=shopPoint(r.pos.u,r.pos.v)
      if(r.pos.u<19.08)expect(lowerShop(q.x,q.z)).not.toBeNull()
      if(r.phase==='punch'){
        expect(frame*.02).toBeLessThan(9)
        expect(i).toBeGreaterThanOrEqual(4)
        expect(Math.hypot(p.u-r.pos.u,p.v-r.pos.v)).toBeLessThan(1.13)
        caught=true
      }
      if(r.phase==='till')break
    }
    expect(caught).toBe(true);expect(r.pos).toEqual(TILL)
  })
})
