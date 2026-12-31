import '../styles/interaction.css'
import { campusSeats, type CampusSeat } from './campusSeats'
import { actionText } from './actionText'
import { FistView } from './fistView'
import { unlockAudio, sfx } from './sfx'
import { HIT_FEEL, chargeAmount, crossedHitFrame, strikePlan } from './hitFeel'
import { floorAt } from './westWalk'
import { TourCast } from './tourCast'
import { CrowdVoice } from './crowdVoice'
import { TaskBodies, type TaskHooks } from './taskBodies'
import { inWest } from './westWalk'
import { wardrobeMaterials } from './crowdSurface'
import * as THREE from 'three'
import { frameLocal, GATE_UF } from './data'
import { pathAt } from './geometry'
import { makeCrowdActor, PLAYER_EYE_HEIGHT, type CampusRole } from './crowdActor'
import { CrowdSim, STEP, type Walker, type Witness } from './crowdSim'
import { makeDirector, makeBlackSuit } from './directorCrew'
import { DIRECTOR_ID, SUIT_COUNT } from './campusDisputes'
import { RailEffects } from './railEffects'
import { cutLabel } from './backGateBreak'
import { disputeText } from './disputeLines'
import { bearing, deltaAngle, dist } from './crowdNav'
import { campusText } from './crowdLines'
import type { CampusWorld } from './world'
import type { Explorer } from './explorer'
import type { Story } from './story'

const roleKeys = { student: 'roleStudent', teacher: 'roleTeacher', runner: 'roleRunner', filmer: 'roleFilmer' } as const
const roleName = (role: CampusRole) => campusText(roleKeys[role])
const lerp = THREE.MathUtils.lerp
const SHADOW_EPSILON = 0.006
const SPEECH_GAP = 0.075
// 步行面不含視覺鋪面。對應校門框、隧道與步道實際的 lift；坐姿和跑道已單獨定位。
function pavementLift(w: Walker) {
  if (w.rail) return .05 // addPlazaPaving 的廣場鋪磚
  if (w.seated || w.role === 'runner' || inWest(w.pos.x,w.pos.z)) return 0
  if (w.pos.x < -174) {
    const { x, z } = frameLocal(GATE_UF, w.pos.x, w.pos.z)
    if (z < 0) return z < -10.5 ? 0.09 : z < -7.4 && Math.abs(x) < 3.4 ? 0.16 : 0.145
    if (z < 73 && Math.abs(x) < 2.6) return 0.05
  }
  const p = pathAt(w.pos)
  if (p?.id === 'ramp-2') return 0.17
  if (p?.kind === 'road') return 0.08
  if (p?.kind === 'steps') return 0.14
  return p?.kind === 'footway' || p?.kind === 'covered' ? 0.12 : 0.105
}
// 同類型的零件共用一個 draw call。骨架只控制矩陣，不把整棵骨架掛到 scene。
class CrowdRenderer {
  readonly group = new THREE.Group()
  readonly extras: THREE.Group[] = []
  private readonly shapes = new Map<THREE.BufferGeometry, THREE.InstancedMesh>()
  private readonly actors = new Map<number, Pick<ReturnType<typeof makeCrowdActor>, 'root' | 'animate'>>()
  private readonly material = wardrobeMaterials()
  private readonly shadow: THREE.InstancedMesh
  private readonly matrix = new THREE.Matrix4()
  private readonly bounds = new THREE.Box3()
  private readonly speechPoint = new THREE.Vector3()
  // 依骨架零件而非 instance 索引追蹤：行人依距離重新排序時也不會產生跨人殘影。
  private previous = new WeakMap<THREE.Mesh, { matrix: THREE.Matrix4; frame: number }>()
  private drawId = 0
  private railFX?: RailEffects
  private embers = new Map<number, THREE.Object3D>()
  snip(w: Walker, time: number, yaw: number) {
    const tip = this.embers.get(w.id)
    if (tip) this.railFX?.cut(tip, time, w.y + pavementLift(w), yaw)
  }
  constructor(private readonly limit: number) {
    this.group.name = 'campus-pedestrians'
    const circle = new THREE.CircleGeometry(0.29, 12)
    circle.rotateX(-Math.PI / 2)
    circle.scale(1, 1, 0.72)
    this.shadow = new THREE.InstancedMesh(
      circle,
      new THREE.MeshBasicMaterial({ color: 0x332637, transparent: true, opacity: 0.21, depthWrite: false }),
      limit + 16,
    )
    this.shadow.frustumCulled = false
    this.shadow.count = 0
    this.group.add(this.shadow)
  }
  private collect = (o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh)) return
    let mesh = this.shapes.get(o.geometry)
    if (!mesh) {
      mesh = new THREE.InstancedMesh(o.geometry, this.material(o.geometry), (this.limit + 16) * 4)
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = mesh.receiveShadow = true
      const last = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.array.length), 16)
      mesh.geometry.setAttribute('previousPose', last.setUsage(THREE.DynamicDrawUsage))
      this.shapes.set(o.geometry, mesh)
      this.group.add(mesh)
    }
    let last = this.previous.get(o)
    if (!last) {
      last = { matrix: new THREE.Matrix4(), frame: -1 }
      this.previous.set(o, last)
    }
    const attr = o.geometry.getAttribute('previousPose') as THREE.InstancedBufferAttribute
    const pose = last.frame === this.drawId - 1 ? last.matrix : o.matrixWorld
    pose.toArray(attr.array, mesh.count * 16)
    last.matrix.copy(o.matrixWorld)
    last.frame = this.drawId
    mesh.setMatrixAt(mesh.count, o.matrixWorld)
    mesh.setColorAt(mesh.count, o.material.color)
    mesh.count++
  }
  speechAnchor(id: number) {
    const actor = this.actors.get(id)
    if (!actor) return null
    this.bounds.setFromObject(actor.root)
    this.speechPoint.set(actor.root.position.x, this.bounds.max.y + SPEECH_GAP, actor.root.position.z)
    return this.speechPoint
  }
  draw(people: Walker[], time: number, dt: number, f: number, viewer?: Witness) {
    this.railFX?.begin(time)
    this.drawId++
    for (const m of this.shapes.values()) m.count = 0
    this.shadow.count = 0
    for (const w of people) {
      let actor = this.actors.get(w.id)
      if (!actor) {
        const index = w.id - DIRECTOR_ID - 1
        actor = w.id === DIRECTOR_ID ? makeDirector() : index >= 0 && index < SUIT_COUNT ? makeBlackSuit(index) : makeCrowdActor(w.id, w.role, w.rail?.variation)
        this.actors.set(w.id, actor)
        for (let i = 0; i < 5; i++) actor.animate(w.pose, time, w.speed, w.distance, w.gaze, 0.1, w.gestureProgress)
      }
      const x = lerp(w.prevX, w.pos.x, f),
        z = lerp(w.prevZ, w.pos.z, f),
        y = lerp(w.prevY, w.y, f)
      const lift = pavementLift(w)
      const groundY = y + lift
      actor.root.position.set(x, groundY + actor.root.userData.profile.groundOffset, z)
      actor.root.rotation.y = lerp(w.prevYaw, w.yaw, f)
      actor.animate(w.pose, time, w.speed, lerp(w.prevDistance, w.distance, f), w.gaze, dt, w.gestureProgress)
      actor.root.updateMatrixWorld(true)
      actor.root.traverseVisible(this.collect)
      if (w.pose === 'smoke' && viewer && dist(viewer, w.pos) < 17) {
        let tip = this.embers.get(w.id)
        if (!tip) {
          tip = actor.root.getObjectByName('rail-ember')!
          this.embers.set(w.id, tip)
        }
        this.railFX ??= new RailEffects(this.group)
        this.railFX.trail(w.id, tip, time)
      }
      this.matrix.makeTranslation(x, groundY + SHADOW_EPSILON, z)
      this.shadow.setMatrixAt(this.shadow.count++, this.matrix)
    }
    for (const actor of this.extras) {
      if (!actor.visible) continue
      actor.updateMatrixWorld(true)
      actor.traverseVisible(this.collect)
      const { x, y, z } = actor.position
      this.matrix.makeTranslation(x, y - actor.userData.profile.groundOffset + 0.018, z)
      this.shadow.setMatrixAt(this.shadow.count++, this.matrix)
    }
    for (const m of this.shapes.values()) {
      m.visible = m.count > 0
      m.instanceMatrix.needsUpdate = true
      m.geometry.getAttribute('previousPose').needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    this.railFX?.finish()
    this.shadow.instanceMatrix.needsUpdate = true
  }
}

export class CampusCrowd {
  readonly sim: CrowdSim
  readonly seats: CampusSeat[]
  private readonly punch = document.createElement('button')
  private readonly chair = document.createElement('button')
  private readonly impact = document.createElement('div')
  private readonly fists: FistView
  private seat?: CampusSeat
  private progress = -1
  private charging = false
  private mouseCharging = false
  private chargeTime = 0
  private attackDuration: number = HIT_FEEL.quickDurationSeconds
  private hitAt: number = HIT_FEEL.quickHitAt
  private hitStop = 0
  private recoil = 0
  private hitResolved = false
  private left = true
  private flash = 0
  private flashDuration = 0.38
  private impactKind: 'hit' | 'hurt' | null = null
  private lastHit: number | null = null
  private readonly graphics: CrowdRenderer
  private readonly prompt = document.createElement('button')
  private readonly bubble = document.createElement('div')
  private readonly speaker = document.createElement('b')
  private readonly line = document.createElement('span')
  private readonly projected = new THREE.Vector3()
  private readonly maxPeople: number
  private readonly viewer: Witness = { x: 0, z: 0, y: 0, yaw: 0 }
  private focus: Walker | null = null
  private available = false
  private remainder = 0
  private carHits = 0
  private readonly carPos = new THREE.Vector3()
  private talking: Walker | null = null
  private readonly voice = new CrowdVoice()
  setVoiceEnabled(on: boolean) { this.voice.enable(on) }
  readonly tasks: TaskBodies
  private readonly flinches = new Map<THREE.Group,number>()
  private taskActor(root: THREE.Group, hooks: TaskHooks = {}) {
    this.tasks.register(() => {
      if (!root.visible) return
      const {x,y,z} = root.position
      return {x, y:y-(root.userData.profile?.groundOffset ?? 0), z}
    }, {hit:()=>this.flinches.set(root,this.sim.time), ...hooks})
  }
  addActor(root: THREE.Group, hooks?: TaskHooks) {
    this.graphics.extras.push(root)
    this.taskActor(root,hooks)
  }
  setClerk(root: THREE.Group) { this.addActor(root) }
  punchBike?: () => boolean
  usingItem?: () => boolean
  get swinging() { return this.progress >= 0 }
  hitItem(from: THREE.Vector3, to: THREE.Vector3) {
    const body = this.tasks.hitItem(from,to)
    if (body) {
      this.lastHit=body.id
      this.showImpact('hit',.18); this.vibrate(16); sfx.punchHit(.85)
      return true
    }
    const dx = to.x - from.x, dz = to.z - from.z
    const length2 = Math.max(1e-8, dx*dx + dz*dz)
    for (const w of this.visible) {
      const t = THREE.MathUtils.clamp(((w.pos.x-from.x)*dx + (w.pos.z-from.z)*dz) / length2, 0, 1)
      const height = lerp(from.y,to.y,t) - w.y - pavementLift(w)
      if (height < 0.05 || height > (w.seated ? 1.32 : 1.87)) continue
      if (Math.hypot(w.pos.x-from.x-dx*t, w.pos.z-from.z-dz*t) > .41) continue
      this.sim.hitByItem(w,this.viewer)
      this.lastHit=w.id
      this.showImpact('hit',.18); this.vibrate(16); sfx.punchHit(.85)
      return true
    }
    return false
  }
  private readonly visible: Walker[] = []
  private gateView = false
  constructor(
    private readonly world: CampusWorld,
    private readonly explorer: Explorer,
    private readonly story: Story,
    canvas: HTMLCanvasElement,
    ui: HTMLElement,
    coarse: boolean,
    private readonly blocked: () => boolean,
  ) {
    this.sim = new CrowdSim(world.obstacles)
    this.tasks = new TaskBodies(this.sim.pavement,this.sim.people)
    this.sim.externalBodies = this.tasks.active
    for (const watcher of world.storyProps.protest?.watchers ?? []) this.taskActor(watcher.root,{radius:.31})
    this.seats = campusSeats(world.scene)
    this.fists = new FistView(world.scene)
    explorer.npcFilter = (from, to, floor) => story.blocking || this.blocked() || explorer.locked ? to :
      this.tasks.constrain(from, this.sim.constrain(from, to, floor, !story.equipped), floor)
    this.sim.onImpact = (angle) => {
      explorer.knockBack(angle)
      sfx.thud()
      this.showImpact('hurt', 0.38)
      this.vibrate(18)
    }
    this.maxPeople = coarse ? 16 : 26
    this.graphics = new CrowdRenderer(this.maxPeople)
    this.graphics.group.visible = false
    world.scene.add(this.graphics.group)
    const button = (
      el: HTMLButtonElement,
      name: string,
      code: string,
      label: string,
      use: () => boolean,
      press?: { hint: string; start: () => boolean; end: () => boolean },
    ) => {
      el.type = 'button'
      el.className = name + (coarse ? ' npc-touch' : '')
      el.hidden = true
      if (!coarse) {
        const key = document.createElement('kbd')
        key.textContent = press?.hint ?? code
        el.append(key)
      }
      el.append(label)
      let pointerId: number | null = null
      let keyPressed = false
      const endPress = () => {
        if (!press) return false
        const ended = press.end()
        pointerId = null
        keyPressed = false
        return ended
      }
      el.addEventListener('pointerdown', e => {
        e.preventDefault()
        e.stopPropagation()
        if (e.button !== 0) return
        if (!press) { use(); return }
        if (press.start()) {
          pointerId = e.pointerId
          el.setPointerCapture?.(e.pointerId)
        }
      })
      el.addEventListener('pointerup', e => {
        if (press && pointerId === e.pointerId) endPress()
      })
      el.addEventListener('pointercancel', e => {
        if (press && pointerId === e.pointerId) {
          pointerId = null
          this.cancelSwing()
        }
      })
      window.addEventListener('pointerup', e => {
        if (press && pointerId === e.pointerId) endPress()
      })
      el.addEventListener('click', e => {
        if (e.detail !== 0) return
        if (!press) { use(); return }
        if (press.start()) press.end()
      })
      window.addEventListener('keydown', e => {
        if (e.code !== 'Key' + code || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
        if ((e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')) return
        const acted = press ? press.start() : use()
        if (acted) {
          keyPressed = !!press
          e.preventDefault()
        }
      })
      window.addEventListener('keyup', e => {
        if (press && e.code === 'Key' + code && keyPressed) {
          endPress()
          e.preventDefault()
        }
      })
      ui.append(el)
    }
    button(this.prompt, 'npc-greet', 'E', campusText('greet'), () => this.greet())
    button(this.punch, 'npc-hit', 'J', actionText.hit, () => this.swing(), {
      hint: actionText.leftMouse,
      start: () => this.beginSwing(),
      end: () => this.releaseSwing(),
    })
    // 只從 3D 畫布起拳。專車互動先處理同一個 pointerdown，拿錘子時 canAct 會擋下出拳。
    canvas.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || e.defaultPrevented || e.ctrlKey || e.metaKey) return
      if (this.beginSwing()) this.mouseCharging = true
    })
    // mouseup 在其他滑鼠按鍵仍按住時也會送達，且不依賴游標是否鎖在畫布上。
    window.addEventListener('mouseup', e => {
      if (e.button !== 0 || !this.mouseCharging) return
      if (this.canAct() && !explorer.seated && !explorer.room) this.releaseSwing()
      else this.cancelSwing()
    })
    window.addEventListener('pointercancel', e => {
      if (e.pointerType === 'mouse' && this.mouseCharging) this.cancelSwing()
    })
    document.addEventListener('pointerlockchange', () => {
      if (this.mouseCharging && !explorer.isLocked) this.cancelSwing()
    })
    button(this.chair, 'npc-chair', 'C', actionText.sit, () => this.toggleSeat())
    this.impact.hidden = true
    this.impact.className = 'npc-impact'
    this.impact.setAttribute('aria-hidden', 'true')
    this.bubble.className = 'npc-speech'
    this.bubble.hidden = true
    this.bubble.setAttribute('role', 'status')
    this.bubble.append(this.speaker, this.line)
    ui.append(this.bubble, this.impact)
    window.addEventListener('blur', () => {
      if (this.charging) this.cancelSwing()
    })
  }
  private canAct() {
    const e = this.explorer
    return e.mode === 'walk' && !e.locked && !this.blocked() && !this.story.blocking && !this.story.equipped
  }
  private swing() {
    if (!this.beginSwing()) return false
    return this.releaseSwing()
  }
  private beginSwing() {
    if (!this.available || this.usingItem?.() || !this.canAct() || this.explorer.seated || this.explorer.room || this.progress >= 0) return false
    unlockAudio()
    this.progress = 0
    this.charging = true
    this.chargeTime = 0
    this.hitStop = 0
    this.recoil = 0
    this.hitResolved = false
    this.left = !this.left
    this.lastHit = null
    return true
  }
  private releaseSwing() {
    if (!this.charging) return false
    const plan = strikePlan(this.chargeTime)
    this.mouseCharging = false
    this.charging = false
    this.attackDuration = plan.duration
    this.hitAt = plan.hitAt
    sfx.whoosh(plan.charged)
    return true
  }
  private cancelSwing() {
    this.progress = -1
    this.mouseCharging = false
    this.charging = false
    this.chargeTime = 0
    this.hitStop = 0
    this.recoil = 0
    this.hitResolved = false
    this.punch.classList.remove('charge', 'swing')
    this.punch.style.removeProperty('--npc-charge-angle')
  }
  private showImpact(kind: 'hit' | 'hurt', duration: number) {
    this.impactKind = kind
    this.flashDuration = duration
    if (this.explorer.reducedMotion) {
      this.flash = 0
      this.impactKind = null
      return
    }
    this.flash = duration
  }
  private vibrate(duration: number) {
    if (this.explorer.reducedMotion || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
    try { navigator.vibrate(duration) } catch { /* vibration is optional */ }
  }
  private nearbySeat() {
    const e = this.explorer, p = e.pos, y = e.debugState().floor
    if (e.airborne || e.seated || this.progress >= 0 || e.pitch > 0.42) return
    let best = Infinity, found: CampusSeat | undefined
    for (const s of this.seats) {
      if (Math.abs(s.x - p.x) > 2.25 || Math.abs(s.z - p.z) > 2.25 || s.y - y < 0.05 || s.y - y > 1.08) continue
      const d = dist(p, s), a = Math.abs(deltaAngle(bearing(p, s) - e.yaw - Math.PI))
      if (d > 2.25 || a > 0.88 || d + a*1.4 >= best) continue
      if (this.sim.people.some(w => Math.abs(w.y - y) < 1 && dist(w.pos, s) < 0.68)) continue
      // 只查到椅緣；椅面本身是不可走的碰撞物。分層地面要帶入當前樓層。
      let blocked = false
      for (let l = 0.16; l < d - 0.54; l += 0.16) {
        const x = p.x + (s.x - p.x) * l/d, z = p.z + (s.z - p.z) * l/d
        if (e.room ? e.room.blocked(x,z,y,0.04) || e.room.surface(x,z,y) === undefined :
          inWest(x,z,y) && Math.abs((floorAt(x,z,y) ?? Infinity) - y) > 0.68) { blocked = true; break }
      }
      if (blocked) continue
      const f = Math.max(0, 1 - 0.42 / Math.max(0.01,d))
      const edge = { x: p.x + (s.x - p.x)*f, z: p.z + (s.z - p.z)*f }
      if (!e.room && !inWest(p.x,p.z,y) && !this.sim.pavement.reachable(p, edge, y)) continue
      const rails = this.sim.pavement.rails
      if (!e.room && rails && dist(rails.move(p, edge, y, false), edge) > 0.01) continue
      found = s
      best = d + a*1.4
    }
    return found
  }
  private toggleSeat() {
    if (!this.canAct()) return false
    if (this.explorer.seated) { this.explorer.stand(); return true }
    const s = this.nearbySeat()
    if (!s || !this.explorer.sit(s)) return false
    this.available = false
    this.prompt.hidden = this.punch.hidden = true
    return true
  }
  private actions(dt: number) {
    const e = this.explorer
    const canSit = this.canAct()
    this.seat = canSit ? this.nearbySeat() : undefined
    this.chair.hidden = !canSit || (!this.seat && !e.seated)
    const label = e.seated ? actionText.stand : actionText.sit
    if (this.chair.lastChild!.textContent !== label) this.chair.lastChild!.textContent = label
    this.punch.hidden = !this.available || !!this.usingItem?.()
    if (!this.available) {
      this.cancelSwing()
      this.flash = 0
      this.impactKind = null
    }
    this.impact.hidden = this.flash <= 0 || this.explorer.reducedMotion
    this.impact.classList.toggle('hit-confirm', this.impactKind === 'hit' && this.flash > 0)
    this.impact.classList.toggle('hurt', this.impactKind === 'hurt' && this.flash > 0)
    if (this.flash > 0) {
      this.impact.style.opacity = String(this.flash / Math.max(0.001, this.flashDuration))
      this.flash -= dt
      if (this.flash <= 0) this.impactKind = null
    }
    if (this.progress >= 0) {
      if (this.charging) {
        this.chargeTime = Math.min(HIT_FEEL.fullChargeSeconds, this.chargeTime + Math.max(0, dt))
      } else if (this.hitStop > 0) {
        this.hitStop = Math.max(0, this.hitStop - Math.max(0, dt))
      } else {
        const previous = this.progress
        this.progress += dt / this.attackDuration
        if (!this.hitResolved && crossedHitFrame(previous, this.progress, this.hitAt)) {
          this.hitResolved = true
          const charged = this.attackDuration === HIT_FEEL.chargedDurationSeconds
          const target = this.punchBike?.() ? { id: -1 } :
            Math.abs(e.pitch) < 0.95 ? (this.tasks.strike(this.viewer) ?? this.sim.strike(this.viewer, charged)) : undefined
          if (target) {
            this.lastHit = target.id
            this.showImpact('hit', 0.12)
            this.progress = this.hitAt
            this.hitStop = this.explorer.reducedMotion ? 0 : HIT_FEEL.hitStopSeconds
            this.recoil = this.explorer.reducedMotion ? 0 : 1
            sfx.punchHit(charged ? 1.1 : 1)
            this.vibrate(charged ? 20 : 12)
          } else {
            sfx.punchMiss()
          }
        }
        if (this.progress >= 1) this.progress = -1
      }
    }
    if (!this.charging && !this.hitStop) this.recoil = Math.max(0, this.recoil - Math.max(0, dt) / HIT_FEEL.recoilSeconds)
    const charge = this.progress >= 0 ? chargeAmount(this.chargeTime) : 0
    this.punch.classList.toggle('charge', this.charging)
    this.punch.classList.toggle('swing', this.progress >= 0)
    if (this.charging) this.punch.style.setProperty('--npc-charge-angle', `${charge * 360}deg`)
    else this.punch.style.removeProperty('--npc-charge-angle')
    this.fists.update(e.camera, this.progress, this.left, charge, this.hitAt, this.hitStop ? 0 : this.recoil)
  }
  private greet() {
    if (
      !this.available || this.explorer.seated || !!this.explorer.room || this.progress >= 0 ||
      this.blocked() ||
      this.story.blocking ||
      this.story.equipped ||
      this.explorer.mode !== 'walk' ||
      !this.focus
    )
      return false
    if (this.focus.pose === 'smoke') {
      if (this.prompt.hidden || this.explorer.airborne || this.usingItem?.() || !this.sim.cutCigarette(this.focus, this.viewer)) return false
      this.graphics.snip(this.focus, this.sim.time + this.remainder, this.explorer.yaw)
      unlockAudio()
      sfx.snip()
    } else if (!this.sim.greet(this.focus, this.viewer)) return false
    this.talking = this.focus
    this.prompt.hidden = true
    return true
  }
  private speech(w: Walker | null) {
    if (!w || !w.text) {
      this.bubble.hidden = true
      return
    }
    const anchor = this.graphics.speechAnchor(w.id)
    if (!anchor) {
      this.bubble.hidden = true
      return
    }
    const p = this.projected.copy(anchor).project(this.explorer.camera)
    if (p.z > 1 || p.z < -1 || Math.abs(p.x) > 1.05 || p.y < -1.03) {
      this.bubble.hidden = true
      return
    }
    const x = (0.5 + 0.5 * p.x) * innerWidth,
      y = (0.5 - 0.5 * p.y) * innerHeight
    this.bubble.hidden = false
    this.bubble.classList.toggle('upset', !!w.conflict || this.sim.disputes.canMediate(w))
    const name = w.id === DIRECTOR_ID ? disputeText.director : this.sim.disputes.isCrew(w) ? disputeText.suit : roleName(w.role)
    if (this.speaker.textContent !== name) this.speaker.textContent = name
    if (this.line.textContent !== w.text) this.line.textContent = w.text
    // 對話太近時仍留在可讀範圍，手機不讓氣泡超出畫面。
    const half = this.bubble.offsetWidth / 2 + 8
    this.bubble.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`
    this.bubble.style.top = `${Math.max(this.bubble.offsetHeight + Math.min(95, innerHeight * 0.2), y)}px`
  }
  private cast?: TourCast
  private previousTourTime = -1
  tour(t: number) {
    this.voice.stop()
    this.prompt.hidden = this.bubble.hidden = true
    this.available = false
    this.cancelSwing()
    this.flash = 0
    this.impactKind = null
    const students = (this.cast ??= new TourCast()).sample(t)
    this.graphics.group.visible = students.length !== 0
    if (!students.length) return
    const dt = t - this.previousTourTime
    this.previousTourTime = t
    this.graphics.draw(students, t, dt > 0 && dt < 0.1 ? dt : 1 / 24, 1)
  }
  update(dt: number, walking: boolean, paused: boolean) {
    const active = walking && !this.story.blocking && !paused
    this.graphics.group.visible = walking
    this.available = active && !this.blocked() && !this.story.equipped && !this.explorer.seated && !this.explorer.locked
    if (!active) this.actions(0)
    // 盤查時模擬暫停。僅在切入對話時重畫一次，剔除正好停在鏡頭與警衛之間的行人。
    const guard = this.world.storyProps.guard?.obstacle
    const talkingAtGate = walking && this.story.gate !== 'idle'
    if (talkingAtGate && !this.gateView && guard) {
      const p = this.explorer.pos, dx = guard.x - p.x, dz = guard.z - p.z
      const visible = this.visible.filter(w => {
        const x = w.pos.x - p.x, z = w.pos.z - p.z
        const t = (x * dx + z * dz) / Math.max(0.01, dx * dx + dz * dz)
        return t < 0 || t > 1 || Math.hypot(x - dx * t, z - dz * t) > 0.6
      })
      this.graphics.draw(visible, this.sim.time + this.remainder, 0, this.remainder / STEP)
    }
    this.gateView = talkingAtGate
    if (!active) {
      this.voice.stop()
      this.prompt.hidden = this.bubble.hidden = true
      this.focus = null
      return
    }
    const { pos, yaw, camera } = this.explorer,
      v = this.viewer
    v.x = pos.x
    v.z = pos.z
    v.y = this.explorer.debugState().floor
    v.yaw = yaw + Math.PI
    this.tasks.sync(v)
    for (const [root,at] of this.flinches) {
      const progress=Math.min(1,(this.sim.time-at)/.52)
      root.rotation.z=progress===1 ? 0 : Math.sin(progress*Math.PI)*.16
      if(progress===1) this.flinches.delete(root)
    }
    const car = this.world.storyProps.car?.audi
    if (car && car.hits !== this.carHits) {
      this.carHits = car.hits
      car.root.getWorldPosition(this.carPos)
      this.sim.startle(this.carPos)
    }
    this.remainder += Math.min(0.1, dt)
    while (this.remainder >= STEP) {
      this.sim.tick(v, this.available)
      this.remainder -= STEP
    }
    this.actions(dt)
    camera.updateMatrixWorld()
    const people = this.visible
    people.length = 0
    let best = Infinity,
      sayScore = Infinity,
      saying: Walker | null = null
    this.focus = null
    const halfAngle = Math.atan(camera.aspect * Math.tan((camera.fov * Math.PI) / 360))
    for (const w of this.sim.people) {
      const d = dist(v, w.pos)
      if (d > (this.maxPeople < 20 ? 33 : 54) || d < 0.36) continue
      const a = Math.abs(deltaAngle(bearing(v, w.pos) - v.yaw))
      if (a > (this.maxPeople < 20 ? halfAngle + 0.2 : Math.PI * 0.63) && d > 2.8) continue
      people.push(w)
      if (d > 13 || Math.abs(v.y - w.y) > 2.8) continue
      const score = d + 3 * a
      const involved = this.sim.disputes.involved(w)
      const canHelp = involved && this.sim.disputes.canMediate(w)
      const smoking = w.pose === 'smoke'
      const focusScore = score - (canHelp ? 3 : smoking ? 1.25 : 0)
      if (
        this.available && (!involved || canHelp) &&
        d < 3.5 && Math.abs(v.y - w.y) < 0.92 &&
        a < Math.min(0.68, halfAngle * 0.94) &&
        Math.abs(camera.position.y - w.y - PLAYER_EYE_HEIGHT) < 1.4 &&
        focusScore < best &&
        !(w.rail && w.conflict?.counter) &&
        (smoking ? !this.explorer.airborne && !this.usingItem?.() && this.sim.canCut(w, v) : this.sim.pavement.reachable(v, w.pos, v.y))
      ) {
        this.focus = w
        best = focusScore
      }
      if (w.text && a < halfAngle + 0.025) {
        const priority = score - (w.conflict ? 48 : w.replyUntil > this.sim.time ? 40 : involved ? 24 : w === this.talking ? 6 : 0)
        if (priority < sayScore && this.sim.pavement.sight(v, w.pos)) {
          saying = w
          sayScore = priority
        }
      }
    }
    people.sort((a, b) => dist(a.pos, v) - dist(b.pos, v))
    if (people.length > this.maxPeople) people.length = this.maxPeople
    this.graphics.draw(people, this.sim.time + this.remainder, dt, this.remainder / STEP, v)
    const label = this.focus?.pose === 'smoke' ? cutLabel : this.focus?.conflict ? actionText.sorry : this.focus && this.sim.disputes.canMediate(this.focus) ? disputeText.mediate : campusText('greet')
    if (this.prompt.lastChild!.textContent !== label) this.prompt.lastChild!.textContent = label
    this.prompt.hidden = !this.focus || this.progress >= 0 || this.focus.replyUntil > this.sim.time || this.focus.reactUntil > this.sim.time
    if (this.seat && !this.prompt.hidden) {
      if (this.focus?.conflict || this.explorer.pitch > -0.35) this.chair.hidden = true
      else this.prompt.hidden = true
    }
    this.talking = saying && people.includes(saying) ? saying : null
    this.speech(this.talking)
    const speaker = this.bubble.hidden ? null : this.talking
    this.voice.update(speaker, speaker ? dist(v, speaker.pos) : Infinity, this.sim.time)
  }
  debug() {
    return {
      count: this.sim.people.length,
      taskBodies: this.tasks.active.length,
      visible: this.visible.map((w) => w.id),
      focus: this.focus?.id ?? null,
      seatCount: this.seats.length,
      seat: this.seat?.label ?? null,
      seated: this.explorer.seated,
      punch: this.progress,
      lastHit: this.lastHit,
      hurt: this.impactKind === 'hurt' && this.flash > 0,
      chats: this.sim.chats,
      time: this.sim.time,
    }
  }
}
