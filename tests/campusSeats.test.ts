import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { arcadeSeat, campusSeats } from '../src/campus/campusSeats'
import { groundHeight } from '../src/campus/data'
import { SHOP_Y, shopLocal } from '../src/campus/shopWalk'
import { CrowdSim } from '../src/campus/crowdSim'
import { dist } from '../src/campus/crowdNav'

describe('校園座椅', () => {
  it('座標有限且不重複，不保留上版已移除的舊棚座椅', () => {
    const seats = campusSeats(new THREE.Scene())
    expect(seats.length).toBeGreaterThan(50)
    expect(seats.every(s => [s.x,s.y,s.z,s.yaw].every(Number.isFinite))).toBe(true)
    expect(new Set(seats.map(s => `${s.x},${s.z}`)).size).toBe(seats.length)
    expect(seats.some(s => s.label.includes('舍我樓'))).toBe(false)
    expect(seats.filter(s => s.label.includes('候車'))).toHaveLength(20)
  })
  it('噴水池長椅面向中心，同一長椅的椅面等高，NPC 也在真實座位', () => {
    const seats = campusSeats(new THREE.Scene())
    const stone = seats.filter(s => s.label.includes('管院'))
    const s = stone[1]
    expect(s.y).toBeCloseTo(groundHeight(s.x,s.z)+0.58)
    expect(s.y).toBe(stone[0].y)
    expect(-Math.sin(s.yaw)*(s.x-176)-Math.cos(s.yaw)*(s.z-210.5)).toBeLessThan(-12)
    const sitting = new CrowdSim([],77).people.filter(w => w.seated)
    expect(sitting).toHaveLength(5)
    expect(sitting.every(w => seats.some(seat => dist(seat, w.pos)<0.12))).toBe(true)
    expect(dist(arcadeSeat(11.2), sitting[0].pos)).toBeLessThan(0.01)
  })
  it('只有測量版啟用商店內凳子，坐姿對準靠窗檯面', () => {
    const scene = new THREE.Scene(), group = new THREE.Group()
    group.name = 'survey:west'
    scene.add(group)
    const stools = campusSeats(scene).filter(s => s.label.includes('窗邊'))
    expect(stools).toHaveLength(7)
    for (const s of stools) {
      const {u,v} = shopLocal(s.x, s.z)
      expect(u).toBeGreaterThan(11)
      expect(v).toBeCloseTo(1.65,1)
      expect(s.y).toBeCloseTo(SHOP_Y+0.478)
      expect(shopLocal(s.x-Math.sin(s.yaw),s.z-Math.cos(s.yaw)).v).toBeGreaterThan(v)
    }
  })
  it('包含圖書館模型轉換與高度過濾，不會坐到其他樓層', () => {
    const scene = new THREE.Scene(), chairs = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),2)
    chairs.name = 'L/i_library2/15'
    chairs.matrix.makeTranslation(-172,7.85,40)
    chairs.matrixAutoUpdate = false
    chairs.setMatrixAt(0,new THREE.Matrix4().makeTranslation(55,46.55,-113))
    chairs.setMatrixAt(1,new THREE.Matrix4().makeTranslation(55,38.8,-113))
    scene.add(chairs)
    const seats = campusSeats(scene).filter(s=>s.label.includes('圖書館'))
    expect(seats).toHaveLength(1)
    expect(seats[0].x).toBe(-117)
    expect(seats[0].y).toBeCloseTo(54.88)
    expect(seats[0].z).toBe(-73)
    expect(-Math.cos(seats[0].yaw)).toBeCloseTo(1)
  })
})
