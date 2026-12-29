import { expect, it } from 'vitest'
import { GATE_OPEN_HALF, GATE_UF, frameLocal, frameToWorld, groundHeight } from '../src/campus/data'
import { guardPoint } from '../src/campus/gateWalk'
import { Pavement, stops } from '../src/campus/crowdNav'
import { CrowdSim } from '../src/campus/crowdSim'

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
