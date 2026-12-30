import { accessStep, type Blocker, type IndoorWalk, type Landing } from './accessWalk'
import type { CampusSeat } from './campusSeats'
import { inWest, westStep } from './westWalk'
import { worldRails } from './railCollision'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { DESTINATION, START, groundHeight, inStairZone, walkHeight, type Vec2 } from './data'
import type { Landmark } from './landmarks'
import { resolveMove, type Obstacle } from './geometry'

export type Mode = 'walk' | 'overview' | 'tour'

const EYE = 1.65
/** 樓梯高差判定的身體周圍取樣點（公尺） */
const STEP_SAMPLES: [number, number][] = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]
const WALK_SPEED = 4.5
const RUN_SPEED = 10
/** 跳躍：重力略大於真實值（手感較俐落），腳底最高離地約 1 m，滯空約 0.6 秒 */
const GRAVITY = 22
const JUMP_H = 1.0
const JUMP_V = Math.sqrt(2 * GRAVITY * JUMP_H)
/** 鏡頭與頭頂頂板（雨棚、陽傘、候車亭、室內天花板）至少保持的距離 */
const HEAD_ROOM = 0.22
/** 空中可「踩上」比腳底高多少的樓梯／平台（著地後鏡頭再平滑補上） */
const AIR_STEP = 0.35
/** 平地上腳下突然低於此值（例如從長椅、花台走下來）就改為自由落下 */
const DROP_FALL = 0.3
/** 可以站上去的低矮物件頂高上限（長椅、小花盒）；更高的紅龍柱、高花盒只能跳過不能站 */
const PERCH_MAX_H = 0.8
/** 站在物件上時腳掌可超出碰撞圓的距離 */
const PERCH_PAD = 0.12
const UP = new THREE.Vector3(0, 1, 0)

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
}

interface Fly {
  fromPos: THREE.Vector3
  fromTarget: THREE.Vector3
  toPos: THREE.Vector3
  toTarget: THREE.Vector3
  t: number
  dur: number
}

export interface ExplorerEvents {
  modeChange: (mode: Mode) => void
  arrive: () => void
}

/** 進入電影導覽前的操作狀態（退出導覽時原樣還原） */
export interface ExplorerSnapshot {
  mode: Mode
  pos: Vec2
  yaw: number
  pitch: number
  floorY: number
  camPos: THREE.Vector3
  target: THREE.Vector3
  fov: number
}

export class Explorer {
  readonly camera: THREE.PerspectiveCamera
  readonly orbit: OrbitControls
  mode: Mode = 'walk'
  pos: Vec2 = { ...START.pos }
  yaw = START.yaw
  pitch = 0.04
  /** 偏好減少動態效果 */
  reducedMotion = false
  /** 鎖定時停用移動與滑鼠環顧（保留給簡報過場等擴充使用） */
  locked = false
  /** 鏡頭特效：dy 眼高偏移、roll 側傾、shake 晃動強度、kick 俯仰衝擊（弧度）、fov 視角衝擊（度） */
  readonly camFx = { dy: 0, roll: 0, shake: 0, kick: 0, fov: 0 }
  private fovBase = 0
  /** 移動過濾器：可逐步限制移動範圍（保留給擴充使用） */
  moveFilter: ((from: Vec2, to: Vec2) => Vec2) | null = null
  npcFilter?: (from: Vec2, to: Vec2, floor: number) => Vec2
  private chair?: CampusSeat
  private sitAmount = 0
  private rising = false
  private sitTurn = 0
  get seated() { return !!this.chair && !this.rising }
  // 保留腳下合法的站立點，起身時不需要從椅子或牆內解碰撞。
  sit(chair: CampusSeat) {
    if (this.air || this.locked || this.mode !== 'walk' || this.chair) return false
    this.chair = chair
    this.rising = false
    this.sitTurn = Math.atan2(Math.sin(chair.yaw - this.yaw), Math.cos(chair.yaw - this.yaw))
    this.vel.x = this.vel.z = 0
    this.jumpQueued = false
    this.touchMove = { x: 0, y: 0 }
    this.keys.clear()
    this.pitch = -0.1
    return true
  }
  stand() { this.rising = true }
  knockBack(angle: number) {
    if (this.chair || this.locked || this.mode !== 'walk' || this.room) return
    // 讓既有的行走摩擦、欄杆及建築碰撞處理衝量，不直接傳送玩家。
    this.vel.x = Math.sin(angle) * 10
    this.vel.z = Math.cos(angle) * 10
    if (!this.reducedMotion) this.camFx.kick = 0.09
  }
  room?: IndoorWalk
  accessBlocked?: Blocker
  private eyeY = groundHeight(START.pos.x, START.pos.z) + EYE
  /** 目前站立高度（樓梯／天橋分層用） */
  private floorY = groundHeight(START.pos.x, START.pos.z)
  private keys = new Set<string>()
  /** 跳躍狀態：air 空中、feetY 空中腳底絕對高度、vy 垂直速度 */
  private air = false
  private feetY = 0
  private vy = 0
  /** 起跳後經過的最低步行層高度：樓梯區不可藉跳躍越過平台邊往下掉超過 0.75 m */
  private jumpBase = 0
  /** 站在長椅、花台等低矮物件頂上時，比步行層高出的高度 */
  private perch = 0
  private jumpQueued = false
  /** 使用者是否正以 Tab 鍵盤導覽介面（是的話，按鈕上的空白鍵保留給按鈕） */
  private kbdNav = false
  /** 著地時鏡頭微微下沉 */
  private landDip = 0
  /** 起跳時收集的附近頂板候選網格（頭頂碰撞用） */
  private ceilCands: THREE.Object3D[] = []
  private ceilAt: Vec2 = { x: Infinity, z: Infinity }
  private readonly rc = new THREE.Raycaster()
  private readonly origin = new THREE.Vector3()
  /** 低矮物件所在步行面高度快取（以障礙物位置為鍵，位置不同時重算） */
  private readonly baseCache = new WeakMap<Obstacle, { x: number; z: number; y: number }>()
  private touchMove = { x: 0, y: 0 }
  private vel = { x: 0, z: 0 }
  private dragging = false
  private fly: Fly | null = null
  private arrived = false
  private readonly avatar: THREE.Group

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly scene: THREE.Scene,
    private readonly obstacles: Obstacle[],
    private readonly events: ExplorerEvents,
  ) {
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2600)
    this.camera.rotation.order = 'YXZ'
    this.orbit = new OrbitControls(this.camera, canvas)
    this.orbit.enabled = false
    this.orbit.enableDamping = true
    this.orbit.maxPolarAngle = Math.PI * 0.46
    this.orbit.minDistance = 30
    this.orbit.maxDistance = 1000
    this.orbit.screenSpacePanning = false

    this.avatar = new THREE.Group()
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 2.2, 4, 10), new THREE.MeshLambertMaterial({ color: 0xa3122b }))
    body.position.y = 2.2
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 10), new THREE.MeshLambertMaterial({ color: 0xf2d2bd }))
    head.position.y = 4.6
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(1.2, 3, 3), new THREE.MeshBasicMaterial({ color: 0xd6336c }))
    arrow.rotation.x = -Math.PI / 2
    arrow.position.set(0, 0.4, -3)
    this.avatar.add(body, head, arrow)
    this.avatar.visible = false
    scene.add(this.avatar)

    window.addEventListener('pointerdown', () => (this.kbdNav = false), true)
    window.addEventListener('keydown', e => {
      const el = e.target as HTMLElement | null
      if (el?.matches?.('input, textarea, select, [contenteditable]')) return
      if (e.code === 'Tab') this.kbdNav = true
      if (e.defaultPrevented) return // 劇情對話已先處理空白鍵與數字鍵
      if (e.code === 'Space') {
        // 用 Tab 鍵盤導覽選到的按鈕保留空白鍵按下按鈕的行為；滑鼠／觸控點過的按鈕則改為跳躍並移開焦點
        if (this.kbdNav && el?.matches?.('button, a, [role="button"]')) return
        if (this.mode === 'overview') return
        // 電影導覽中：鏡頭由導覽控制，空白鍵不做事（避免捲動頁面）
        if (this.mode === 'tour') {
          if (!el?.matches?.('button, a, [role="button"]')) e.preventDefault()
          return
        }
        e.preventDefault()
        if (el?.matches?.('button, a, [role="button"]')) el.blur()
        if (!e.repeat) this.jump()
        return
      }
      this.keys.add(e.code)
      if (MOVE_KEYS[e.code]) e.preventDefault()
    })
    window.addEventListener('keyup', e => this.keys.delete(e.code))
    window.addEventListener('blur', () => this.keys.clear())

    canvas.addEventListener('pointerdown', e => {
      if (this.mode !== 'walk' || e.pointerType === 'touch' || this.locked) return
      this.dragging = true
      canvas.requestPointerLock?.()?.catch?.(() => undefined)
    })
    window.addEventListener('pointerup', () => (this.dragging = false))
    window.addEventListener('mousemove', e => {
      if (this.mode !== 'walk') return
      const locked = document.pointerLockElement === canvas
      if (!locked && !this.dragging) return
      // 指標鎖定剛開始或游標被重新置中時，瀏覽器偶爾送出一次異常大的位移（約半個視窗），
      // 直接略過，避免視角突然甩向天空
      const spike = Math.max(window.innerWidth, window.innerHeight) * 0.3
      if (Math.abs(e.movementX) > spike || Math.abs(e.movementY) > spike) return
      this.addLook(e.movementX * 0.0024, e.movementY * 0.0024)
    })
    this.applyWalkCamera()
  }

  get isLocked(): boolean {
    return document.pointerLockElement === this.canvas
  }

  addLook(dx: number, dy: number): void {
    if (this.locked || this.mode === 'tour') return
    this.yaw -= dx
    this.pitch = Math.max(-1.25, Math.min(1.25, this.pitch - dy))
  }

  /** 跳躍（空白鍵／手機「跳」按鈕）。俯瞰與電影導覽中不作用；已在空中則忽略。 */
  jump(): boolean {
    if (this.locked || this.mode !== 'walk') return false
    if (this.chair) { this.stand(); return true }
    if (this.air || this.room) return false
    this.jumpQueued = true
    return true
  }

  /** 是否在空中（測試與擴充用） */
  get airborne(): boolean {
    return this.air
  }

  setTouchMove(x: number, y: number): void {
    this.touchMove = { x, y }
  }

  releaseControls(): void {
    this.keys.clear()
    this.dragging = this.jumpQueued = false
    this.setTouchMove(0, 0)
    this.vel.x = this.vel.z = 0
    if (this.isLocked) document.exitPointerLock()
  }

  setMode(mode: Mode): void {
    if (mode === this.mode) return
    this.mode = mode
    this.vel = { x: 0, z: 0 }
    this.land(false)
    if (mode === 'overview') {
      if (document.pointerLockElement) document.exitPointerLock()
      this.avatar.visible = true
      this.orbit.enabled = true
      // 總覽：框住前校門到傳播大廈的整個校園
      const target = new THREE.Vector3(-20, 24, -18)
      this.startFly(new THREE.Vector3(target.x - 40, 250, target.z + 215), target, this.camera.position.clone(), this.walkLookTarget())
    } else {
      this.avatar.visible = false
      this.orbit.enabled = false
      this.fly = null
      this.keys.clear()
      this.touchMove = { x: 0, y: 0 }
      // 電影導覽：鏡頭交給 CinemaTour 控制，這裡不移動鏡頭
      if (mode === 'tour') {
        if (document.pointerLockElement) document.exitPointerLock()
      } else this.applyWalkCamera()
    }
    this.events.modeChange(mode)
  }

  /** 記下目前的模式、位置、視角與俯瞰鏡頭（進入電影導覽前呼叫） */
  snapshot(): ExplorerSnapshot {
    return {
      mode: this.mode,
      pos: { ...this.pos },
      yaw: this.yaw,
      pitch: this.pitch,
      floorY: this.floorY,
      // 俯瞰的飛入動畫還沒結束時，記下飛行終點，退出導覽才會回到完整的俯瞰鏡頭
      camPos: (this.fly ? this.fly.toPos : this.camera.position).clone(),
      target: (this.fly ? this.fly.toTarget : this.orbit.target).clone(),
      fov: this.fovBase || this.camera.fov,
    }
  }

  /** 原樣還原 snapshot()：步行回到原位置與視角，俯瞰回到原鏡頭（不播放飛行過場） */
  restore(s: ExplorerSnapshot): void {
    this.mode = s.mode === 'tour' ? 'walk' : s.mode
    this.pos = { ...s.pos }
    this.yaw = s.yaw
    this.pitch = s.pitch
    this.land(false)
    this.vel = { x: 0, z: 0 }
    this.keys.clear()
    this.touchMove = { x: 0, y: 0 }
    this.floorY = walkHeight(s.pos.x, s.pos.z, s.floorY)
    this.eyeY = this.floorY + EYE
    this.camera.up.set(0, 1, 0)
    this.camera.fov = s.fov
    this.fovBase = 0
    this.camera.updateProjectionMatrix()
    this.fly = null
    if (this.mode === 'overview') {
      this.avatar.visible = true
      this.orbit.enabled = true
      this.camera.position.copy(s.camPos)
      this.orbit.target.copy(s.target)
      this.orbit.update()
    } else {
      this.avatar.visible = false
      this.orbit.enabled = false
      this.applyWalkCamera()
    }
    this.events.modeChange(this.mode)
  }

  /** A door or lift has an explicit level: never infer it from a stacked XZ grid. */
  arriveAt(p: Landing, room?: IndoorWalk): void {
    this.room = room
    this.pos = { x: p.x, z: p.z }
    this.yaw = p.yaw
    this.pitch = 0
    this.land(false)
    this.keys.clear()
    this.setTouchMove(0, 0)
    this.vel = { x: 0, z: 0 }
    this.floorY = p.y
    this.eyeY = p.y + EYE
    this.applyWalkCamera()
  }

  teleport(p: Vec2, look?: Vec2): void {
    this.pos = { ...p }
    if (look) this.yaw = Math.atan2(-(look.x - p.x), -(look.z - p.z))
    this.pitch = 0.08
    this.land(false)
    this.floorY = walkHeight(p.x, p.z)
    this.eyeY = this.floorY + EYE
    this.vel = { x: 0, z: 0 }
    if (this.mode === 'overview') this.avatar.position.set(p.x, this.floorY, p.z)
    this.applyWalkCamera()
  }

  /** 移到 p（保留視角與模式） */
  placeAt(p: Vec2): void {
    this.pos = { ...p }
    this.land(false)
    this.floorY = walkHeight(p.x, p.z, this.floorY)
    this.vel = { x: 0, z: 0 }
    this.applyWalkCamera(0.016)
  }

  goToLandmark(l: Landmark): void {
    if (this.mode === 'overview') {
      const y = groundHeight(l.at.x, l.at.z)
      const target = new THREE.Vector3(l.at.x, y + 6, l.at.z)
      const off = this.camera.position.clone().sub(this.orbit.target).setLength(Math.max(80, l.labelHeight * 3))
      off.y = Math.max(off.y, 45)
      this.startFly(target.clone().add(off), target)
      this.pos = { ...l.spot }
      this.yaw = Math.atan2(-(l.look.x - l.spot.x), -(l.look.z - l.spot.z))
      return
    }
    if (this.mode !== 'walk') this.setMode('walk')
    this.teleport(l.spot, l.look)
  }

  resetToStart(): void {
    this.arrived = false
    if (this.mode !== 'walk') this.setMode('walk')
    this.teleport(START.pos, START.look)
  }

  update(dt: number): void {
    if (this.mode === 'walk') this.updateWalk(dt)
    else if (this.mode === 'overview') this.updateOverview(dt)
    // tour：鏡頭由電影導覽（CinemaTour）直接控制
  }

  private updateWalk(dt: number): void {
    let mx = this.locked ? 0 : this.touchMove.x
    let my = this.locked ? 0 : this.touchMove.y
    if (!this.locked) {
      for (const k of this.keys) {
        const v = MOVE_KEYS[k]
        if (v) {
          mx += v[0]
          my += v[1]
        }
      }
    }
    const len = Math.hypot(mx, my)
    if (this.chair && len > 0.14) this.stand()
    if (this.chair && this.seated) {
      this.applyWalkCamera(dt)
      return
    }
    if (len > 1) {
      mx /= len
      my /= len
    }
    const run = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Math.hypot(this.touchMove.x, this.touchMove.y) > 0.95
    const speed = run ? RUN_SPEED : WALK_SPEED
    const fx = -Math.sin(this.yaw)
    const fz = -Math.cos(this.yaw)
    const rx = Math.cos(this.yaw)
    const rz = -Math.sin(this.yaw)
    const tx = (fx * my + rx * mx) * speed
    const tz = (fz * my + rz * mx) * speed
    // 空中仍可微調方向，但轉向較慢（保留起跳時的衝量）
    const k = 1 - Math.exp(-dt * (this.air ? 5 : 12))
    this.vel.x += (tx - this.vel.x) * k
    this.vel.z += (tz - this.vel.z) * k
    if (this.jumpQueued) {
      this.jumpQueued = false
      if (!this.air && !this.locked) this.takeOff(JUMP_V)
    }
    if (Math.abs(this.vel.x) + Math.abs(this.vel.z) > 0.001) {
      const to = { x: this.pos.x + this.vel.x * dt, z: this.pos.z + this.vel.z * dt }
      if (this.room) {
        this.pos = accessStep(this.pos, to, this.floorY, this.room.blocked, this.room)
      } else {
        const rails = worldRails.get(this.obstacles)
        // Use the support level, not the jumping camera. Validate again after other
        // colliders and stair constraints have changed the path of this frame.
        const target = rails?.move(this.pos, to, this.floorY) ?? to
        let next = resolveMove(this.pos, target, 0.9, this.obstacles, this.skipLow, this.floorY)
        if (inWest(next.x,next.z,this.floorY) || inWest(this.pos.x,this.pos.z,this.floorY)) next = westStep(this.pos,next,this.floorY)
        if (this.moveFilter) next = this.moveFilter(this.pos, next)
        if (inStairZone(next.x, next.z) || inStairZone(this.pos.x, this.pos.z)) next = this.stepLimit(this.pos, next)
        next = rails?.move(this.pos, next, this.floorY, false) ?? next
        if (this.accessBlocked) next = accessStep(this.pos, next, this.floorY, this.accessBlocked)
        this.pos = this.npcFilter?.(this.pos, next, this.floorY) ?? next
      }
    }
    if (!this.room) this.updateVertical(dt)
    this.applyWalkCamera(dt)
    this.checkArrival()
  }

  /** 目前腳底的絕對高度 */
  private get feet(): number {
    return this.air ? this.feetY : this.floorY + this.perch
  }

  /** 腳底已高過低矮物件頂面時，碰撞略過它（可以跳過去或站在上面走） */
  private readonly skipLow = (o: Obstacle): boolean => this.feet >= this.lowBase(o) + (o.h ?? Infinity) - 0.02

  private lowBase(o: Obstacle): number {
    const c = this.baseCache.get(o)
    if (c && c.x === o.x && c.z === o.z) return c.y
    const y = walkHeight(o.x, o.z, this.floorY)
    this.baseCache.set(o, { x: o.x, z: o.z, y })
    return y
  }

  /** p 正下方、頂面不高於 limit、可站立的低矮物件中最高的頂面；沒有則回傳 -Infinity */
  private lowTopUnder(p: Vec2, limit: number): number {
    let best = -Infinity
    for (const o of this.obstacles) {
      if (o.h === undefined || o.h > PERCH_MAX_H) continue
      const rr = o.r + PERCH_PAD
      const dx = p.x - o.x
      const dz = p.z - o.z
      if (Math.abs(dx) > rr || Math.abs(dz) > rr || dx * dx + dz * dz > rr * rr) continue
      const top = this.lowBase(o) + o.h
      if (top <= limit + 0.05 && top > best) best = top
    }
    return best
  }

  private takeOff(v: number): void {
    this.air = true
    // 由目前鏡頭位置起跳，避免上下坡時鏡頭平滑的落差造成跳動
    this.feetY = Math.max(this.eyeY - EYE, this.floorY + this.perch - 0.3)
    this.vy = v
    this.jumpBase = this.floorY
    this.collectCeil()
  }

  /** 結束空中狀態。dip：著地時鏡頭下沉 */
  private land(dip: boolean): void {
    if (dip && !this.reducedMotion) this.landDip = Math.min(0.14, Math.max(0, -this.vy) * 0.018)
    if (!dip) {
      this.chair = undefined
      this.sitAmount = 0
      this.perch = 0
      this.landDip = 0
    }
    this.air = false
    this.vy = 0
    this.jumpQueued = false
  }

  /** 垂直方向：著地時偵測腳下變低（自由落下）；空中時套用重力、頭頂碰撞與著地 */
  private updateVertical(dt: number): void {
    if (!this.air) {
      const walkY = walkHeight(this.pos.x, this.pos.z, this.floorY)
      const standing = this.floorY + this.perch
      const support = Math.max(walkY, this.lowTopUnder(this.pos, standing))
      if (support < standing - DROP_FALL) {
        // 從長椅、花台等走下來：改為自由落下
        this.air = true
        this.feetY = standing
        this.vy = 0
        this.jumpBase = this.floorY
        this.perch = 0
        this.collectCeil()
      } else {
        this.floorY = walkY
        this.perch = Math.max(0, support - walkY)
        return
      }
    }
    // 等加速度精確積分：跳躍高度與幀率無關
    this.feetY += this.vy * dt - 0.5 * GRAVITY * dt * dt
    this.vy -= GRAVITY * dt
    if (this.vy > 0) {
      const ceil = this.ceilingAbove()
      if (ceil !== null && this.feetY + EYE + HEAD_ROOM > ceil) {
        // 撞到頭頂的雨棚／天花板：停止上升，開始下落
        this.feetY = Math.max(ceil - HEAD_ROOM - EYE, this.floorY)
        this.vy = 0
      }
    }
    const walkY = walkHeight(this.pos.x, this.pos.z, this.feetY)
    this.floorY = walkY
    this.jumpBase = Math.min(this.jumpBase, walkY)
    const support = Math.max(walkY, this.lowTopUnder(this.pos, this.feetY))
    if (this.feetY <= support) {
      this.perch = Math.max(0, support - walkY)
      // 鏡頭由目前位置平滑補到站立高度（踩上略高的台階時不會瞬跳）
      this.eyeY = Math.min(this.feetY, support) + EYE
      this.land(true)
    }
  }

  /** 收集起跳點附近可能在頭頂的網格（排除地形、天空與樹冠等 Instanced 物件） */
  private collectCeil(): void {
    const { x, z } = this.pos
    const feet = this.feet
    const out: THREE.Object3D[] = []
    const sph = new THREE.Sphere()
    this.scene.traverse(o => {
      const m = o as THREE.Mesh
      if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !m.geometry) return
      const g = m.geometry
      if (!g.boundingSphere) g.computeBoundingSphere()
      if (!g.boundingSphere) return
      sph.copy(g.boundingSphere).applyMatrix4(m.matrixWorld)
      if (sph.radius > 300) return
      if (Math.hypot(sph.center.x - x, sph.center.z - z) > sph.radius + 12) return
      if (sph.center.y - sph.radius > feet + 4 || sph.center.y + sph.radius < feet + 1) return
      const n = g.index ? g.index.count : (g.attributes.position?.count ?? 0)
      if (n > 300000) return
      for (let a: THREE.Object3D | null = m; a; a = a.parent) if (!a.visible) return
      out.push(m)
    })
    this.ceilCands = out
    this.ceilAt = { x, z }
  }

  /** 頭頂第一個頂板的高度（由眼高下方 0.3 m 往上找，避免把腳邊台階當成頂板）；沒有則 null */
  private ceilingAbove(): number | null {
    if (Math.hypot(this.pos.x - this.ceilAt.x, this.pos.z - this.ceilAt.z) > 8) this.collectCeil()
    if (!this.ceilCands.length) return null
    this.origin.set(this.pos.x, this.feetY + EYE - 0.3, this.pos.z)
    this.rc.set(this.origin, UP)
    this.rc.near = 0
    this.rc.far = JUMP_H + HEAD_ROOM + 0.8
    const hit = this.rc.intersectObjects(this.ceilCands, false)[0]
    return hit ? hit.point.y : null
  }

  /**
   * 大禮堂樓梯一帶：不可一步跨上／掉下超過 0.75 m 的高差（平台邊緣、樓梯側面、天橋兩側、樓梯下方實心量體）。
   * 以身體周圍 0.45 m 取樣，避免鏡頭貼進牆面；若目前位置本身就不合法（例如剛傳送），放行以免卡死。
   * 跳躍中改用腳底高度判斷：可跳上 1 m 多的台階／平台，但不能藉跳躍越過平台邊、天橋兩側往下掉。
   */
  private stepLimit(from: Vec2, to: Vec2): Vec2 {
    const cur = this.floorY
    const air = this.air
    const feet = this.feetY
    const base = this.jumpBase
    const ok = (p: Vec2) => {
      for (const [ox, oz] of STEP_SAMPLES) {
        if (air) {
          // 空中：可落到比腳底略高（AIR_STEP）以內的面；但不可越過平台邊往下掉超過 0.75 m
          const h = walkHeight(p.x + ox, p.z + oz, feet)
          if (h > feet + AIR_STEP || h < base - 0.75) return false
        } else if (Math.abs(walkHeight(p.x + ox, p.z + oz, cur) - cur) > 0.75) return false
      }
      return true
    }
    if (!ok(from)) return to
    if (ok(to)) return to
    const sx = { x: to.x, z: from.z }
    if (ok(sx)) return sx
    const sz = { x: from.x, z: to.z }
    if (ok(sz)) return sz
    return from
  }

  private updateOverview(dt: number): void {
    if (this.fly) {
      this.fly.t = Math.min(1, this.fly.t + dt / this.fly.dur)
      const e = this.reducedMotion ? 1 : 1 - Math.pow(1 - this.fly.t, 3)
      this.camera.position.lerpVectors(this.fly.fromPos, this.fly.toPos, e)
      this.orbit.target.lerpVectors(this.fly.fromTarget, this.fly.toTarget, e)
      if (this.fly.t >= 1) this.fly = null
    }
    this.orbit.update()
    this.avatar.position.set(this.pos.x, walkHeight(this.pos.x, this.pos.z, this.floorY), this.pos.z)
    this.avatar.rotation.y = this.yaw
    const d = this.camera.position.distanceTo(this.orbit.target)
    this.avatar.scale.setScalar(Math.max(1, d / 100))
  }

  private startFly(toPos: THREE.Vector3, toTarget: THREE.Vector3, fromPos = this.camera.position.clone(), fromTarget = this.orbit.target.clone()): void {
    this.fly = { fromPos, fromTarget, toPos, toTarget, t: 0, dur: 1.3 }
  }

  private walkLookTarget(): THREE.Vector3 {
    const dir = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'))
    return this.camera.position.clone().add(dir.multiplyScalar(30))
  }

  private applyWalkCamera(dt = 1): void {
    if (this.air) {
      this.eyeY = this.feetY + EYE
    } else {
      this.floorY = this.room
        ? this.room.surface(this.pos.x, this.pos.z, this.floorY) ?? this.floorY
        : walkHeight(this.pos.x, this.pos.z, this.floorY)
      const target = this.floorY + this.perch + EYE
      this.eyeY += (target - this.eyeY) * (1 - Math.exp(-dt * 10))
    }
    this.landDip *= Math.exp(-dt * 9)
    if (this.landDip < 0.002) this.landDip = 0
    this.camera.position.set(this.pos.x, this.eyeY + this.camFx.dy - this.landDip, this.pos.z)
    if (this.chair) {
      const ease = (x: number) => x*x*(3-2*x)
      const before = ease(this.sitAmount)
      const step = this.reducedMotion ? 1 : dt * (this.rising ? 4 : 2.4)
      this.sitAmount = THREE.MathUtils.clamp(this.sitAmount + (this.rising ? -step : step), 0, 1)
      const f = ease(this.sitAmount)
      if (!this.rising) this.yaw += this.sitTurn * (f - before)
      const p = this.camera.position, c = this.chair
      p.x += (c.x - p.x) * f
      p.y += (c.y + 0.77 - p.y) * f
      p.z += (c.z - p.z) * f
      if (this.rising && f === 0) this.chair = undefined
    }
    const sh = this.reducedMotion ? 0 : this.camFx.shake
    const jx = sh ? (Math.random() - 0.5) * sh : 0
    const jy = sh ? (Math.random() - 0.5) * sh : 0
    const kick = this.reducedMotion ? 0 : this.camFx.kick
    this.camera.rotation.set(this.pitch + jx + kick, this.yaw + jy, this.camFx.roll, 'YXZ')
    // 視角衝擊：暫時縮小 FOV（拉近），結束後還原原本的值（不覆寫其他工具設定的 FOV）
    const fk = this.reducedMotion ? 0 : this.camFx.fov
    if (fk !== 0) {
      if (!this.fovBase) this.fovBase = this.camera.fov
      this.camera.fov = this.fovBase + fk
      this.camera.updateProjectionMatrix()
    } else if (this.fovBase) {
      this.camera.fov = this.fovBase
      this.fovBase = 0
      this.camera.updateProjectionMatrix()
    }
  }

  private checkArrival(): void {
    if (this.arrived) return
    if (Math.hypot(this.pos.x - DESTINATION.x, this.pos.z - DESTINATION.z) < 9) {
      this.arrived = true
      this.events.arrive()
    }
  }

  /** 測試用：腳底高度、步行層高度與是否在空中 */
  debugState(): { feet: number; floor: number; perch: number; air: boolean; vy: number } {
    return { feet: this.feet, floor: this.floorY, perch: this.perch, air: this.air, vy: this.vy }
  }

  /** 供小地圖使用：目前視角中心與方向 */
  viewState(): { x: number; z: number; yaw: number } {
    if (this.mode === 'overview') {
      return { x: this.pos.x, z: this.pos.z, yaw: this.yaw }
    }
    return { x: this.pos.x, z: this.pos.z, yaw: this.yaw }
  }
}
