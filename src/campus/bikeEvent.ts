import * as THREE from 'three'
import type { Explorer } from './explorer'
import { bearing, deltaAngle } from './crowdNav'
import { groundHeight, STAGE } from './data'
import { sfx } from './sfx'
import { makeBikeModel, type BikeModel, type BikePose } from './bikeModel'

export type BikeEventPhase = 'dormant' | 'riding' | 'knocked' | 'recovering'

export interface BikeEventStats {
  readonly phase: BikeEventPhase
  readonly visible: boolean
  readonly spawnCount: number
  readonly hitCount: number
  readonly missCount: number
  readonly knockdowns: number
  readonly nearbySeconds: number
  readonly cooldown: number
  readonly distanceToPlayer: number
  readonly position: THREE.Vector3
  readonly stage: THREE.Vector3
  readonly lastFeedback: string
}

/**
 * 八風舞台真實對位：研究筆記以 DJI_0052_059 的白色衛星碟（約 85, 5）及
 * DJI_0037_012／060 的八風舞台實景校核；現有 OSM/正射錨點為 (87.72, 7.15)。
 * 舞台開口由 audPlaza.ts 指向學校廣場 (65, -28)，事件沿該開口前後生成。
 */
export const BAFANG_STAGE_SURVEY = Object.freeze({
  stage: Object.freeze({ x: STAGE.x, z: STAGE.z, y: groundHeight(STAGE.x, STAGE.z) }),
  /** 實拍對位點：DJI_0052_059 白色舞台／衛星碟中心附近。 */
  photoPoint: Object.freeze({ x: 85, z: 5, y: groundHeight(85, 5) }),
  photoFrames: ['DJI_0052_059', 'DJI_0037_012', 'DJI_0037_060'] as const,
})

const PLAZA = new THREE.Vector2(65 - STAGE.x, -28 - STAGE.z).normalize()
const SIDE = new THREE.Vector2(-PLAZA.y, PLAZA.x)
const TRIGGER_RADIUS = 28
const DESPAWN_RADIUS = 52
const ENCOUNTER_DELAY = 0.3
const RIDER_SPEED = 2.55
const KNOCK_DURATION = 1.15
const RECOVER_DURATION = 1.45
const RESPAWN_COOLDOWN = 4.2
const BODY_RADIUS = 0.74
const BIKE_RADIUS = 0.88
const FLOOR_TOLERANCE = 1.35
const PUNCH_RADIUS = 2.05
const PUNCH_ANGLE = 0.7

const clampDt = (dt: number) => Math.min(0.1, Math.max(0, Number.isFinite(dt) ? dt : 0))
const distance2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * 八風舞台前的單一、距離觸發式單車事件。
 *
 * BikeEvent 不註冊按鍵、不修改 main/crowd；整合端只需在 walk 迴圈呼叫 update，
 * 再把 punch()/hit() 接到既有輸入。事件在舞台外 52 m 直接休眠，避免其他區域耗用
 * 動畫與互動判定；模型仍只有一份，並以原生幾何呈現黃白色有籃臺灣共享單車。
 */
export class BikeEvent {
  readonly model: BikeModel
  readonly root: THREE.Group
  private phase: BikeEventPhase = 'dormant'
  private elapsed = 0
  private nearbySeconds = 0
  private cooldown = 0
  private spawnSerial = Math.floor(Math.random()*10000)
  private spawnCount = 0
  private hitCount = 0
  private missCount = 0
  private knockdowns = 0
  private knockSide = 1
  private lastFeedback = ''
  private feedbackTimer = 0
  private start = new THREE.Vector3()
  private target = new THREE.Vector3()
  private heading = 0
  private readonly worldCenter = new THREE.Vector3()
  private readonly segment = new THREE.Vector3()

  constructor(
    private readonly scene: THREE.Scene,
    private readonly explorer: Explorer,
    private readonly ui: HTMLElement,
  ) {
    this.model = makeBikeModel()
    this.root = this.model.root
    this.root.visible = false
    this.scene.add(this.root)
  }

  /** 公開給測試與整合端：在舞台前強制生成一位新的騎士。 */
  spawn(): boolean {
    if (this.phase !== 'dormant' || this.cooldown > 0) return false
    const serial = this.spawnSerial++
    const jitter = this.random(serial + 1)
    const lateral = (this.random(serial + 2) - 0.5) * 3.4
    const approach = 13.4 + jitter * 3.1
    const startX = STAGE.x + PLAZA.x * approach + SIDE.x * lateral
    const startZ = STAGE.z + PLAZA.y * approach + SIDE.y * lateral
    const endX = STAGE.x + PLAZA.x * 5.9 + SIDE.x * lateral * 0.35
    const endZ = STAGE.z + PLAZA.y * 5.9 + SIDE.y * lateral * 0.35
    this.start.set(startX, groundHeight(startX, startZ), startZ)
    this.target.set(endX, groundHeight(endX, endZ), endZ)
    this.root.position.copy(this.start)
    this.heading = bearing({ x: startX, z: startZ }, { x: endX, z: endZ })
    this.root.rotation.set(0, this.heading, 0)
    this.model.setPose('ride', this.spawnSerial * 0.63, 0)
    this.elapsed = 0
    this.phase = 'riding'
    this.root.visible = true
    this.spawnCount++
    this.feedback('叮鈴！舞台前有位單車騎士經過。', 1.6)
    this.bell()
    return true
  }

  update(dt: number, active: boolean, paused: boolean): void {
    const step = clampDt(dt)
    this.feedbackTimer = Math.max(0, this.feedbackTimer - step)
    this.ui.hidden = !active || paused || !this.feedbackTimer
    // active 由整合端只在 Explorer.mode === 'walk' 時傳 true；其他模式完全休眠。
    if (!active || this.explorer.mode !== 'walk') {
      this.root.visible = false
      this.nearbySeconds = 0
      return
    }

    const view = this.explorer.viewState()
    const player = { x: view.x, z: view.z }
    const stageDistance = distance2(player, STAGE)

    if (this.phase === 'dormant') {
      this.root.visible = false
      if (paused) return
      this.cooldown = Math.max(0, this.cooldown - step)
      if (stageDistance <= TRIGGER_RADIUS) this.nearbySeconds += step
      else this.nearbySeconds = 0
      if (this.cooldown <= 0 && this.nearbySeconds >= ENCOUNTER_DELAY) this.spawn()
      return
    }

    if (stageDistance > DESPAWN_RADIUS) {
      this.resetToDormant(RESPAWN_COOLDOWN)
      return
    }
    this.root.visible = true
    if (paused) return

    this.elapsed += step
    if (this.phase === 'riding') {
      this.ride(step)
      if (this.elapsed * RIDER_SPEED >= this.start.distanceTo(this.target)) this.resetToDormant(RESPAWN_COOLDOWN)
    } else if (this.phase === 'knocked') {
      this.model.setPose('knocked', this.elapsed, step, this.elapsed / KNOCK_DURATION, this.knockSide)
      if (this.elapsed >= KNOCK_DURATION) {
        this.phase = 'recovering'
        this.elapsed = 0
      }
    } else {
      this.model.setPose('recover', this.elapsed, step, this.elapsed / RECOVER_DURATION, this.knockSide)
      if (this.elapsed >= RECOVER_DURATION) this.resetToDormant(RESPAWN_COOLDOWN)
    }
  }

  /** 玩家近身、面朝騎士揮拳命中時回 true；其餘情況回 false。 */
  punch(): boolean {
    if (this.phase !== 'riding' || this.explorer.mode !== 'walk' || this.explorer.locked || this.explorer.seated) {
      return false
    }
    const view = this.explorer.viewState()
    const rider = this.localToWorld(this.model.riderHitCenter)
    const player = { x: view.x, z: view.z }
    const d = Math.hypot(rider.x - player.x, rider.z - player.z)
    const angle = Math.abs(deltaAngle(bearing(player, { x: rider.x, z: rider.z }) - (view.yaw + Math.PI)))
    const floor = this.explorer.debugState().floor
    if (d > PUNCH_RADIUS || angle > PUNCH_ANGLE || Math.abs(this.root.position.y - floor) > FLOOR_TOLERANCE || Math.abs(this.explorer.pitch) > 1.05) {
      if (d > 3.4) return false
      this.missCount++
      this.feedback('呼！揮空了，先看準車籃旁邊啦。', 1.15)
      this.missSound()
      return false
    }
    this.knock('砰！人車分離，先坐穩啦！')
    return true
  }

  /** 世界座標線段與騎士／單車碰撞時回 true，並觸發非血腥跌落。 */
  hit(from: THREE.Vector3, to: THREE.Vector3): boolean {
    if (this.phase !== 'riding') return false
    const rider = this.localToWorld(this.model.riderHitCenter)
    const bike = this.localToWorld(this.model.bikeHitCenter)
    if (!this.segmentHitsSphere(from, to, rider, BODY_RADIUS) && !this.segmentHitsSphere(from, to, bike, BIKE_RADIUS)) return false
    this.knock('啪！車籃晃一下，人先下車！')
    return true
  }

  get stats(): BikeEventStats {
    const view = this.explorer.viewState()
    return {
      phase: this.phase,
      visible: this.root.visible,
      spawnCount: this.spawnCount,
      hitCount: this.hitCount,
      missCount: this.missCount,
      knockdowns: this.knockdowns,
      nearbySeconds: this.nearbySeconds,
      cooldown: this.cooldown,
      distanceToPlayer: distance2(view, { x: this.root.position.x, z: this.root.position.z }),
      position: this.root.position.clone(),
      stage: new THREE.Vector3(STAGE.x, groundHeight(STAGE.x, STAGE.z), STAGE.z),
      lastFeedback: this.lastFeedback,
    }
  }

  private ride(dt: number): void {
    const run = Math.min(this.elapsed * RIDER_SPEED, this.start.distanceTo(this.target))
    const t = this.start.distanceTo(this.target) > 0 ? run / this.start.distanceTo(this.target) : 1
    this.root.position.lerpVectors(this.start, this.target, t)
    this.root.position.y = groundHeight(this.root.position.x, this.root.position.z)
    this.root.rotation.y = this.heading
    this.model.setPose('ride', this.elapsed, dt)
  }

  private knock(message: string): void {
    this.phase = 'knocked'
    this.elapsed = 0
    this.knockSide = this.spawnSerial % 2 ? 1 : -1
    this.hitCount++
    this.knockdowns++
    this.feedback(message, 2.1)
    this.hitSound()
  }

  private resetToDormant(cooldown: number): void {
    this.phase = 'dormant'
    this.elapsed = 0
    this.model.setPose('recover', 0, 0, 1, this.knockSide)
    this.cooldown = Math.max(this.cooldown, cooldown + Math.random()*6)
    this.root.visible = false
    this.nearbySeconds = 0
  }

  private localToWorld(local: THREE.Vector3): THREE.Vector3 {
    this.worldCenter.copy(local).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.root.rotation.y).add(this.root.position)
    return this.worldCenter.clone()
  }

  private segmentHitsSphere(from: THREE.Vector3, to: THREE.Vector3, center: THREE.Vector3, radius: number): boolean {
    this.segment.copy(to).sub(from)
    const length2 = this.segment.lengthSq()
    if (length2 < 1e-8) return from.distanceToSquared(center) <= radius * radius
    const t = THREE.MathUtils.clamp(center.clone().sub(from).dot(this.segment) / length2, 0, 1)
    const closest = from.clone().addScaledVector(this.segment, t)
    return closest.distanceToSquared(center) <= radius * radius
  }

  private feedback(text: string, seconds: number): void {
    this.lastFeedback = text
    this.feedbackTimer = seconds
    this.ui.hidden = false
    this.ui.textContent = text
  }

  private bell(): void {
    if (typeof window !== 'undefined') sfx.ding()
  }

  private hitSound(): void {
    if (typeof window !== 'undefined') {
      sfx.punchHit(0.9)
      sfx.clang()
    }
  }

  private missSound(): void {
    if (typeof window !== 'undefined') sfx.punchMiss()
  }

  private random(n: number): number {
    const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453
    return x - Math.floor(x)
  }
}

export type { BikePose }
