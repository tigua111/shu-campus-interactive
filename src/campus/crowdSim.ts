import { GATE_UF, frameToWorld, TRACK, groundHeight, walkHeight, type Vec2 } from './data'
import type { Obstacle } from './geometry'
import type { CampusRole, CampusPose } from './crowdActor'
import { campusChat, campusReply, campusText, type CampusIdentity } from './crowdLines'
import { bearing, deltaAngle, dist, Pavement, route, stops, trackPath, zone, type Stop } from './crowdNav'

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
export class Walker {
  readonly pos: Vec2
  readonly identity: CampusIdentity
  y: number
  yaw = 0
  gaze = 0
  speed = 0
  distance = 0
  targetIndex = 0
  path: Vec2[] = []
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
  readonly pavement: Pavement
  time = 0
  chats = 0
  private helloAt = 2
  private tickCount = 0
  private seed: number
  private alarmAt = -20
  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  constructor(obstacles: Obstacle[], seed = Date.now()) {
    this.seed = seed >>> 0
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
    for (const [n, stopsList, role = 'student'] of groups) {
      for (let j = 0; j < n; j++) {
        const start = j % stopsList.length
        const plan = [...stopsList.slice(start), ...stopsList.slice(0, start)]
        if (j % 2) plan.splice(1, plan.length - 1, ...plan.slice(1).reverse())
        const w = this.add(role, plan, stops[plan[0]], (role === 'teacher' ? 1.04 : 1.14) + this.random() * 0.48)
        this.depart(w)
        const line = [stops[plan[0]], ...w.path]
        const length = line.slice(1).reduce((s, p, i) => s + dist(p, line[i]), 0)
        for (let attempt = 0; attempt < 30; attempt++) {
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
          const side = (this.random() - 0.5) * 1.7
          const v = { x: p.x + (q.x - p.x) * f + Math.cos(dir) * side, z: p.z + (q.z - p.z) * f - Math.sin(dir) * side }
          if (!this.pavement.clear(v) || this.people.some((o) => o !== w && dist(o.pos, v) < 1.4)) continue
          Object.assign(w.pos, v)
          w.targetIndex = k
          w.yaw = dir
          break
        }
        w.y = walkHeight(w.pos.x, w.pos.z)
        if (j === 0 || this.random() < 0.12) this.pause(w, plan[0])
        w.freeAt = this.random() * 8
        w.snapshot()
      }
    }
    // 舍我樓雨棚下的木椅，以及管院噴水池旁的石椅，各自按實體椅面高度定位。
    for (const x of [-20.5, -15]) this.seat({ x, z: -47.76 }, 0, groundHeight(-18, -45.25) + 0.048)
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
  }
  private add(role: CampusRole, plan: Stop[], p: Vec2, speed: number) {
    const w = new Walker(this.people.length, role, plan, speed, p)
    this.people.push(w)
    return w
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
  greet(w: Walker, viewer: Witness) {
    if (dist(viewer, w.pos) > 3.65 || this.time < w.replyUntil || this.time < w.reactUntil || !this.pavement.sight(w.pos, viewer))
      return false
    this.part(w)
    w.text = campusReply(w.role, zone(w.pos), w.replies++)
    w.replyUntil = this.time + 3.15
    w.freeAt = this.time + 11
    this.helloAt = this.time + 10
    return true
  }
  startle(source: Vec2) {
    if (this.time < this.alarmAt + 4.5) return
    this.alarmAt = this.time
    for (const w of this.people)
      if (!w.seated && dist(w.pos, source) < 13 && this.pavement.sight(w.pos, source)) {
        this.part(w)
        w.reactUntil = this.time + 2.8
        w.replyUntil = w.helloUntil = 0
        w.freeAt = this.time + 9
        w.rest = 0
        if (w.targetIndex >= w.path.length) this.depart(w)
      }
  }
  private canChat(w: Walker) {
    return (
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
  tick(viewer: Witness) {
    this.time += STEP
    if (++this.tickCount % 6 === 0) this.encounter()
    for (const w of this.people) {
      w.snapshot()
      const d = dist(w.pos, viewer),
        angle = bearing(w.pos, viewer),
        toViewer = deltaAngle(angle - w.yaw)
      w.gaze = d < 3.9 && Math.abs(toViewer) < 1.45 ? clamp(toViewer, -0.74, 0.74) : 0.11 * Math.sin(this.time * 0.86 + w.id)
      if (this.time < w.replyUntil || this.time < w.helloUntil) {
        w.speed = 0
        w.pose = w.seated ? 'sit' : this.time < w.replyUntil - 1.95 || this.time < w.helloUntil ? 'wave' : 'talk'
        if (!w.seated) w.yaw = turn(w.yaw, angle, STEP * 4.6)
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
        d < 2.8 &&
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
        w.rest -= STEP
        w.pose = w.restPose
        w.speed = 0
        if (w.restPose === 'film') w.gaze = 0.2 * Math.sin(this.time * 0.7 + w.id)
        if (d < 0.9) w.rest = 0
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
      this.move(w, viewer, d)
    }
  }
  private move(w: Walker, viewer: Witness, d: number) {
    const p = w.pos,
      runner = w.role === 'runner'
    let q = w.path[w.targetIndex]
    if (dist(p, q) < (runner ? 0.56 : 0.39)) {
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
          this.pause(w, w.plan[w.stopIndex])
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
      pace = w.pace
    if (w.mate) {
      const gap = dist(p, w.mate.pos)
      if (gap > 1.5 && gap < 9) pace *= dist(q, w.mate.pos) > dist(p, q) ? 0.78 : 1.13
    }
    // 預測前方 2.2 m 內的交會，錯身、跟車減速；迎面時各靠自己右邊。
    const avoid = (v: Vec2, player: boolean) => {
      const dx = v.x - p.x,
        dz = v.z - p.z,
        forward = dx * fx + dz * fz,
        side = dx * fz - dz * fx
      if (forward < -0.25 || forward > 2.2) return
      const width = player ? 1.18 : 0.92
      if (Math.abs(side) > width) return
      const amount = (1 - Math.abs(side) / width) * (1 - clamp(forward / 2.2, 0, 1))
      steer += (side < -0.08 ? 1 : -1) * amount * 2.25
      if (forward > 0.1) pace *= 1 - 0.53 * amount
      if (player && forward < 1.05 && amount > 0.47 && this.time > w.freeAt && this.time > this.helloAt) {
        w.text = campusText('sorry')
        w.freeAt = this.time + 9
        this.helloAt = this.time + 6
        w.helloUntil = 0
        w.yieldUntil = this.time + 1.25
      }
    }
    const close: Walker[] = []
    for (const other of this.people)
      if (other !== w && Math.abs(other.pos.x - p.x) < 2.5 && Math.abs(other.pos.z - p.z) < 2.5 && Math.abs(w.y - other.y) < 1.1) {
        close.push(other)
        avoid(other.pos, false)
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
    const step = w.speed * STEP
    const next = { x: p.x, z: p.z }
    const pass = (o: Vec2, limit: number) => {
      const nd = (next.x - o.x) ** 2 + (next.z - o.z) ** 2
      return nd >= limit * limit || nd > (p.x - o.x) ** 2 + (p.z - o.z) ** 2
    }
    for (const offset of [0, 0.38, -0.38, 0.8, -0.8, 1.29, -1.29, 1.7, -1.7]) {
      const theta = w.yaw + offset * (w.id % 2 ? 1 : -1)
      next.x = p.x + Math.sin(theta) * step
      next.z = p.z + Math.cos(theta) * step
      if ((d < 1.25 && !pass(viewer, 0.75)) || close.some((o) => !pass(o.pos, 0.62))) continue
      if (runner ? this.pavement.rails?.contains(next, trackY) : !this.pavement.canStep(next, w.y)) continue
      w.yaw = turn(w.yaw, theta, STEP * 4.5)
      w.distance += step
      w.stalled = 0
      p.x = next.x
      p.z = next.z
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
