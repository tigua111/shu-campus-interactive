import { afterEach, describe, it, expect, vi } from 'vitest'
import { StoreCart, GOODS, isDrink } from '../src/campus/storeCart'
import { ChaseClock, formatRun, readRuns } from '../src/campus/chaseRank'

const cart = () => new StoreCart([{sku: 5}, {sku: 2}], () => {})
afterEach(() => vi.unstubAllGlobals())
describe('跨店共用背包', () => {
  it('三款手搖飲都是飲料，結帳扣同一個錢包，不能拿任意 SKU 或透支', () => {
    const c = cart()
    expect(GOODS.slice(8).map(i => i.price)).toEqual([55,45,60])
    expect(GOODS.map((_,i) => isDrink(i))).toEqual([true,true,true,true,false,false,false,false,true,true,true])
    for (const i of [1,7,11,-1,NaN,8.2]) expect(c.buyDrink(i)).toBe(false)
    for (const i of [8,9,10]) { expect(c.buyDrink(i)).toBe(true); expect(c.held).toBe(i) }
    expect(c.cash).toBe(340)
    c.cash=44; expect(c.buyDrink(9)).toBe(false); expect(c.owned).toEqual([8,9,10])
  })
  it('待付商品優先手持，但不能吃或丟；被追回只還未結帳商品', () => {
    const c = cart(); c.buyDrink(8); c.take(0)
    expect(c.held).toBe(5); expect(c.useHeld()).toBeUndefined(); expect(c.buyDrink(9)).toBe(false)
    c.reclaim(); expect(c.held).toBe(8)
    c.take(1); c.pay(); expect(c.held).toBe(2); expect(c.cash).toBe(410)
    expect(c.cycle()).toBe(true); expect(c.useHeld()).toBe(8); expect(c.useHeld()).toBe(2); expect(c.held).toBeNull()
  })
})
describe('逃單計時', () => {
  it('抓到才排，取消、不在追逐或重複抓到都不會灌分，前十名由長到短', () => {
    let saved = 'invalid'
    vi.stubGlobal('localStorage',{getItem:()=>saved,setItem:(_:string,v:string)=>saved=v})
    const timer = new ChaseClock()
    timer.step(10); expect(timer.ms).toBe(0); timer.start(); timer.step(1); timer.cancel(); timer.caught()
    expect(readRuns()).toEqual([])
    for(let i=1;i<=12;i++) {
      timer.start(); for(let j=0;j<i;j++) timer.step(.025)
      expect(timer.caught()?.ms).toBe(i*25); timer.step(5); expect(timer.caught()).toBeUndefined()
    }
    expect(readRuns().map(r=>r.ms)).toEqual([300,275,250,225,200,175,150,125,100,75])
    expect(formatRun(61123)).toBe('01:01.12')
  })
})
