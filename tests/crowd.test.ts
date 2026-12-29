import { describe, expect, it } from 'vitest'
import { CrowdSim, STEP } from '../src/campus/crowdSim'
import { dist, route, stops, trackPath, deltaAngle, type Stop } from '../src/campus/crowdNav'
import { makeCrowdActor, type CampusPose } from '../src/campus/crowdActor'
import { campusChat, campusReply, campusText } from '../src/campus/crowdLines'
import { TRACK } from '../src/campus/data'

const viewer = { x: -241.3, z: 94.7, y: 12.5, yaw: 2.3 }
describe('校園行人', () => {
  it('主校園路網完整，管院廣場獨立連通', () => {
    const remote: Stop[] = ['management', 'bench', 'fountain', 'cafe', 'lawn']
    for (const end of Object.keys(stops) as Stop[]) {
      const start = remote.includes(end) ? 'management' : 'entry'
      if (start === end) continue
      const path = route(start, end)
      expect(path.at(-1)).toEqual(stops[end])
      expect(route(end, start).at(-1)).toEqual(stops[start])
      path.forEach((p, i) => expect(dist(p, i ? path[i - 1] : stops[start])).toBeLessThan(17))
    }
  })
  it('運動活動代號仍位於紅色跑道五條不同跑線', () => {
    const c = Math.cos(TRACK.rot),
      s = Math.sin(TRACK.rot)
    for (let i = 0; i < 5; i++)
      for (const p of trackPath(i)) {
        const x = p.x - TRACK.x,
          z = p.z - TRACK.z
        const r = Math.hypot(Math.max(0, Math.abs(x * c - z * s) - (TRACK.len - TRACK.w) / 2), x * s + z * c)
        expect(r).toBeCloseTo(TRACK.w / 2 - (TRACK.lane * (i + 0.5)) / 5, 5)
      }
    expect(Math.abs(deltaAngle(2 * Math.PI - 0.01))).toBeCloseTo(0.01)
  })
  it('活動代號與大學生／老師身分分離，老師聊天不自稱同學', () => {
    const sim = new CrowdSim([], 317)
    expect(sim.people.every((w) => w.identity === 'student' || w.identity === 'teacher')).toBe(true)
    expect(sim.people.filter((w) => w.role === 'teacher').every((w) => w.identity === 'teacher')).toBe(true)
    expect(sim.people.filter((w) => w.role === 'runner' || w.role === 'filmer').every((w) => w.identity === 'student')).toBe(true)
    expect(campusReply('teacher', 'gate', 2)).not.toContain('同學')
    const [teacherLine, studentLine] = campusChat('gate', 0, 'teacher', 'student')
    expect(teacherLine).not.toContain('同學')
    expect(studentLine).toBeTruthy()
  })
  it('大學生輪流交談後結伴出發，遇到玩家招呼會暫停回應', () => {
    const sim = new CrowdSim([], 317)
    const [a, b] = sim.people
    sim.tick(viewer)
    expect(a.pose).toBe('talk')
    expect(b.pose).toBe('listen')
    expect(a.text).toBeTruthy()
    for (let i = 0; i < Math.ceil(3.4 / STEP); i++) sim.tick(viewer)
    expect(b.pose).toBe('talk')
    expect(a.text).toBe('')
    expect(b.text).toBeTruthy()
    expect(sim.greet(a, viewer)).toBe(true)
    expect(b.chat).toBeNull()
    expect(sim.greet(a, viewer)).toBe(false)
    sim.tick(viewer)
    expect(a.pose).toBe('wave')
    expect(a.text).toBeTruthy()
    const before = { ...a.pos }
    for (let i = 0; i < Math.ceil(1.5 / STEP); i++) sim.tick(viewer)
    expect(a.pos).toEqual(before)
    for (let i = 0; i < Math.ceil(4 / STEP); i++) sim.tick(viewer)
    expect(a.distance).toBeGreaterThan(0.5)
    expect(a.mate).toBe(b)
    expect(sim.greet(b, { ...viewer, x: 212 })).toBe(false)
  })
  it('突發聲響只打斷附近人物，冷卻時不重複觸發', () => {
    const sim = new CrowdSim([], 126)
    const a = sim.people[0]
    sim.startle(a.pos)
    sim.tick(viewer)
    expect(a.text).toBe(campusText('startled'))
    expect(a.chat).toBeNull()
    const end = a.reactUntil
    sim.startle(a.pos)
    expect(a.reactUntil).toBe(end)
    expect(sim.people.at(-1)!.reactUntil).toBe(0)
  })
  it('姿勢切換不會造成角色原點漂移', () => {
    const actor = makeCrowdActor(47, 'student')
    actor.root.position.set(2, 3, 4)
    actor.root.rotation.y = 1.2
    const poses: CampusPose[] = ['idle', 'walk', 'jog', 'talk', 'listen', 'phone', 'read', 'wave', 'sit', 'film', 'stretch']
    for (const pose of poses) {
      for (let i = 0; i < 90; i++) actor.animate(pose, i / 30, 1.5, i * 0.05, 0.22, 1 / 30)
      actor.root.updateMatrixWorld(true)
      expect(actor.root.position.toArray()).toEqual([2, 3, 4])
      expect(actor.root.rotation.y).toBe(1.2)
      actor.root.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
  })
})
