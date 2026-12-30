import { describe, it, expect } from 'vitest'
import { voiceCue, voiceLevel } from '../src/campus/crowdVoice'
import { campusChat, campusReply, campusText } from '../src/campus/crowdLines'
import { actionText as line } from '../src/campus/actionText'
import { CrowdSim } from '../src/campus/crowdSim'
import cues from '../src/campus/voiceCues.json'

const zones = ['gate', 'tunnel', 'admin', 'square', 'library', 'hall', 'field', 'media'] as const

describe('台灣校園語音', () => {
  it('學生、老師及不同外觀能取得每一句對應的音軌', () => {
    const all = new Set<string>()
    const check = (text: string, teacher = false) => {
      const role = teacher ? 'teacher' : 'student'
      const variants = [0, 1].map(id => voiceCue({ id, role, text }))
      expect(variants[0]?.url, text).toContain(teacher ? 'npc-tm' : 'npc-m')
      expect(variants[1]?.url, text).toContain(teacher ? 'npc-tf' : 'npc-f')
      all.add(text)
    }
    for (const zone of zones) for (let i = 0; i < 2; i++) {
      const [a, b] = campusChat(zone, i)
      check(a); check(b)
    }
    for (const role of ['student', 'teacher', 'filmer', 'runner'] as const)
      for (let i = 0; i < 4; i++) check(campusReply(role, 'gate', i), role === 'teacher')
    for (const first of ['student', 'teacher'] as const) for (const second of ['student', 'teacher'] as const) {
      const [a, b] = campusChat('gate', 0, first, second)
      check(a, first === 'teacher'); check(b, second === 'teacher')
    }
    for (const text of [line.teacher, line.teacherHurt, line.teacherCalm]) check(text, true)
    for (const text of [...line.bump, ...line.hurt, line.warn, line.danger, line.calm]) check(text)
    for (const text of [line.peace, line.stop, campusText('hello'), campusText('sorry'), campusText('startled')]) {
      check(text); check(text, true)
    }
    expect(all.size).toBe(new Set(Object.values(cues).flatMap(bank => Object.keys(bank))).size)
  })
  it('每句有獨立時碼，不重疊且不跨到下個對話回合', () => {
    for (const [id, bank] of Object.entries(cues)) {
      let end = 0
      for (const [start, ms] of Object.values(bank)) {
        expect(start).toBeGreaterThanOrEqual(end)
        expect(ms).toBeGreaterThan(350)
        expect(ms).toBeLessThan(id.endsWith('1') || id.endsWith('2') ? 2950 : 3300)
        end = start + ms
      }
    }
  })
  it('近處清楚、走遠變小，八公尺外不發聲', () => {
    expect(voiceLevel(1)).toBeGreaterThan(voiceLevel(4))
    expect(voiceLevel(4)).toBeGreaterThan(voiceLevel(7))
    expect(voiceLevel(8)).toBe(0)
    expect(voiceLevel(13)).toBe(0)
  })
  it('門口角色互相接話，兩位同學不會用同一段語音招呼玩家', () => {
    const sim = new CrowdSim([], 317)
    const [a, b] = sim.people
    expect(a.chat?.lines).toEqual(['欸，早八有點名嗎？', '有啊，你還答了兩次。'])
    for (const w of [a,b]) expect(sim.greet(w, { ...w.pos, y: w.y, yaw: 0 })).toBe(true)
    expect(a.text).not.toBe(b.text)
  })
})
