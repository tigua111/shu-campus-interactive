import { expect, it } from 'vitest'
import { GATE_OPEN_HALF, GATE_UF, frameLocal, frameToWorld, groundHeight } from '../src/campus/data'
import { guardPoint, obscuresGuard } from '../src/campus/gateWalk'
import { Pavement, stops } from '../src/campus/crowdNav'
import { CrowdSim, STEP } from '../src/campus/crowdSim'
import { Story, type GateState } from '../src/campus/story'

it('只有警衛進場、選項與回答期間鎖玩家而不暫停 NPC', () => {
  const story: Story = Object.assign(Object.create(Story.prototype), { ui: { dialogOpen: true, deathOpen: false } })
  const phases: GateState[] = ['intro', 'choose', 'reply', 'draw', 'dying', 'dead', 'idle']
  for (const gate of phases) {
    story.gate = gate
    expect(story.blocking).toBe(true)
    expect(story.pausesNpcs).toBe(!['intro', 'choose', 'reply'].includes(gate))
  }
  Object.assign(story.ui, { dialogOpen: false })
  expect(story.blocking).toBe(false)
  expect(story.pausesNpcs).toBe(false)
})

it('警衛從站崗點沿警衛窗退開，全程貼地且不佔用進校行人路線', () => {
  const pavement = new Pavement([])
  for (let i = 0; i <= 30; i++) {
    const p = guardPoint(i / 30)
    const { x: u, z: d } = frameLocal(GATE_UF, p.x, p.z)
    expect(u).toBeGreaterThan(-GATE_OPEN_HALF + 0.4)
    expect(u).toBeLessThan(-0.8)
    expect(d).toBeGreaterThan(0)
    expect(p.y).toBeCloseTo(groundHeight(p.x, p.z) + 0.05, 6)
    expect(pavement.clear(p)).toBe(false)
    expect(pavement.clear(frameToWorld(GATE_UF, 0.8, d))).toBe(true)
  }
  const end = guardPoint(1)
  expect(frameLocal(GATE_UF, end.x, end.z).x).toBeLessThan(-(0.9 + 0.35))
  expect(frameLocal(GATE_UF, stops.entry.x, stops.entry.z).x).toBeGreaterThan(0.65)
})

it('開場聊天的兩位同學不站在玩家直行和被退回的路線上', () => {
  const sim = new CrowdSim([], 2026)
  for (const { pos } of sim.people.slice(0, 2)) {
    const { x: u, z: d } = frameLocal(GATE_UF, pos.x, pos.z)
    expect(u).toBeGreaterThan(0.8)
    expect(d).toBeLessThan(-7.5)
    expect(d).toBeGreaterThan(-10.5)
  }
})

it('行人進出警衛視線時重新判斷，不隱藏警衛後方或玩家身後的行人', () => {
  const viewer = { x: 0, z: -2 }, guard = { x: 0, z: 1 }
  const walker = { x: -1, z: 0 }
  expect(obscuresGuard(viewer, guard, walker)).toBe(false)
  walker.x = 0.3
  expect(obscuresGuard(viewer, guard, walker)).toBe(true)
  walker.x = 1
  expect(obscuresGuard(viewer, guard, walker)).toBe(false)
  for (const z of [-3, 2]) expect(obscuresGuard(viewer, guard, { x: 0, z })).toBe(false)
})

it('警衛問話時停用玩家互動，行人仍按原時鐘繼續走動', () => {
  const sim = new CrowdSim([], 2026)
  const p = frameToWorld(GATE_UF, 0, -2.5)
  const viewer = { ...p, yaw: 0, y: groundHeight(p.x, p.z) }
  const before = sim.people.map(w => w.distance)
  for (let i = 0; i < 60; i++) sim.tick(viewer, false)
  expect(sim.time).toBeCloseTo(60 * STEP)
  expect(sim.people.filter((w, i) => w.distance - before[i] > 0.5).length).toBeGreaterThan(5)
  expect(sim.people.some(w => w.conflict?.counter)).toBe(false)
})
