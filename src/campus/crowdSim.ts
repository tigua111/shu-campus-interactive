import { RAIL_SPOTS, cutLines, type RailSpot } from './backGateBreak'
import { arcadeSeat } from './campusSeats'
import { actionText as line } from './actionText'
import { CROWD_BODY_RADIUS, firstCircleHit, resolveCircleMotion } from './crowdCollision'
import { GATE_UF, frameToWorld, TRACK, groundHeight, walkHeight, type Vec2 } from './data'
import type { Obstacle } from './geometry'
import type { CampusRole, CampusPose } from './crowdActor'
import { campusChat, campusItemHit, campusReply, campusText, type CampusIdentity } from './crowdLines'
import { campusMoment, type CampusMomentScript } from './campusMoments'
import { CampusDisputes, DIRECTOR_ID, SUIT_COUNT } from './campusDisputes'
import { bearing, deltaAngle, dist, nearestStop, Pavement, route, stops, trackPath, zone, type Stop } from './crowdNav'

// 每列是一群人的日常目的地，不是要依序播放的一段動畫。起始地、腳程、停留與交談各自不同。
const groups: [number, Stop[], CampusRole?][] = [
  [6, ['news', 'friends', 'world', 'wait']],
  [7, ['entry', 'poster', 'exit', 'dorm', 'wait']],
  [5, ['friends', 'bend', 'slope', 'admin', 'exit']],
  [5, ['exit', 'dorm', 'steps', 'parking']],
  [5, ['parking', 'forum', 'books', 'library', 'west']],
  [3, ['admin', 'books', 'forum'], 'teacher'],
  [5, ['library', 'talk', 'lecture', 'west']],
  [5, ['forum', 'studio', 'east', 'talk']],
  [3, ['talk', 'lecture', 'tent', 'studio'], 'filmer'],
  [6, ['r', 'tent', 'court', 'lift', 's']],
  [5, ['lift', 'arch', 's', 'r', 'studio']],
  [3, ['lecture', 'court', 's', 'east'], 'teacher'],
  [8, ['square', 'garden', 'back', 'club', 'stage']],
  [4, ['hall', 'club', 'arch', 'garden'], 'teacher'],
  [3, ['stage', 'back', 'square', 'hall'], 'filmer'],
  [5, ['hall', 'bridge', 'north', 'tennis']],
  [5, ['bleachers', 'track', 'sports', 'north']],
  [4, ['sports', 'lab', 'media', 'class']],
  [3, ['lab', 'class', 'sports'], 'filmer'],
  [5, ['fountain', 'bench', 'management', 'cafe', 'lawn']],
  [3, ['entry', 'poster', 'bend', 'admin', 'class']],
  [3, ['parking', 'books', 'library', 'forum', 'west']],
  [3, ['stage', 'club', 'hall', 'bridge', 'tennis'], 'filmer'],
  [3, ['fountain', 'bench', 'management', 'cafe', 'lawn']],
]
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi))
const turn = (a: number, b: number, step: number) => a + clamp(deltaAngle(b - a), -step, step)
const trackY = groundHeight(TRACK.x, TRACK.z) + 0.16
const identityForRole = (role: CampusRole): CampusIdentity => (role === 'teacher' ? 'teacher' : 'student')
export interface Witness extends Vec2 {
  y: number
  yaw: number
}
interface Chat {
  first: Walker
  second: Walker
  start: number
  lines: readonly [string, string]
}
type MomentPhase = 'approach' | 'talk' | 'leave'
interface MomentState {
  readonly script: CampusMomentScript
  readonly first: Walker
  readonly second: Walker
  phase: MomentPhase
  phaseAt: number
}
const BODY = 0.74, LEVEL = 0.92
const PLAYER_RADIUS = BODY - CROWD_BODY_RADIUS
type MovingBody = { readonly pos: Vec2; readonly y: number; readonly radius: number }
interface Conflict {
  start: number
  away: number
  push: number
  counter: boolean
  swing: number
  struck: boolean
  severe: boolean
  event: boolean
}
export class Walker {
  rail?: RailSpot
  smokeAfter = 0
  conflict: Conflict | null = null
  gestureProgress = 0
  bumpAt = 0
  noticed = false
  challengeAt = 0
  readonly pos: Vec2
  readonly radius = CROWD_BODY_RADIUS
  readonly identity: CampusIdentity
  y: number
  yaw = 0
  gaze = 0
  speed = 0
  distance = 0
  targetIndex = 0
  path: Vec2[] = []
  circuit?: Vec2[]
  stopIndex = 0
  rest = 0
  restPose: CampusPose = 'idle'
  pose: CampusPose = 'idle'
  chat: Chat | null = null
  freeAt = 0
  reactUntil = 0
  replyUntil = 0
  helloUntil = 0
  yieldUntil = 0
  replies = 0
  text = ''
  stalled = 0
  prevX: number
  prevZ: number
  prevY: number
  prevYaw = 0
  prevDistance = 0
  mate: Walker | null = null
  moment: MomentState | null = null
  seated = false
  trips = 0
  constructor(
    readonly id: number,
    readonly role: CampusRole,
    readonly plan: Stop[],
    readonly pace: number,
    p: Vec2,
  ) {
    this.identity = identityForRole(role)
    this.pos = { ...p }
    this.prevX = p.x
    this.prevZ = p.z
    this.y = this.prevY = walkHeight(p.x, p.z)
  }
  snapshot() {
    this.prevX = this.pos.x
    this.prevZ = this.pos.z
    this.prevY = this.y
    this.prevYaw = this.yaw
    this.prevDistance = this.distance
  }
}
export const STEP = 1 / 15
export class CrowdSim {
  readonly people: Walker[] = []
  // crowd.ts 可把購物客、任務角色同步進來；玩家碰撞仍只由 constrain 處理 people。
  externalBodies: { pos: { x: number; z: number }; y: number; radius: number }[] = []
  readonly disputes: CampusDisputes
  readonly pavement: Pavement
  time = 0
  chats = 0
  onImpact?: (angle: number) => void
  private nextChallenge = 8
  private helloAt = 2
  private tickCount = 0
  private seed: number
  private alarmAt = -20
  private readonly activeMoments: MomentState[] = []
  private nextMomentAt = 7
  private momentIndex = 0
  moments = 0
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  constructor(obstacles: Obstacle[], seed = Date.now()) {
    this.seed = seed >>> 0
    this.nextMomentAt = 6 + this.random() * 4
    this.pavement = new Pavement(obstacles)
    // 門外有兩位約好一起進校的同學，站在通行動線旁。從同一個目的地出發，錯開腳步。
    const pair: Stop[] = ['friends', 'poster', 'exit', 'dorm', 'wait']
    const a = this.add('student', pair, frameToWorld(GATE_UF, 0.91, -9.3), 1.27)
    const b = this.add('student', pair, frameToWorld(GATE_UF, 2.02, -8.62), 1.31)
    a.mate = b
    b.mate = a
    this.startChat(a, b)
    for (const w of [a, b]) {
      w.path = route('friends', 'poster')
      w.stopIndex = 1
      w.yaw = bearing(w.pos, w.mate!.pos)
      w.snapshot()
    }
    const reserved = (p: Vec2) => RAIL_SPOTS.some(spot => Math.abs(spot.x - p.x) < 1.25 && dist(spot, p) < 1.25)
    for (const [n, stopsList, role = 'student'] of groups) {
      for (let j = 0; j < n; j++) {
        const start = j % stopsList.length
        const plan = [...stopsList.slice(start), ...stopsList.slice(0, start)]
        if (j % 2) plan.splice(1, plan.length - 1, ...plan.slice(1).reverse())
        const w = this.add(role, plan, stops[plan[0]], (role === 'teacher' ? 1.04 : 1.14) + this.random() * 0.48)
        this.depart(w)
        const line = [stops[plan[0]], ...w.path]
        const length = line.slice(1).reduce((s, p, i) => s + dist(p, line[i]), 0)
        let placed = false
        for (let attempt = 0; attempt < 48; attempt++) {
          let s = (attempt === 0 && j === 0 ? 0.025 : 0.04 + this.random() * 0.9) * length
          let k = 0
          while (k < w.path.length - 1 && s > dist(line[k], line[k + 1])) {
            s -= dist(line[k], line[k + 1])
            k++
          }
          const p = line[k],
            q = line[k + 1],
            f = s / Math.max(0.001, dist(p, q)),
            dir = bearing(p, q)
          const side = (this.random() - 0.5) * 2.5
          const v = { x: p.x + (q.x - p.x) * f + Math.cos(dir) * side, z: p.z + (q.z - p.z) * f - Math.sin(dir) * side }
          if (reserved(v) || !this.pavement.clear(v) || this.people.some((o) => o !== w && dist(o.pos, v) < 1.52)) continue
          Object.assign(w.pos, v)
          w.targetIndex = k
          w.yaw = dir
          placed = true
          break
        }
        // A crowded stop can reject every route sample. Try concentric escape
        // points before falling back to the stop itself, keeping IDs and routes.
        if (!placed) {
          const origin = { ...w.pos }
          for (const radius of [1.05, 1.55, 2.05, 2.55]) {
            for (let i = 0; i < 8 && !placed; i++) {
              const a = i * Math.PI / 4
              const v = { x: origin.x + Math.sin(a) * radius, z: origin.z + Math.cos(a) * radius }
              if (reserved(v) || !this.pavement.clear(v) || this.people.some((o) => o !== w && dist(o.pos, v) < 1.52)) continue
              Object.assign(w.pos, v)
              w.yaw = bearing(w.pos, w.path[0] ?? origin)
              placed = true
            }
            if (placed) break
          }
        }
        w.y = walkHeight(w.pos.x, w.pos.z)
        if (j === 0 || this.random() < 0.12) this.pause(w, plan[0])
        w.freeAt = this.random() * 8
        w.snapshot()
      }
    }
    // 上一輪測量地圖已撤下舊棚架，改讓兩位同學坐在世界大樓騎樓的長凳。
    for (const u of [11.2, 22.6]) {
      const seat = arcadeSeat(u)
      this.seat({ x: seat.x, z: seat.z }, seat.yaw + Math.PI, seat.y - 0.418)
    }
    for (const deg of [-20, 20, 235]) {
      const t = (deg * Math.PI) / 180,
        p = { x: 176 + 12.5 * Math.cos(t), z: 210.5 + 12.5 * Math.sin(t) }
      this.seat(p, -Math.PI / 2 - t, groundHeight(p.x, p.z) + 0.18)
    }
    for (let j = 0; j < 7; j++) {
      const path = trackPath(j % 5),
        i = (j * 13 + 5) % path.length
      const w = this.add('runner', [], path[i], 2.36 + this.random() * 1.02)
      w.y = trackY
      w.path = path
      w.targetIndex = (i + 1) % path.length
      w.yaw = bearing(w.pos, path[w.targetIndex])
      w.snapshot()
      if (j === 0) {
        w.rest = 6
        w.restPose = 'stretch'
      }
    }
    // 在舞台前等人、排練的同學沿鋪面來回，留出南側單車通道。
    for (const [x, z, other, yaw] of [
      [86.3,0,80.6,1.45], [88.25,0,93.4,-1.5], [91.55,-.08,83.6,-1.9],
      [82.85,-.08,79.7,1.4], [84.3,-3.25,80.1,.75], [91.4,-3.45,94.2,-.88],
    ]) {
      const w = this.add('student', ['stage'], {x,z}, 1.23)
      w.circuit = [{x,z}, {x:other,z}]
      w.yaw = yaw
      w.rest = 10
      w.restPose = x > 90 ? 'idle' : 'phone'
      w.snapshot()
    }
    // 排在既有學生之後，避免更動原本的角色外觀、聲線和同行關係。
    for (const spot of RAIL_SPOTS) {
      const w = this.add('student', [], { x: spot.x, z: spot.z }, 1.28)
      w.rail = spot
      w.pose = 'smoke'
      w.yaw = spot.yaw
      w.snapshot()
    }
    this.disputes = new CampusDisputes(this.people, this.pavement,
      Array.from({length:SUIT_COUNT + 1}, (_,i) => new Walker(DIRECTOR_ID+i, 'teacher', [], 1.72, stops.stage)),
      () => this.random())
  }
  private add(role: CampusRole, plan: Stop[], p: Vec2, speed: number) {
    const w = new Walker(this.people.length, role, plan, speed, p)
    this.people.push(w)
    return w
  }
  private nearbyBodies(p: Vec2, y: number, ignore?: Walker, range = 3.1): MovingBody[] {
    const bodies: MovingBody[] = []
    const addIfNear = (body: MovingBody) => {
      const radius = Number.isFinite(body.radius) ? Math.max(0.05, body.radius) : 0.37
      if (!Number.isFinite(body.pos.x) || !Number.isFinite(body.pos.z) || !Number.isFinite(body.y) ||
          Math.abs(body.y - y) > LEVEL || Math.abs(body.pos.x - p.x) > range + radius ||
          Math.abs(body.pos.z - p.z) > range + radius) return
      bodies.push(body)
    }
    for (const other of this.people) if (other !== ignore) addIfNear(other)
    for (const other of this.externalBodies) addIfNear(other)
    return bodies
  }
  private seat(p: Vec2, yaw: number, y: number) {
    const w = this.add('student', [], p, 0)
    w.yaw = yaw
    w.y = y
    w.seated = true
    w.pose = 'sit'
    w.snapshot()
  }
  private depart(w: Walker) {
    if (w.circuit) {
      w.stopIndex = (w.stopIndex + 1) % w.circuit.length
      w.path = [w.circuit[w.stopIndex]]
      w.targetIndex = 0
      return
    }
    const old = w.plan[w.stopIndex]
    // 偶爾先去另一個目的地，兩人同行時保留共同的下一站。
    const skip = !w.mate && w.plan.length > 3 && this.random() < 0.2 ? 2 : 1
    w.stopIndex = (w.stopIndex + skip) % w.plan.length
    w.path = route(old, w.plan[w.stopIndex])
    w.targetIndex = 0
  }
  private pause(w: Walker, stop: Stop) {
    w.rest = 4 + this.random() * 12
    if (w.role === 'filmer') {
      w.restPose = 'film'
      w.rest += 5
    } else if (['books', 'library', 'tent', 'court'].includes(stop) || w.role === 'teacher') w.restPose = 'read'
    else w.restPose = this.random() < 0.68 ? 'phone' : 'idle'
    w.gaze = this.random() * 0.8 - 0.4
  }
  private startChat(a: Walker, b: Walker) {
    const chat = { first: a, second: b, start: this.time, lines: campusChat(zone(a.pos), this.chats++, a.identity, b.identity) }
    a.chat = b.chat = chat
    a.freeAt = b.freeAt = this.time + 17 + this.random() * 17
  }
  private part(w: Walker) {
    if (!w.chat) return
    const { first, second } = w.chat
    first.chat = second.chat = null
    first.text = second.text = ''
  }
  private eventPath(w: Walker, target: Stop) {
    try {
      const path = route(nearestStop(w.pos), target)
      return path.length ? path : [stops[target]]
    } catch {
      // 管院支線與主校園各自連通；隨機事件不硬穿越不存在的路段。
      return null
    }
  }
  private canMoment(w: Walker) {
    return !w.circuit && !this.disputes.involved(w) && !w.moment && !w.conflict && !w.chat && !w.seated && !w.mate && w.role !== 'runner' &&
      w.plan.length > 0 && w.freeAt <= this.time && w.reactUntil <= this.time &&
      w.replyUntil <= this.time && w.helloUntil <= this.time
  }
  private momentRole(w: Walker, role: CampusRole) {
    return w.role === role
  }
  private startMoment(first: Walker, second: Walker, script: CampusMomentScript, firstPath: Vec2[], secondPath: Vec2[]) {
    this.part(first)
    this.part(second)
    const state: MomentState = { script, first, second, phase: 'approach', phaseAt: this.time }
    first.moment = second.moment = state
    for (const [w, path] of [[first, firstPath], [second, secondPath]] as const) {
      w.path = path
      w.targetIndex = 0
      w.rest = 0
      w.speed = 0
      w.text = ''
      w.freeAt = this.time + script.talkSeconds + 10
      w.pose = 'walk'
    }
    this.activeMoments.push(state)
    this.moments++
  }
  private tryStartMoment() {
    if (this.people.length < 2 || this.time < this.nextMomentAt || this.activeMoments.length >= 5) return
    const script = campusMoment(this.momentIndex++ + Math.floor(this.random() * 3))
    if (this.activeMoments.some((state) => state.phase !== 'leave' && state.script.meet === script.meet)) {
      this.nextMomentAt = this.time + 6 + this.random() * 4
      return
    }
    const pool = this.people.filter((w) => this.canMoment(w))
    let best: { first: Walker; second: Walker; firstPath: Vec2[]; secondPath: Vec2[]; score: number } | undefined
    const origin = stops[script.from]
    // Only one route calculation per candidate, not one per pair.
    const paths = new Map(pool.map(w => [w, this.eventPath(w,script.meet)] as const))
    for (const first of pool) {
      if (!this.momentRole(first, script.actors[0])) continue
      for (const second of pool) {
        if (first === second || !this.momentRole(second, script.actors[1])) continue
        if (script.actors[0] === script.actors[1] && first.id > second.id) continue
        const firstPath = paths.get(first)
        const secondPath = paths.get(second)
        if (!firstPath || !secondPath) continue
        const score = dist(first.pos, second.pos) + (dist(first.pos, origin) + dist(second.pos, origin)) * 0.035
        if (!best || score < best.score) best = { first, second, firstPath, secondPath, score }
      }
    }
    if (best) {
      this.startMoment(best.first, best.second, script, best.firstPath, best.secondPath)
      this.nextMomentAt = this.time + 6 + this.random() * 4
    } else {
      this.nextMomentAt = this.time + 6 + this.random() * 4
    }
  }
  private reached(w: Walker, target: Stop) {
    return w.targetIndex >= w.path.length || dist(w.pos, stops[target]) < 0.72
  }
  private endMoment(state: MomentState) {
    for (const w of [state.first, state.second]) {
      w.moment = null
      w.text = ''
      w.freeAt = this.time + 6
      const next = w.plan[(w.stopIndex + 1) % w.plan.length]!
      const path = this.eventPath(w, next)
      if (path) {
        w.stopIndex = (w.stopIndex + 1) % w.plan.length
        w.path = path
        w.targetIndex = 0
      } else {
        this.depart(w)
      }
    }
    const i = this.activeMoments.indexOf(state)
    if (i >= 0) this.activeMoments.splice(i, 1)
  }
  private updateMoments() {
    for (const state of [...this.activeMoments]) {
      if (state.phase === 'approach' && this.reached(state.first, state.script.meet) && this.reached(state.second, state.script.meet)) {
        state.phase = 'talk'
        state.phaseAt = this.time
        for (const w of [state.first, state.second]) {
          w.rest = 0
          w.speed = 0
          w.text = ''
        }
      } else if (state.phase === 'talk' && this.time - state.phaseAt >= state.script.talkSeconds) {
        state.phase = 'leave'
        state.phaseAt = this.time
        for (const [w] of [[state.first], [state.second]] as const) {
          const path = this.eventPath(w, state.script.finish)
          if (path) {
            w.path = path
            w.targetIndex = 0
          }
          w.rest = 0
          w.text = ''
          w.speed = 0
        }
      } else if (state.phase === 'leave' && this.reached(state.first, state.script.finish) && this.reached(state.second, state.script.finish)) {
        this.endMoment(state)
      }
    }
  }
  private playMoment(w: Walker, viewer: Witness) {
    const state = w.moment!
    if (state.phase === 'talk') {
      const first = state.first === w
      const elapsed = this.time - state.phaseAt
      const speaking = first ? elapsed < 2.45 : elapsed >= 2.62 && elapsed < state.script.talkSeconds - 0.2
      const other = first ? state.second : state.first
      w.speed = 0
      w.gaze = 0
      w.yaw = turn(w.yaw, bearing(w.pos, other.pos), STEP * 4.6)
      w.pose = speaking ? state.script.poses[first ? 0 : 1] : 'listen'
      w.text = speaking ? state.script.lines[first ? 0 : 1] : ''
      return
    }
    // A partner may still be en route during either walking phase.
    if (w.targetIndex >= w.path.length) {
      w.speed = 0
      w.pose = 'idle'
      w.text = ''
      return
    }
    this.move(w, viewer, dist(w.pos, viewer))
  }
  private cancelMoment(w: Walker) {
    const state = w.moment
    if (!state) return
    state.first.moment = state.second.moment = null
    const i = this.activeMoments.indexOf(state)
    if (i >= 0) this.activeMoments.splice(i, 1)
  }
  // 只處理玩家通過地形、劇情、樓梯與欄杆檢查後的這一段位移。
  // 與動態圓柱做掃掠；起點若因傳送重疊，仍可往外離開。
  constrain(from: Vec2, to: Vec2, floor: number, react = true) {
    const sameLevel = (w: Walker) => Math.abs(w.y - floor) <= LEVEL
    const hit = firstCircleHit(from, to, this.people, PLAYER_RADIUS, sameLevel)
    if (!hit) return to
    const dx = to.x - from.x, dz = to.z - from.z
    const p = { x: from.x + dx * hit.t, z: from.z + dz * hit.t }
    if (react && !hit.body.conflict && this.time >= hit.body.bumpAt && this.pavement.reachable(p, hit.body.pos, floor))
      this.provoke(hit.body, p, 'bump')
    const clear = (q: Vec2) => this.pavement.canStep(q, floor) && this.pavement.reachable(from, q, floor)
    // 第一次碰撞仍停在接觸點。貼住後若正面直走，切向分量接近零，沿較順的一側繞行。
    // 側移不超過剩餘步幅，兩邊都要重新掃掠人群及檢查地形，避免被擠過欄杆。
    const step = Math.hypot(dx, dz), along = -hit.nz * dx + hit.nx * dz
    if (hit.t < 0.2 && step < 0.4 && Math.abs(along) < step * 0.6) {
      const slide = step * (1 - hit.t) * 0.6 * (along < 0 ? -1 : 1)
      for (const offset of [slide, -slide]) {
        const q = { x: p.x - hit.nz * offset, z: p.z + hit.nx * offset }
        if (!firstCircleHit(p, q, this.people, PLAYER_RADIUS, sameLevel) && clear(q)) return q
      }
    }
    const resolved = resolveCircleMotion(from, to, this.people, PLAYER_RADIUS, sameLevel, 4)
    return clear(resolved) ? resolved : p
  }
  private provoke(w: Walker, viewer: Vec2, reason: 'hit' | 'bump' | 'challenge', charged = false) {
    // 貼近欄杆仍然有實體阻擋；碰到人不會代替按鍵剪菸，也不會把提示換成道歉。
    if (reason === 'bump' && w.pose === 'smoke') {
      w.bumpAt = this.time + 4
      w.text = line.bump[1]
      return
    }
    const crew = this.disputes.isCrew(w)
    if (this.disputes.involved(w)) {
      if (reason === 'bump' && crew) {
        // 擦撞只讓事件角色讓路，不中止整場爭執或切換撤離階段。
        this.shift(w, bearing(viewer, w.pos), 0.34)
        w.yieldUntil = this.time + 0.8
        w.pose = w.seated ? 'sit' : 'recoil'
        w.gestureProgress = 0
        return
      }
      this.disputes.interrupt(w, reason === 'hit', viewer)
      // Crew remain in the case so warning/return can finish, but a hit still
      // gets the same visible recoil and physical retreat as a normal walker.
      if (crew && reason !== 'hit') return
    }
    this.part(w)
    this.cancelMoment(w)
    w.helloUntil = w.replyUntil = w.reactUntil = w.yieldUntil = 0
    w.freeAt = this.time + 8
    w.bumpAt = this.time + 4.5
    w.speed = 0
    const hit = reason === 'hit', challenge = reason === 'challenge'
    const event = crew && hit
    const counter = !event && (challenge || (hit && !w.seated && w.role !== 'teacher' && this.random() < 0.55))
    const push = hit ? (charged ? 1.02 : 0.78) : 0.45
    w.conflict = { start: this.time, away: bearing(viewer, w.pos), push: challenge || w.seated ? 0 : push,
      counter, swing: -1, struck: false, severe: hit || challenge, event }
    if (event) w.text = w.id === DIRECTOR_ID ? line.warn : ''
    else if (challenge) w.text = line.warn
    else if (w.role === 'teacher') w.text = hit ? line.teacherHurt : line.teacher
    else if (hit) w.text = line.hurt[w.id % 3]
    else w.text = line.bump[w.role === 'student' && w.id % 4 === 0 ? 0 : 1 + w.id % 2]
    w.pose = w.seated ? 'sit' : challenge ? 'guard' : 'recoil'
    w.gestureProgress = 0
    if (!hit) return
    for (const o of this.people) {
      if (o === w || o.conflict || o.chat || o.replyUntil > this.time || o.seated || Math.abs(o.y-w.y) > LEVEL) continue
      if (this.disputes.involved(o)) continue
      if (dist(o.pos, w.pos) > 4.6 || !this.pavement.sight(o.pos, w.pos)) continue
      o.text = line.stop
      o.helloUntil = this.time + 1.6
      o.freeAt = this.time + 8
    }
  }
  strike(v: Witness, charged = false) {
    let best = Infinity, target: Walker | undefined
    for (const w of this.people) {
      const d = dist(v, w.pos)
      if (d > 1.72 || Math.abs(w.y - v.y) > LEVEL) continue
      const angle = Math.abs(deltaAngle(bearing(v, w.pos) - v.yaw))
      const score = d + angle * 1.6
      if (angle > 0.62 || score >= best || !this.pavement.reachable(v,w.pos,v.y)) continue
      target = w
      best = score
    }
    if (target) this.provoke(target, v, 'hit', charged)
    return target
  }
  hitByItem(w: Walker, viewer: Witness): void {
    if (!this.people.includes(w)) return
    this.provoke(w, viewer, 'hit', true)
    if (!this.disputes.isCrew(w)) w.text = campusItemHit(w.id)
  }
  private shift(w: Walker, heading: number, distance: number) {
    if (distance <= 0) return false
    const targets = [
      { x: w.pos.x + Math.sin(heading) * distance, z: w.pos.z + Math.cos(heading) * distance },
      { x: w.pos.x + Math.sin(heading + Math.PI / 2) * distance * 0.82, z: w.pos.z + Math.cos(heading + Math.PI / 2) * distance * 0.82 },
      { x: w.pos.x + Math.sin(heading - Math.PI / 2) * distance * 0.82, z: w.pos.z + Math.cos(heading - Math.PI / 2) * distance * 0.82 },
    ]
    const bodies = this.nearbyBodies(w.pos, w.y, w, 2.8)
    for (const target of targets) {
      const next = resolveCircleMotion(w.pos, target, bodies, w.radius, (o) => Math.abs(o.y - w.y) <= LEVEL, 4)
      const moved = dist(w.pos, next)
      if (moved < 0.0005 || !this.pavement.canStep(next, w.y) || !this.pavement.reachable(w.pos, next, w.y)) continue
      Object.assign(w.pos, next)
      w.y = w.role === 'runner' ? trackY : walkHeight(next.x, next.z, w.y)
      w.distance += moved
      w.stalled = 0
      return true
    }
    return false
  }
  private respond(w: Walker, v: Witness, d: number, angle: number, enabled: boolean) {
    const c = w.conflict!
    const elapsed = this.time - c.start
    if (elapsed > (c.severe ? 4.8 : 3.2) || d > 8 || Math.abs(v.y-w.y) > 1.4) {
      w.conflict = null
      w.gestureProgress = 0
      return false
    }
    w.speed = w.gaze = 0
    if (w.seated) { w.pose = 'sit'; return true }
    if (c.swing < 0) w.yaw = turn(w.yaw, angle, STEP * 8)
    if (c.push && elapsed < 0.4) {
      w.pose = 'recoil'
      const f = w.gestureProgress = elapsed / 0.4
      const step = c.push * (1 - f) * 0.4
      const p = { x: w.pos.x + Math.sin(c.away)*step, z: w.pos.z + Math.cos(c.away)*step }
      if (dist(v, p) >= BODY) this.shift(w, c.away, step)
      return true
    }
    w.pose = 'angry'
    w.gestureProgress = Math.min(1, elapsed / 2)
    if (!enabled || elapsed > 3.2 || d > 4 || Math.abs(v.y - w.y) > LEVEL) c.counter = false
    if (!c.counter) return true
    if (c.swing < 0) {
      if (!this.pavement.reachable(v, w.pos, v.y)) { c.counter = false; return true }
      w.pose = 'guard'
      if (elapsed < 0.68 || Math.abs(deltaAngle(angle - w.yaw)) > 0.3) return true
      if (d > 1.22) {
        const step = Math.min(1.85 * STEP, d - 1.2)
        this.shift(w, angle, step)
        w.pose = 'walk'
        w.speed = 1.85
        w.distance += step
        return true
      }
      c.swing = this.time
      w.text = line.danger
    }
    // 鎖定出拳那刻的方向；命中幀重新量距，側移、後退或隔著欄杆均可躲開。
    w.pose = 'punch'
    const f = w.gestureProgress = Math.min(1, (this.time - c.swing) / 0.68)
    if (f >= 0.48 && !c.struck) {
      c.struck = true
      if (d <= 1.56 && Math.abs(deltaAngle(angle - w.yaw)) < 0.68 && this.pavement.reachable(w.pos, v, v.y))
        this.onImpact?.(angle)
    }
    if (f >= 1) { c.counter = false; w.text = line.stop }
    return true
  }
  canCut(w: Walker, v: Witness) {
    if (!w.rail || w.pose !== 'smoke' || w.conflict || this.time < w.smokeAfter || this.time < w.reactUntil ||
        Math.abs(v.y - w.y) > .55 || dist(v, w.pos) > 2.05 || Math.abs(deltaAngle(bearing(v, w.pos) - v.yaw)) > .59) return false
    return this.pavement.reachable(v, w.pos, v.y) && this.pavement.sight(v, w.pos)
  }
  cutCigarette(w: Walker, v: Witness) {
    if (!this.people.includes(w) || !this.canCut(w, v)) return false
    this.provoke(w, v, 'challenge')
    w.smokeAfter = this.time + 14
    w.text = cutLines[w.id % cutLines.length]
    return true
  }
  greet(w: Walker, viewer: Witness) {
    if (w.rail && (w.pose === 'smoke' || w.conflict?.counter)) return false
    if (this.disputes.involved(w)) return this.disputes.mediate(w, viewer)
    if (w.conflict) {
      if (Math.abs(viewer.y - w.y) > LEVEL) return false
      if (dist(viewer, w.pos) > 3.65 || !this.pavement.reachable(viewer, w.pos, viewer.y)) return false
      w.text = w.conflict.severe ? line.peace : w.role === 'teacher' ? line.teacherCalm :
        w.text === line.bump[0] ? line.calm : line.peace
      w.conflict = null
      w.gestureProgress = 0
      w.replyUntil = this.time + 2.75
      w.bumpAt = this.time + 3
      w.challengeAt = this.time + 40
      return true
    }
    if (dist(viewer, w.pos) > 3.65 || this.time < w.replyUntil || this.time < w.reactUntil || !this.pavement.sight(w.pos, viewer))
      return false
    this.part(w)
    w.text = campusReply(w.role, zone(w.pos), w.id + w.replies++)
    w.replyUntil = this.time + 3.4
    w.freeAt = this.time + 11
    this.helloAt = this.time + 10
    return true
  }
  startle(source: Vec2) {
    if (this.time < this.alarmAt + 4.5) return
    this.alarmAt = this.time
    for (const w of this.people)
      if (!w.seated && dist(w.pos, source) < 13 && this.pavement.sight(w.pos, source)) {
        if (this.disputes.isCrew(w)) continue
        this.disputes.interrupt(w, false, source)
        this.part(w)
        w.conflict = null
        w.reactUntil = this.time + 2.8
        w.replyUntil = w.helloUntil = 0
        w.freeAt = this.time + 9
        w.rest = 0
        if (!w.rail && w.targetIndex >= w.path.length) this.depart(w)
      }
  }
  private canChat(w: Walker) {
    return (
      !w.rail && !this.disputes.involved(w) && (!w.circuit || this.time > 10) &&
      !w.conflict &&
      !w.chat &&
      !w.seated &&
      w.role !== 'runner' &&
      w.freeAt <= this.time &&
      w.reactUntil <= this.time &&
      w.replyUntil <= this.time &&
      w.helloUntil <= this.time
    )
  }
  private encounter() {
    for (const a of this.people) {
      if (!this.canChat(a)) continue
      for (let j = a.id + 1; j < this.people.length; j++) {
        const b = this.people[j]
        if (!this.canChat(b) || Math.abs(a.y - b.y) > 0.65) continue
        if (Math.abs(a.pos.x - b.pos.x) > 2.1) continue
        const d = dist(a.pos, b.pos)
        if (
          d < 0.93 ||
          d > 1.95 ||
          this.random() > (a.mate === b ? 0.5 : a.rest || b.rest ? 0.18 : 0.09) ||
          !this.pavement.sight(a.pos, b.pos)
        )
          continue
        this.startChat(a, b)
        break
      }
    }
  }
  private restYield(w: Walker) {
    let closest: MovingBody | undefined
    let best = 1.28
    for (const body of this.nearbyBodies(w.pos, w.y, w, 1.6)) {
      const d = dist(w.pos, body.pos)
      if (d < best) {
        best = d
        closest = body
      }
    }
    if (!closest) return false
    const heading = best < 0.001 ? (w.id % 8) * Math.PI / 4 : bearing(closest.pos, w.pos)
    return this.shift(w, heading, Math.min(0.08, 0.035 + (1.28 - best) * 0.18))
  }
  tick(viewer: Witness, enabled = true) {
    this.time += STEP
    this.disputes.tick(this.time, viewer, enabled)
    this.updateMoments()
    if (++this.tickCount % 6 === 0) {
      this.encounter()
      this.tryStartMoment()
    }
    for (const w of this.people) {
      w.snapshot()
      if (this.disputes.involved(w)) {
        if (w.conflict?.event) {
          const eventDistance = dist(w.pos, viewer)
          const eventAngle = bearing(w.pos, viewer)
          if (this.respond(w, viewer, eventDistance, eventAngle, enabled)) continue
        }
        this.disputes.play(w, viewer, STEP, (goal, pace) => this.move(w, viewer, dist(w.pos, viewer), goal, pace))
        continue
      }
      const d = dist(w.pos, viewer),
        angle = bearing(w.pos, viewer),
        toViewer = deltaAngle(angle - w.yaw)
      const sameLevel = Math.abs(viewer.y - w.y) <= LEVEL
      if (d > 7 || !sameLevel) w.noticed = false
      // 只有重新離開再靠近才是新相遇，停在眼前不會按幀反覆抽籤。
      if (!w.rail && enabled && sameLevel && !w.noticed && !w.conflict && !w.seated && w.role === 'student' &&
          d < 3.3 && Math.abs(toViewer) < 0.96 && this.pavement.reachable(w.pos, viewer, w.y)) {
        w.noticed = true
        if (this.time >= this.nextChallenge && this.time >= w.challengeAt && this.canChat(w)) {
          w.challengeAt = this.time + 45
          if (this.random() < 0.03) {
            this.nextChallenge = this.time + 26
            this.provoke(w, viewer, 'challenge')
          }
        }
      }
      if (w.conflict && this.respond(w, viewer, d, angle, enabled)) continue
      w.gaze = sameLevel && d < 3.9 && Math.abs(toViewer) < 1.45 ? clamp(toViewer, -0.74, 0.74) : 0.11 * Math.sin(this.time * 0.86 + w.id)
      if (this.time < w.replyUntil || this.time < w.helloUntil) {
        w.speed = 0
        w.pose = w.seated ? 'sit' : this.time < w.replyUntil - 1.95 || this.time < w.helloUntil ? 'wave' : 'talk'
        if (!w.seated) w.yaw = turn(w.yaw, angle, STEP * 4.6)
        continue
      }
      if (w.moment) {
        this.playMoment(w, viewer)
        continue
      }
      if (w.rail) {
        if (w.bumpAt - this.time < 2.8 || w.pose !== 'smoke') w.text = ''
        if (dist(w.pos, w.rail) > .075) {
          this.move(w, viewer, sameLevel ? d : Infinity, w.rail)
        } else {
          w.speed = 0
          w.yaw = turn(w.yaw, w.rail.yaw, STEP * 4)
          w.pose = this.time >= Math.max(w.smokeAfter, w.reactUntil) &&
            Math.abs(deltaAngle(w.yaw - w.rail.yaw)) < .12 ? 'smoke' : 'idle'
        }
        continue
      }
      w.text = ''
      if (w.seated) continue
      if (w.chat) {
        const chat = w.chat,
          first = chat.first === w,
          elapsed = this.time - chat.start
        if (elapsed < 6.4) {
          const speaking = first ? elapsed < 2.95 : elapsed >= 3.13 && elapsed < 6.1
          w.yaw = turn(w.yaw, bearing(w.pos, first ? chat.second.pos : chat.first.pos), STEP * 4.7)
          w.gaze = 0
          w.pose = speaking ? 'talk' : 'listen'
          w.speed = 0
          if (speaking) w.text = chat.lines[first ? 0 : 1]
          continue
        }
        this.part(w)
      }
      if (
        sameLevel && enabled && d < 2.8 &&
        d > 0.95 &&
        this.time > this.helloAt &&
        this.canChat(w) &&
        Math.abs(toViewer) < 0.95 &&
        Math.abs(deltaAngle(angle + Math.PI - viewer.yaw)) < 0.8 &&
        this.pavement.sight(viewer, w.pos)
      ) {
        this.helloAt = this.time + 16
        w.helloUntil = this.time + 1.55
        w.freeAt = this.time + 18
        w.text = campusText('hello')
        w.speed = 0
        w.pose = 'wave'
        continue
      }
      if (w.rest > 0) {
        // 舞台循環角色的位置是既定動線，不能被一般分流推向台階或遮蔽物。
        if (!w.seated && !w.circuit) this.restYield(w)
        w.rest -= STEP
        w.pose = w.restPose
        w.speed = 0
        if (w.restPose === 'film') w.gaze = 0.2 * Math.sin(this.time * 0.7 + w.id)
        if (d < 1.15) w.rest = 0
        if (w.rest <= 0 && w.targetIndex >= w.path.length) this.depart(w)
        continue
      }
      if (this.time < w.reactUntil && this.time < w.reactUntil - 1.2) w.text = campusText('startled')
      if (this.time < w.reactUntil && this.time < w.reactUntil - 2.1) {
        w.speed = 0
        w.pose = 'listen'
        w.yaw = turn(w.yaw, angle, 0.35)
        continue
      }
      this.move(w, viewer, sameLevel ? d : Infinity)
    }
  }
  private move(w: Walker, viewer: Witness, d: number, goal?: Vec2, overridePace?: number) {
    const p = w.pos,
      runner = w.role === 'runner'
    let q = goal ?? w.path[w.targetIndex]
    if (!q) {
      w.speed = 0
      w.pose = 'idle'
      return
    }
    if (!goal && dist(p, q) < (runner ? 0.56 : 0.39)) {
      w.targetIndex++
      if (w.targetIndex === w.path.length) {
        w.trips++
        if (runner) {
          w.targetIndex = 0
          if (w.trips % 2 === 0) {
            w.rest = 4 + this.random() * 5
            w.restPose = 'stretch'
          }
        } else {
          this.pause(w, w.circuit ? 'stage' : w.plan[w.stopIndex])
          w.speed = 0
          w.pose = w.restPose
          return
        }
      }
      q = w.path[w.targetIndex]
    }
    const heading = bearing(p, q),
      fx = Math.sin(heading),
      fz = Math.cos(heading)
    let steer = 0,
      pace = overridePace ?? w.moment?.script.pace ?? w.pace
    if (w.mate) {
      const gap = dist(p, w.mate.pos)
      if (gap > 1.5 && gap < 9) pace *= dist(q, w.mate.pos) > dist(p, q) ? 0.78 : 1.13
    }
    // 預測前方 2.2 m 內的交會，錯身、跟車減速；迎面時各靠自己右邊。
    const avoid = (v: Vec2, player: boolean, radius = CROWD_BODY_RADIUS) => {
      const dx = v.x - p.x,
        dz = v.z - p.z,
        forward = dx * fx + dz * fz,
        side = dx * fz - dz * fx
      if (forward < -0.25 || forward > 2.2) return
      const width = player ? 1.18 : 0.92 + Math.max(0, radius - CROWD_BODY_RADIUS) * 0.65
      if (Math.abs(side) > width) return
      const amount = (1 - Math.abs(side) / width) * (1 - clamp(forward / 2.2, 0, 1))
      steer += (side < -0.08 ? 1 : -1) * amount * 2.25
      if (forward > 0.1) pace *= 1 - 0.53 * amount
      if (!goal && player && forward < 1.05 && amount > 0.47 && this.time > w.freeAt && this.time > this.helloAt) {
        w.text = campusText('sorry')
        w.freeAt = this.time + 9
        this.helloAt = this.time + 6
        w.helloUntil = 0
        w.yieldUntil = this.time + 1.25
      }
    }
    const close = this.nearbyBodies(p, w.y, w, 3.05)
    for (const other of close) {
      // 同行者依照各自的隊形停點前進，仍用下方圓柱掃掠避免互穿；
      // externalBodies 只參與 NPC 的避讓，不會改變玩家 constrain。
      if (!goal || !(other instanceof Walker) || !this.disputes.involved(other))
        avoid(other.pos, false, other.radius)
    }
    if (d < 2.7 && Math.abs(viewer.y - w.y) < 1.3) avoid(viewer, true)
    if (w.yieldUntil > this.time) w.text = campusText('sorry')
    if (w.reactUntil > this.time) pace = 2.65
    const desired = heading + clamp(steer, -1.19, 1.19)
    w.yaw = turn(w.yaw, desired, STEP * (runner ? 5 : 4.5))
    const target = pace * clamp(Math.cos(deltaAngle(w.yaw - desired)), 0, 1)
    w.speed += clamp(target - w.speed, -0.38, 0.23)
    if (w.speed < 0.03) {
      w.pose = 'idle'
      return
    }
    const step = goal ? Math.min(dist(p, goal), w.speed * STEP) : w.speed * STEP
    const pass = (candidate: Vec2, o: Vec2, limit: number) => {
      const nd = (candidate.x - o.x) ** 2 + (candidate.z - o.z) ** 2
      return nd >= limit * limit || nd > (p.x - o.x) ** 2 + (p.z - o.z) ** 2
    }
    let bestNext: Vec2 | undefined
    let bestTheta = w.yaw
    let bestMoved = 0
    for (const offset of [0, 0.38, -0.38, 0.8, -0.8, 1.29, -1.29, 1.7, -1.7]) {
      const theta = w.yaw + offset * (w.id % 2 ? 1 : -1)
      const desired = { x: p.x + Math.sin(theta) * step, z: p.z + Math.cos(theta) * step }
      const candidate = resolveCircleMotion(p, desired, close, w.radius, (o) => Math.abs(o.y - w.y) <= LEVEL, 4)
      const moved = Math.hypot(candidate.x - p.x, candidate.z - p.z)
      if (moved <= bestMoved + 1e-5) continue
      if (d < 1.25 && !pass(candidate, viewer, 0.75)) continue
      if ((w.circuit || goal) && candidate.x > 84 && candidate.x < 93 && candidate.z > 1.15 && candidate.z < 3.5 && candidate.z > p.z) continue
      const legal = runner
        ? this.pavement.rails?.contains(candidate, trackY) ?? false
        : this.pavement.canStep(candidate, w.y) && this.pavement.reachable(p, candidate, w.y)
      if (!legal) continue
      bestMoved = moved
      bestNext = candidate
      bestTheta = theta
    }
    if (bestNext) {
      w.yaw = turn(w.yaw, bestTheta, STEP * 4.5)
      w.distance += bestMoved
      w.stalled = 0
      p.x = bestNext.x
      p.z = bestNext.z
      w.y = runner ? trackY : walkHeight(p.x, p.z, w.y)
      w.pose = w.speed > 1.95 ? 'jog' : 'walk'
      return
    }
    w.stalled += STEP
    w.speed = 0
    w.pose = 'idle'
    if (w.stalled > 2) {
      w.yaw += Math.PI * 0.5
      w.stalled = 0
    }
  }
}
