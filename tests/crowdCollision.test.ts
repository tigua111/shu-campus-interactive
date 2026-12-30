import { describe, expect, it } from 'vitest'
import { firstCircleHit, resolveCircleMotion } from '../src/campus/crowdCollision'

interface Body {
  pos: { x: number; z: number }
  radius: number
}

const body = (x: number, z: number, radius = 0.37): Body => ({ pos: { x, z }, radius })
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

describe('NPC 圓形碰撞體', () => {
  it('正面接觸會阻擋，不會穿過或瞬移', () => {
    const npc = body(0, 0)
    const from = { x: 0, z: -2 }
    const to = { x: 0, z: 2 }
    const hit = firstCircleHit(from, to, [npc], 0.37)
    const resolved = resolveCircleMotion(from, to, [npc], 0.37)

    expect(hit?.t).toBeGreaterThan(0)
    expect(resolved.z).toBeLessThan(0)
    expect(distance(resolved, npc.pos)).toBeGreaterThanOrEqual(0.739)
    expect(Math.hypot(resolved.x - from.x, resolved.z - from.z)).toBeLessThan(1.27)
  })

  it('斜向接觸會沿身體切線滑過', () => {
    const npc = body(0, 0)
    const from = { x: -2, z: -0.55 }
    const to = { x: 2, z: -0.55 }
    const resolved = resolveCircleMotion(from, to, [npc], 0.37)

    expect(resolved.x).toBeGreaterThan(from.x)
    expect(resolved.z).toBeLessThan(from.z - 0.2)
    expect(distance(resolved, npc.pos)).toBeGreaterThanOrEqual(0.739)
  })

  it('兩個相鄰身體不會把移動者推穿或回傳遠距離跳點', () => {
    const bodies = [body(0, 0.62), body(0, -0.62)]
    const from = { x: -2, z: 0 }
    const to = { x: 2, z: 0 }
    const resolved = resolveCircleMotion(from, to, bodies, 0.37, () => true, 6)

    for (const other of bodies) expect(distance(resolved, other.pos)).toBeGreaterThanOrEqual(0.739)
    expect(Math.hypot(resolved.x - from.x, resolved.z - from.z)).toBeLessThanOrEqual(4.01)
    expect(resolved.x).toBeLessThan(to.x)
  })

  it('起點因傳送重疊時仍可向外離開', () => {
    const npc = body(0, 0)
    const from = { x: 0, z: 0 }
    const to = { x: 2, z: 0 }

    expect(resolveCircleMotion(from, to, [npc], 0.37)).toEqual(to)
  })
})
