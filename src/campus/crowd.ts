import { TourCast } from './tourCast'
import { inWest } from './westWalk'
import { wardrobeMaterials } from './crowdSurface'
import * as THREE from 'three'
import { frameLocal, GATE_UF } from './data'
import { pathAt } from './geometry'
import { makeCrowdActor, PLAYER_EYE_HEIGHT, type CampusRole } from './crowdActor'
import { CrowdSim, STEP, type Walker, type Witness } from './crowdSim'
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
  private readonly shapes = new Map<THREE.BufferGeometry, THREE.InstancedMesh>()
  private readonly actors = new Map<number, ReturnType<typeof makeCrowdActor>>()
  private readonly material = wardrobeMaterials()
  private readonly shadow: THREE.InstancedMesh
  private readonly matrix = new THREE.Matrix4()
  private readonly bounds = new THREE.Box3()
  private readonly speechPoint = new THREE.Vector3()
  // 依骨架零件而非 instance 索引追蹤：行人依距離重新排序時也不會產生跨人殘影。
  private previous = new WeakMap<THREE.Mesh, { matrix: THREE.Matrix4; frame: number }>()
  private drawId = 0
  constructor(private readonly limit: number) {
    this.group.name = 'campus-pedestrians'
    const circle = new THREE.CircleGeometry(0.29, 12)
    circle.rotateX(-Math.PI / 2)
    circle.scale(1, 1, 0.72)
    this.shadow = new THREE.InstancedMesh(
      circle,
      new THREE.MeshBasicMaterial({ color: 0x332637, transparent: true, opacity: 0.21, depthWrite: false }),
      limit,
    )
    this.shadow.frustumCulled = false
    this.shadow.count = 0
    this.group.add(this.shadow)
  }
  private collect = (o: THREE.Object3D) => {
    if (!(o instanceof THREE.Mesh)) return
    let mesh = this.shapes.get(o.geometry)
    if (!mesh) {
      mesh = new THREE.InstancedMesh(o.geometry, this.material(o.geometry), this.limit * 4)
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
  draw(people: Walker[], time: number, dt: number, f: number) {
    this.drawId++
    for (const m of this.shapes.values()) m.count = 0
    this.shadow.count = 0
    for (const w of people) {
      let actor = this.actors.get(w.id)
      if (!actor) {
        actor = makeCrowdActor(w.id, w.role)
        this.actors.set(w.id, actor)
        for (let i = 0; i < 5; i++) actor.animate(w.pose, time, w.speed, w.distance, w.gaze, 0.1)
      }
      const x = lerp(w.prevX, w.pos.x, f),
        z = lerp(w.prevZ, w.pos.z, f),
        y = lerp(w.prevY, w.y, f)
      const lift = pavementLift(w)
      const groundY = y + lift
      actor.root.position.set(x, groundY + actor.root.userData.profile.groundOffset, z)
      actor.root.rotation.y = lerp(w.prevYaw, w.yaw, f)
      actor.animate(w.pose, time, w.speed, lerp(w.prevDistance, w.distance, f), w.gaze, dt)
      actor.root.updateMatrixWorld(true)
      actor.root.traverseVisible(this.collect)
      this.matrix.makeTranslation(x, groundY + SHADOW_EPSILON, z)
      this.shadow.setMatrixAt(this.shadow.count++, this.matrix)
    }
    for (const m of this.shapes.values()) {
      m.visible = m.count > 0
      m.instanceMatrix.needsUpdate = true
      m.geometry.getAttribute('previousPose').needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }
    this.shadow.instanceMatrix.needsUpdate = true
  }
}

export class CampusCrowd {
  readonly sim: CrowdSim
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
  private readonly visible: Walker[] = []
  private gateView = false
  constructor(
    private readonly world: CampusWorld,
    private readonly explorer: Explorer,
    private readonly story: Story,
    ui: HTMLElement,
    coarse: boolean,
    private readonly blocked: () => boolean,
  ) {
    this.sim = new CrowdSim(world.obstacles)
    this.maxPeople = coarse ? 13 : 21
    this.graphics = new CrowdRenderer(this.maxPeople)
    this.graphics.group.visible = false
    world.scene.add(this.graphics.group)
    this.prompt.type = 'button'
    this.prompt.hidden = true
    this.prompt.className = 'npc-greet'
    if (!coarse) {
      const kbd = document.createElement('kbd')
      kbd.textContent = 'E'
      this.prompt.append(kbd)
    }
    this.prompt.append(campusText('greet'))
    this.bubble.className = 'npc-speech'
    this.bubble.hidden = true
    this.bubble.setAttribute('role', 'status')
    this.bubble.append(this.speaker, this.line)
    ui.append(this.bubble, this.prompt)
    this.prompt.addEventListener('click', () => this.greet())
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyE' || e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || !this.available) return
      if ((e.target as Element)?.closest?.('input,textarea,select,[contenteditable]')) return
      if (this.greet()) e.preventDefault()
    })
  }
  private greet() {
    if (
      !this.available ||
      this.blocked() ||
      this.story.blocking ||
      this.story.equipped ||
      this.explorer.mode !== 'walk' ||
      !this.focus
    )
      return false
    if (!this.sim.greet(this.focus, this.viewer)) return false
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
    const name = roleName(w.role)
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
    this.prompt.hidden = this.bubble.hidden = true
    this.available = false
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
    this.available = active && !this.story.equipped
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
    const car = this.world.storyProps.car?.audi
    if (car && car.hits !== this.carHits) {
      this.carHits = car.hits
      car.root.getWorldPosition(this.carPos)
      this.sim.startle(this.carPos)
    }
    this.remainder += Math.min(0.1, dt)
    while (this.remainder >= STEP) {
      this.sim.tick(v)
      this.remainder -= STEP
    }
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
      if (
        this.available &&
        d < 3.5 &&
        a < Math.min(0.68, halfAngle * 0.94) &&
        Math.abs(camera.position.y - w.y - PLAYER_EYE_HEIGHT) < 1.4 &&
        score < best &&
        this.sim.pavement.sight(v, w.pos)
      ) {
        this.focus = w
        best = score
      }
      if (w.text && a < halfAngle + 0.025) {
        const priority = score - (w.replyUntil > this.sim.time ? 40 : w === this.talking ? 6 : 0)
        if (priority < sayScore && this.sim.pavement.sight(v, w.pos)) {
          saying = w
          sayScore = priority
        }
      }
    }
    people.sort((a, b) => dist(a.pos, v) - dist(b.pos, v))
    if (people.length > this.maxPeople) people.length = this.maxPeople
    this.graphics.draw(people, this.sim.time + this.remainder, dt, this.remainder / STEP)
    this.prompt.hidden = !this.focus || this.focus.replyUntil > this.sim.time || this.focus.reactUntil > this.sim.time
    this.talking = saying && people.includes(saying) ? saying : null
    this.speech(this.talking)
  }
  debug() {
    return {
      count: this.sim.people.length,
      visible: this.visible.map((w) => w.id),
      focus: this.focus?.id ?? null,
      chats: this.sim.chats,
      time: this.sim.time,
    }
  }
}
