import { describe, expect, it } from 'vitest'
import { campusItemHit } from '../src/campus/crowdLines'
import { CAMPUS_MOMENTS } from '../src/campus/campusMoments'
import { CrowdSim, STEP } from '../src/campus/crowdSim'
import { route, stops } from '../src/campus/crowdNav'

const viewer = { x: -241.3, z: 94.7, y: 12.5, yaw: 2.3 }

describe('校園隨機事件', () => {
  it('每組事件都有合法會合與離場路徑，並提供兩句互動台詞', () => {
    expect(CAMPUS_MOMENTS.length).toBeGreaterThanOrEqual(6)
    const lines = new Set(CAMPUS_MOMENTS.flatMap((moment) => moment.lines))
    expect(lines.size).toBeGreaterThanOrEqual(12)
    for (const moment of CAMPUS_MOMENTS) {
      expect(route(moment.from, moment.meet).at(-1)).toEqual(stops[moment.meet])
      expect(route(moment.meet, moment.finish).at(-1)).toEqual(stops[moment.finish])
      expect(moment.lines.every((line) => line.length > 6)).toBe(true)
    }
  })

  it('模擬會排程事件，投擲命中會讓路人後退、生氣並說趣味短句', () => {
    const sim = new CrowdSim([], 317)
    for (let i = 0; i < Math.ceil(17 / STEP); i++) sim.tick(viewer, false)
    expect(sim.moments).toBeGreaterThan(0)
    const target = sim.people.find((w) => w.role === 'student')!
    sim.hitByItem(target, { ...target.pos, y: target.y, yaw: 0 })
    expect(target.conflict?.severe).toBe(true)
    expect(target.pose).toBe('recoil')
    expect(target.text).toBe(campusItemHit(target.id))
  })
})
