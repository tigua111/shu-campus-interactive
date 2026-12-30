import { describe, expect, it } from 'vitest'
import { adminPoint, inAdminLobby } from '../src/campus/adminAccess'
import { RALLY_CALL, RALLY_SIGN, RALLY_SPOT } from '../src/campus/storyProps'
import { RALLY_ADMIN_LINE, RALLY_RADIUS, rallyDistance } from '../src/campus/rallyEvent'

describe('言論廣場抗議事件', () => {
  it('保留指定看板、喇叭喊話與可實拍的世界觸發座標', () => {
    expect(RALLY_SIGN).toBe('捨我其誰 守護世新')
    expect(RALLY_CALL).toBe('還我系辦系祕')
    expect(RALLY_SPOT.x).toBeCloseTo(-53.8905, 3)
    expect(RALLY_SPOT.z).toBeCloseTo(-43.1386, 3)
    expect(rallyDistance(RALLY_SPOT.x, RALLY_SPOT.z)).toBe(0)
  })

  it('只在 18 m 內顯示抗議事件，離開後不再視為靠近', () => {
    expect(rallyDistance(RALLY_SPOT.x + RALLY_RADIUS - 0.01, RALLY_SPOT.z)).toBeLessThan(RALLY_RADIUS)
    expect(rallyDistance(RALLY_SPOT.x + RALLY_RADIUS + 0.01, RALLY_SPOT.z)).toBeGreaterThan(RALLY_RADIUS)
  })

  it('行政樓真正進入大廳後才顯示指定文字，不把前廊算進去', () => {
    const porch = adminPoint(0, 0.15)
    const lobby = adminPoint(0, -3)
    expect(inAdminLobby(porch.x, porch.z, 32.21)).toBe(false)
    expect(inAdminLobby(lobby.x, lobby.z, 32.207)).toBe(true)
    expect(RALLY_ADMIN_LINE).toBe('Boss正在斂財 敬請期待。')
  })
})
