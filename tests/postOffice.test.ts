import { expect, it } from 'vitest'
import { lowerShop, POST, postSlide, SHOP_Y, shopPoint } from '../src/campus/shopWalk'
import { floorAt, westStep } from '../src/campus/westWalk'

const floor = (u:number,v:number) => {
  const p=shopPoint(u,v)
  return lowerShop(p.x,p.z)
}

it('郵局步行可從紅磚街進入大廳、走到櫃台再原路出門',()=>{
  let p=shopPoint(POST.center,4.2),h=SHOP_Y
  const steps=Array.from({length:52},(_,i)=>4.2-i*.1)
  for(const v of [...steps,...steps.reverse()]) {
    const q=shopPoint(POST.center,v)
    expect(westStep(p,q,h)).toEqual(q)
    const y=floorAt(q.x,q.z,h)
    expect(y).toBeDefined()
    expect(Math.abs(y!-h)).toBeLessThan(.08)
    h=y!;p=q
  }
})

it('玻璃門由兩面接近都會打開，上下樓層和茶屋互不干擾',()=>{
  for(const side of [-1,1]) {
    const d=(z:number)=>postSlide(POST.center,POST.glass+side*z)
    expect(d(2)).toBe(0)
    expect(d(1)).toBeGreaterThan(0)
    expect(d(.45)).toBeCloseTo(POST.leaf)
  }
  expect(postSlide(-3.28,1.03)).toBe(0)
  const q=shopPoint(POST.center,1.03)
  expect(floorAt(q.x,q.z,31.6)).toBeGreaterThan(29)
  expect(floor(-3.28,1.03)).toBeCloseTo(SHOP_Y)
})

it('郵局兩側固定玻璃、排隊柱、寄件台、ATM 和櫃檯均不能穿過',()=>{
  for(const [u,v] of [[-8.7,1.03],[-6.1,1.03],[-8.32,.19],[-6.11,.4],[-10.84,2.92],[-7.45,-1.24],[-9.18,2.1],[-5.74,2.12]]) {
    expect(floor(u,v),`${u} ${v}`).toBeNull()
  }
  for(let u=-11.9;u<-2.2;u+=.1)expect(floor(u,3.4)).not.toBeNull()
})
