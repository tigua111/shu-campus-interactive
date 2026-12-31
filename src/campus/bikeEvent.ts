import * as THREE from 'three'
import type { Explorer } from './explorer'
import { bearing, deltaAngle } from './crowdNav'
import { groundHeight, STAGE } from './data'
import { sfx } from './sfx'
import { bikeGround, bikePoint, nearBikeRoute, outsideDistance, RIDE_LENGTH, SIDE_GATE } from './bikeRoute'
import { prepareBikeGate, slideBikeGate } from './bikeGate'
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
  readonly metres: number
  readonly gateOpen: number
  readonly position: THREE.Vector3
  readonly stage: THREE.Vector3
  readonly lastFeedback: string
}

/**
 * 八風舞台真實對位：研究筆記以 DJI_0052_059 的白色衛星碟（約 85, 5）及
 * DJI_0037_012／060 的八風舞台實景校核；現有 OSM/正射錨點為 (87.72, 7.15)。
 * 舞台開口由 audPlaza.ts 指向學校廣場 (65, -28)，車道沿開口外側繞行。
 */
export const BAFANG_STAGE_SURVEY = Object.freeze({
  stage: Object.freeze({ x: STAGE.x, z: STAGE.z, y: groundHeight(STAGE.x, STAGE.z) }),
  /** 實拍對位點：DJI_0052_059 白色舞台／衛星碟中心附近。 */
  photoPoint: Object.freeze({ x: 85, z: 5, y: groundHeight(85, 5) }),
  photoFrames: ['DJI_0052_059', 'DJI_0037_012', 'DJI_0037_060'] as const,
})

const ENCOUNTER_DELAY = 0.3
const AXLE = .73 * .86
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

/** One continuous trip from Shewo to the auditorium side gate. */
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
  private readonly door?: THREE.Object3D
  private gateOpen = 0
  private metres = 0
  private cruise = 0
  private announced = false
  private readonly rear = new THREE.Vector3()
  private readonly front = new THREE.Vector3()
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
    this.door = prepareBikeGate(scene)
    slideBikeGate(this.door, 0)
  }

  /** Even when a player is waiting by the stage, start in front of Shewo. */
  spawn(): boolean {
    if (this.phase !== 'dormant' || this.cooldown > 0) return false
    this.cruise = 4.75 + this.random(++this.spawnSerial) * .65
    this.announced = false
    this.metres = this.elapsed = 0
    this.phase = 'riding'
    this.root.visible = true
    this.spawnCount++
    this.ride(0)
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

    if (this.phase === 'dormant') {
      this.root.visible = false
      if (paused) return
      this.cooldown = Math.max(0, this.cooldown - step)
      if (nearBikeRoute(player.x,player.z)) this.nearbySeconds += step
      else this.nearbySeconds = 0
      if (this.cooldown <= 0 && this.nearbySeconds >= ENCOUNTER_DELAY) this.spawn()
      return
    }

    this.root.visible = true
    if (paused) return

    this.elapsed += step
    if (this.phase === 'riding') {
      this.ride(step)
      if (!this.announced && distance2(this.root.position, STAGE) < 16 && distance2(player, this.root.position) < 22) {
        this.announced = true
        this.feedback('叮鈴！舞台前有位單車騎士經過。', 1.6)
        this.bell()
      }
      if (this.metres >= RIDE_LENGTH) this.resetToDormant(RESPAWN_COOLDOWN)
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
      metres: this.metres,
      gateOpen: this.gateOpen,
      position: this.root.position.clone(),
      stage: new THREE.Vector3(STAGE.x, groundHeight(STAGE.x, STAGE.z), STAGE.z),
      lastFeedback: this.lastFeedback,
    }
  }

  private ride(dt: number): void {
    const p = this.root.position
    const stage = distance2(p, STAGE)
    const gate = distance2(p, SIDE_GATE)
    const turn = Math.hypot(p.x - 97, p.z - 18.5)
    const speed = Math.min(this.cruise, 3.1 + Math.max(0,stage-13)*.22,
      2.6 + turn*.35, 1.7 + Math.max(0,gate-2.6)*.55)
    this.metres = Math.min(RIDE_LENGTH, this.metres + speed*dt)
    bikePoint(this.metres,p)
    const a = bikePoint(this.metres - AXLE, this.rear)
    const b = bikePoint(this.metres + AXLE, this.front)
    a.y = bikeGround(a.x,a.z); b.y = bikeGround(b.x,b.z)
    p.y = (a.y+b.y)*.5
    const yaw = bearing(a,b)
    const slope = -Math.atan2(b.y-a.y, distance2(a,b))
    const bend = deltaAngle(bearing(p,b) - bearing(a,p))
    const lean = this.metres > AXLE && this.metres < RIDE_LENGTH-AXLE ? THREE.MathUtils.clamp(-bend*.38,-.13,.13) : 0
    this.root.rotation.set(slope, yaw, lean, 'YXZ')
    this.model.setPose('ride', this.metres, dt)

    // Open before the turn and hold until the back wheel clears the wall.
    const nearDoor = p.x>109 && p.z>17 && distance2(p,SIDE_GATE)<5.5
    const open = nearDoor && outsideDistance(p.x,p.z)<2.15
    const next = THREE.MathUtils.clamp(this.gateOpen+(open ? 1 : -1)*dt*1.35,0,1)
    if (next !== this.gateOpen) {
      this.gateOpen = next
      slideBikeGate(this.door, THREE.MathUtils.smoothstep(next,0,1))
    }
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
    this.gateOpen = 0
    slideBikeGate(this.door, 0)
    this.elapsed = 0
    this.model.setPose('recover', 0, 0, 1, this.knockSide)
    this.cooldown = Math.max(this.cooldown, cooldown + Math.random()*6)
    this.root.visible = false
    this.nearbySeconds = 0
  }

  private localToWorld(local: THREE.Vector3): THREE.Vector3 {
    this.worldCenter.copy(local).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position)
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
