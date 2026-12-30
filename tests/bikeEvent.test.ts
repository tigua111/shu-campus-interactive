import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { BAFANG_STAGE_SURVEY, BikeEvent } from '../src/campus/bikeEvent'

type FakeExplorer = {
  mode: 'walk' | 'overview'
  locked: boolean
  seated: boolean
  pitch: number
  pos: { x: number; z: number }
  yaw: number
  viewState: () => { x: number; z: number; yaw: number }
  debugState: () => { floor: number }
}

function explorer(x = BAFANG_STAGE_SURVEY.stage.x, z = BAFANG_STAGE_SURVEY.stage.z): FakeExplorer {
  const out: FakeExplorer = {
    mode: 'walk',
    locked: false,
    seated: false,
    pitch: 0,
    pos: { x, z },
    yaw: 0,
    viewState: () => ({ x: out.pos.x, z: out.pos.z, yaw: out.yaw }),
    debugState: () => ({ floor: BAFANG_STAGE_SURVEY.stage.y }),
  }
  return out
}

function ui() {
  return { textContent: '' } as unknown as HTMLElement
}

function run(event: BikeEvent, seconds: number, active = true, paused = false): void {
  for (let t = 0; t < seconds; t += 1 / 30) event.update(1 / 30, active, paused)
}

describe('八風舞台前單車事件', () => {
  it('使用既有真實舞台錨點，且非 walk 不會刷新', () => {
    expect(BAFANG_STAGE_SURVEY.stage.x).toBeCloseTo(87.72, 2)
    expect(BAFANG_STAGE_SURVEY.stage.z).toBeCloseTo(7.15, 2)
    expect(BAFANG_STAGE_SURVEY.photoPoint.x).toBe(85)
    expect(BAFANG_STAGE_SURVEY.photoPoint.z).toBe(5)
    expect(BAFANG_STAGE_SURVEY.photoPoint.y).toBeCloseTo(BAFANG_STAGE_SURVEY.stage.y, 0)

    const e = explorer()
    const event = new BikeEvent(new THREE.Scene(), e as never, ui())
    event.update(1, false, false)
    expect(event.stats.phase).toBe('dormant')
    expect(event.stats.spawnCount).toBe(0)
    expect(event.spawn()).toBe(true)
    expect(event.stats.phase).toBe('riding')
  })

  it('玩家近身面朝騎士 punch 命中，非血腥跌落後站起並進入重生冷卻', () => {
    const e = explorer()
    const feedback = ui()
    const event = new BikeEvent(new THREE.Scene(), e as never, feedback)
    expect(event.spawn()).toBe(true)
    const rider = event.stats.position.clone()
    // 站在騎士前方，沿既有 Explorer yaw + PI 的視角慣例面向目標。
    const player = { x: rider.x, z: rider.z - 1.25 }
    e.pos = player
    e.yaw = Math.atan2(rider.x - player.x, rider.z - player.z) - Math.PI
    expect(event.punch()).toBe(true)
    expect(event.stats.phase).toBe('knocked')
    expect(event.stats.hitCount).toBe(1)
    expect(event.stats.knockdowns).toBe(1)
    expect((feedback as unknown as { textContent: string }).textContent).toContain('人車分離')

    run(event, 2.7)
    expect(event.stats.phase).toBe('dormant')
    expect(event.stats.cooldown).toBeGreaterThan(0)
  })

  it('世界座標線段能命中騎士或車體，偏離線段則不命中', () => {
    const e = explorer()
    const event = new BikeEvent(new THREE.Scene(), e as never, ui())
    expect(event.spawn()).toBe(true)
    const p = event.stats.position
    const from = new THREE.Vector3(p.x, p.y + 1.45, p.z - 2)
    const to = new THREE.Vector3(p.x, p.y + 1.45, p.z + 2)
    expect(event.hit(from, to)).toBe(true)
    expect(event.stats.phase).toBe('knocked')

    const other = new BikeEvent(new THREE.Scene(), explorer() as never, ui())
    expect(other.spawn()).toBe(true)
    const q = other.stats.position
    expect(other.hit(new THREE.Vector3(q.x + 5, q.y + 5, q.z + 5), new THREE.Vector3(q.x + 6, q.y + 5, q.z + 5))).toBe(false)
    expect(other.stats.phase).toBe('riding')
  })

  it('接近舞台短暫等待後自動刷新，離開 walk 則不消耗事件更新', () => {
    const e = explorer(BAFANG_STAGE_SURVEY.stage.x + 20, BAFANG_STAGE_SURVEY.stage.z)
    const event = new BikeEvent(new THREE.Scene(), e as never, ui())
    run(event, 0.2)
    expect(event.stats.spawnCount).toBe(0)
    run(event, 0.2)
    expect(event.stats.spawnCount).toBe(1)
    const before = event.stats.position.clone()
    run(event, 1, false)
    expect(event.stats.position.toArray()).toEqual(before.toArray())
    expect(event.stats.visible).toBe(false)
  })
})
