import { describe, expect, it } from 'vitest'
import { CrowdSim, STEP, type Witness } from '../src/campus/crowdSim'
import { dist } from '../src/campus/crowdNav'
import { walkHeight } from '../src/campus/data'

const stageViewer: Witness = {
  x: 87.3,
  z: -3.65,
  y: walkHeight(87.3, -3.65),
  yaw: 0,
}

describe('行人分流與外部實體', () => {
  it('NPC 行走會避開同層 external body，但玩家 constrain 不會撞到 external', () => {
    const sim = new CrowdSim([], 317)
    const walker = sim.people[0]
    sim.people.length = 1
    walker.chat = null
    walker.mate = null
    walker.rest = 0
    walker.freeAt = 0
    walker.conflict = null

    const heading = walker.yaw
    const external = {
      pos: {
        x: walker.pos.x + Math.sin(heading) * 1.16,
        z: walker.pos.z + Math.cos(heading) * 1.16,
      },
      y: walker.y,
      radius: 0.38,
    }
    sim.externalBodies.push(external)
    const goal = {
      x: walker.pos.x + Math.sin(heading) * 3.2,
      z: walker.pos.z + Math.cos(heading) * 3.2,
    }
    walker.path = [goal]
    walker.targetIndex = 0
    walker.yaw = heading

    const viewer: Witness = { x: walker.pos.x + 40, z: walker.pos.z + 40, y: walker.y, yaw: 0 }
    for (let i = 0; i < 90; i++) sim.tick(viewer, false)
    expect(dist(walker.pos, external.pos)).toBeGreaterThanOrEqual(walker.radius + external.radius - 0.001)

    sim.people.length = 0
    const from = { x: external.pos.x, z: external.pos.z - 2 }
    const to = { x: external.pos.x, z: external.pos.z + 2 }
    expect(sim.constrain(from, to, external.y, false)).toBe(to)
  })

  it('舞台旁觀學生留在不同位置，保留玩家身邊的空間', () => {
    const sim = new CrowdSim([], 317)
    for (let i = 0; i < Math.ceil(8 / STEP); i++) sim.tick(stageViewer, true)
    const audience = sim.disputes.current!.witnesses
    expect(audience).toHaveLength(4)
    for (const w of audience) {
      expect(dist(w.pos, stageViewer)).toBeGreaterThan(1.55)
      for (const other of audience) if (w !== other) expect(dist(w.pos, other.pos)).toBeGreaterThan(1.9)
    }
  })

  it('事件中的黑衣人受擊先退讓並短暫受擊，之後仍由警告流程撤離', () => {
    const sim = new CrowdSim([], 317)
    for (let i = 0; i < Math.ceil(19 / STEP); i++) sim.tick(stageViewer, true)
    const crew = sim.disputes.crew[4]
    expect(sim.disputes.current?.phase).toBe('meeting')
    const before = { ...crew.pos }

    sim.hitByItem(crew, stageViewer)
    expect(crew.pose).toBe('recoil')
    expect(sim.disputes.current?.phase).toBe('warning')
    expect(sim.disputes.involved(crew)).toBe(true)

    for (let i = 0; i < Math.ceil(0.48 / STEP); i++) sim.tick(stageViewer, true)
    expect(dist(crew.pos, before)).toBeGreaterThan(0.02)
    expect(crew.pose).not.toBe('recoil')
    expect(sim.disputes.involved(crew)).toBe(true)
  })
})
