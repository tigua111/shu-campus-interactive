import { describe, expect, it } from 'vitest'
import { flushOffsets, insidePoly, separateFlush, type FlushWall } from '../src/campus/flush'
import { BUILDINGS, groundHeight } from '../src/campus/data'

const sq = (x0: number, z0: number, x1: number, z1: number) => [
  { x: x0, z: z0 },
  { x: x1, z: z0 },
  { x: x1, z: z1 },
  { x: x0, z: z1 },
]

describe('separateFlush', () => {
  it('同向齊平：矮樓嵌在高樓牆角，共用的兩條邊往外推 3 cm', () => {
    const tall: FlushWall = { id: 'T', pts: sq(0, 0, 10, 10), top: 30 }
    const low: FlushWall = { id: 'L', pts: sq(0, 0, 4, 4), top: 5 }
    const d = flushOffsets(low, [tall])
    // 邊 0：z=0（與高樓共線同向）、邊 3：x=0（同）；邊 1、2 在高樓內部
    expect(d).toEqual([0.03, 0, 0, 0.03])
    const p = separateFlush(low, [tall])
    expect(p[0].x).toBeCloseTo(-0.03, 6)
    expect(p[0].z).toBeCloseTo(-0.03, 6)
    // 未移動的鄰邊維持在原直線上（x=4 這條邊）
    expect(p[1].x).toBeCloseTo(4, 6)
    expect(p[1].z).toBeCloseTo(-0.03, 6)
    expect(p[2]).toEqual({ x: 4, z: 4 })
    // 高樓不讓位
    expect(flushOffsets(tall, [low]).every(v => v === 0)).toBe(true)
  })
  it('背靠背：矮樓貼著高樓外牆，共用邊往內縮', () => {
    const tall: FlushWall = { id: 'S', pts: sq(3, 0, 10, 10), top: 60 }
    const low: FlushWall = { id: 'SW', pts: sq(-5, 2, 3, 8), top: 27 }
    const d = flushOffsets(low, [tall])
    expect(d).toEqual([0, -0.03, 0, 0])
    const p = separateFlush(low, [tall])
    expect(p[1].x).toBeCloseTo(2.97, 6)
    expect(p[2].x).toBeCloseTo(2.97, 6)
  })
  it('同高時依 id 決定讓位，不相鄰的建築不動', () => {
    const a: FlushWall = { id: 'A', pts: sq(0, 0, 5, 5), top: 10 }
    const b: FlushWall = { id: 'B', pts: sq(5, 0, 9, 5), top: 10 }
    expect(flushOffsets(a, [b])).toEqual([0, -0.03, 0, 0])
    expect(flushOffsets(b, [a]).every(v => v === 0)).toBe(true)
    const far: FlushWall = { id: 'C', pts: sq(20, 20, 25, 25), top: 1 }
    expect(separateFlush(far, [a, b])).toBe(far.pts)
  })
  it('實際資料：生活之窗 LW 與世界大廈 W 共用的外牆邊會被推開', () => {
    const W = BUILDINGS.find(b => b.id === 'W')!
    const LW = BUILDINGS.find(b => b.id === 'LW')!
    const wall = (b: typeof W): FlushWall => ({ id: b.id, pts: b.pts, top: groundHeight(b.c.x, b.c.z) + b.h })
    const d = flushOffsets(wall(LW), [wall(W)])
    expect(d.filter(v => v > 0).length).toBeGreaterThanOrEqual(2)
    const p = separateFlush(wall(LW), [wall(W)])
    // 推開後的頂點都不在 W 外牆上：至少有一個頂點跑到 W 外框外側
    expect(p.some(q => !insidePoly(q, W.pts))).toBe(true)
  })
})
