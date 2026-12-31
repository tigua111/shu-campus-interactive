import { bearing, deltaAngle, dist, type Pavement } from './crowdNav'
import { walkHeight, type Vec2 } from './data'
import type { Walker, Witness } from './crowdSim'
import { disputes, disputeText as line } from './disputeLines'

export const DIRECTOR_ID = 1010
export const SUIT_COUNT = 6
interface CrewRoute { from: Vec2; stop: Vec2; floor: number }
export type Phase = 'argument' | 'called' | 'meeting' | 'peace' | 'warning' | 'return'
interface Case {
  first: Walker
  second: Walker
  witnesses: Walker[]
  center: Vec2
  phase: Phase
  since: number
  script: typeof disputes[number]
  serious: boolean
  helped: boolean
  arrival?: CrewRoute[]
}
const offset = (p: Vec2, yaw: number, d: number) => ({x: p.x + d * Math.sin(yaw), z: p.z + d * Math.cos(yaw)})

/** Borrow nearby pedestrians without replacing their routes, destinations or rest timers. */
export class CampusDisputes {
  current: Case | null = null
  private next = 6
  private lastTopic = -1
  private previousVisit = false
  private now = 0
  private readonly cast = new Set<Walker>()
  constructor(private people: Walker[], private pavement: Pavement, readonly crew: readonly Walker[], private random: () => number) {}
  get director() { return this.crew[0] }
  isCrew(w: Walker) { return this.crew[w.id - DIRECTOR_ID] === w }
  involved(w: Walker) { return this.cast.has(w) }
  canMediate(w: Walker) {
    const c = this.current
    return !!c && (c.phase === 'argument' || c.phase === 'called') && (w === c.first || w === c.second)
  }
  mediate(w: Walker, v: Witness) {
    if (!this.canMediate(w) || dist(v, w.pos) > 3.5 || Math.abs(v.y - w.y) > .92 || !this.pavement.reachable(v, w.pos, v.y)) return false
    const c = this.current!
    c.helped = true
    this.change(c, 'peace')
    return true
  }
  private change(c: Case, phase: Phase) {
    c.phase = phase
    c.since = this.now
    for (const w of this.cast) w.text = ''
  }
  private release(w: Walker) {
    if (!this.cast.delete(w)) return
    w.text = ''
    w.gestureProgress = w.speed = 0
    w.pose = 'idle'
    w.freeAt = Math.max(w.freeAt, this.now + 9)
    w.challengeAt = this.now + 15
  }
  private disperse(c: Case) {
    for (const w of this.cast) if (!this.isCrew(w)) this.release(w)
    if (c.arrival) this.change(c, 'return')
    else this.finish()
  }
  private finish() {
    for (const w of this.cast) this.release(w)
    for (const member of this.crew) {
      const i = this.people.indexOf(member)
      if (i >= 0) this.people.splice(i, 1)
    }
    this.current = null
    this.next = this.now + 16 + this.random() * 14
  }
  // Ordinary collisions/hits keep their own recoil, speech and apology controls.
  interrupt(w: Walker, hit: boolean, v: Vec2) {
    const c = this.current
    if (!c || !this.involved(w)) return
    if (!this.isCrew(w)) this.release(w)
    if (!this.isCrew(w) && w !== c.first && w !== c.second) {
      c.witnesses = c.witnesses.filter(o => o !== w)
      return
    }
    if (hit && c.phase !== 'return') {
      if (!c.arrival) this.dispatch(c, v)
      if (c.arrival) {
        for (const o of this.cast) if (!this.isCrew(o)) this.release(o)
        this.change(c, 'warning')
        return
      }
    }
    if (c.phase !== 'return') this.disperse(c)
  }
  private start(viewer: Witness) {
    this.next = this.now + .85
    const pool = this.people.filter(w => !w.rail && !w.conflict && !w.mate && !w.chat && !w.moment && !w.seated && w.role !== 'runner' &&
      Math.max(w.freeAt, w.reactUntil, w.replyUntil, w.helloUntil) <= this.now &&
      Math.abs(viewer.y - w.y) < 1.15 && dist(viewer, w.pos) < 13 && this.pavement.sight(viewer, w.pos))
    let pair: [Walker, Walker] | undefined, best = Infinity
    for (const a of pool) for (const b of pool) {
      if (a.id >= b.id || a.identity !== 'student' || b.identity !== 'student' || Math.abs(a.y - b.y) > .45) continue
      const d = dist(a.pos, b.pos)
      if (d < 1.08 || d > 3.15) continue
      const angle = Math.abs(deltaAngle(bearing(viewer, a.pos) - viewer.yaw))
      const score = dist(viewer, a.pos) + dist(viewer, b.pos) + angle * 4 + Math.abs(d - 1.7) * 3
      if (score >= best || !this.pavement.reachable(a.pos, b.pos, a.y)) continue
      best = score
      pair = [a, b]
    }
    if (!pair) return
    const [first, second] = pair
    const center = {x:(first.pos.x + second.pos.x)/2, z:(first.pos.z + second.pos.z)/2}
    // Let onlookers watch from where they are. Never pull an entire group onto one point.
    const witnesses: Walker[] = []
    const nearby = pool.filter(w => w !== first && w !== second && dist(w.pos,center)<9 &&
      dist(w.pos,center)>2 && dist(w.pos,viewer)>1.55 && this.pavement.reachable(w.pos,center,w.y))
      .sort((a,b)=>dist(a.pos,center)-dist(b.pos,center))
    for (const w of nearby) {
      if (witnesses.every(o=>dist(w.pos,o.pos)>1.9)) witnesses.push(w)
      if (witnesses.length===4) break
    }
    const initial = this.lastTopic < 0
    this.lastTopic = initial ? Math.floor(this.random() * disputes.length) :
      (this.lastTopic + 1 + Math.floor(this.random() * (disputes.length - 1))) % disputes.length
    this.current = { first, second, witnesses, center, since: this.now, phase: 'argument', helped: false,
      serious: initial || (!this.previousVisit && this.random() < .72), script: disputes[this.lastTopic] }
    this.previousVisit = false
    for (const w of [first, second, ...witnesses]) this.cast.add(w)
  }
  // 每支縱隊裡前面的人走到最內側。避開台階、上下層、欄杆和在場的人。
  private dispatch(c: Case, viewer: Vec2) {
    const along = bearing(c.first.pos, c.second.pos), y = c.first.y
    const side = Math.sin(bearing(c.center, viewer) - along) > 0 ? -1 : 1
    const stage = c.first.circuit && c.second.circuit
    const clear = (p: Vec2, radius: number) => dist(viewer,p) > .9 &&
      !this.people.some(w => Math.abs(w.y-y) < .9 && dist(w.pos,p) < radius)
    for (const sign of [side,-side]) {
      const origin = offset(c.center, along + sign * Math.PI/2, stage ? .99 : 1.46)
      if (!clear(origin,.81) || !this.pavement.canStep(origin,y) || !this.pavement.reachable(origin,c.center,y)) continue
      const lanes: CrewRoute[][] = []
      for (const direction of [-1,1]) {
        const count = direction < 0 ? 4 : 3
        for (const bend of [0,.33,.68,1.04]) {
          const heading = along + (direction < 0 ? Math.PI : 0) + sign*direction*bend
          let floor = walkHeight(origin.x,origin.z,y), length = 0
          const heights: number[] = [floor]
          for (let i=1; i<=48; i++) {
            const p = offset(origin,heading,i*.25)
            if ((p.x>84 && p.x<93 && p.z>1.15 && p.z<3.5) || dist(viewer,p)<.85 || !this.pavement.canStep(p,floor)) break
            floor = walkHeight(p.x,p.z,floor)
            if (Math.abs(floor-y)>1.2) break
            heights.push(floor)
            length = i
          }
          // 先確認整隊起點與停點才加入碰撞及繪製，窄巷不會冒出半隊。
          const lane: CrewRoute[] = []
          for (let i=0; i<count; i++) {
            const rank = i + (direction > 0 ? 1 : 0)
            const stop = offset(origin,heading,rank*.95)
            const step = length - (count-1-i)*4
            if (step < 21 || !clear(stop,.8)) break
            const from = offset(origin,heading,step*.25)
            if (!clear(from,.8) || !this.pavement.reachable(origin,from,y)) break
            lane.push({from,stop,floor:heights[step]})
          }
          if (lane.length === count) { lanes.push(lane); break }
        }
      }
      if (lanes.length !== 2) continue
      const routes = lanes.flat()
      if (routes.some((r,i)=>routes.slice(0,i).some(q=>dist(r.stop,q.stop)<.8 || dist(r.from,q.from)<.8))) continue
      c.arrival = routes
      this.crew.forEach((w,i) => {
        const r = routes[i]
        Object.assign(w.pos,r.from)
        w.y = r.floor
        w.yaw = bearing(r.from,r.stop)
        w.gaze = w.distance = w.speed = w.stalled = w.gestureProgress = 0
        w.snapshot()
        this.people.push(w)
        this.cast.add(w)
      })
      this.previousVisit = true
      return
    }
  }
  tick(time: number, v: Witness, enabled: boolean) {
    this.now = time
    if (!this.current && enabled && time >= this.next) this.start(v)
    const c = this.current
    if (!c) return
    const age = time - c.since
    if (c.phase === 'argument' && age >= 8.7) {
      if (c.serious) this.dispatch(c, v)
      this.change(c, c.arrival ? 'called' : 'peace')
    } else if (c.phase === 'called') {
      if (dist(this.director.pos, c.arrival![0].stop) < .13) this.change(c, 'meeting')
      else if (age > 8) this.change(c, 'peace')
    } else if ((c.phase === 'meeting' && age > 14.5) || (c.phase === 'peace' && age > 9) || (c.phase === 'warning' && age > 7)) {
      this.disperse(c)
    } else if (c.phase === 'return' && (this.crew.every((w,i) => dist(w.pos,c.arrival![i].from)<.45) || age > 13)) this.finish()
  }
  play(w: Walker, v: Witness, dt: number, move: (goal: Vec2, speed: number) => void) {
    const c = this.current!, age = this.now - c.since
    const {first:a, second:b, script:s, witnesses, center, phase, arrival} = c
    const lead = w === this.director
    const route = arrival?.[w.id - DIRECTOR_ID]
    w.text = ''
    w.gaze = 0
    if (route) {
      const returning = phase === 'return'
      const goal = returning ? route.from : route.stop
      if (dist(w.pos,goal) > (returning ? .4 : .11)) {
        move(goal, returning ? 1.9 : 3.45)
        if (lead && phase === 'warning') w.text = line.warn
        else if (lead && phase === 'called' && age > 2) w.text = line.stop
        return
      }
      if (!lead || returning) {
        w.speed = 0
        const look = phase === 'warning' ? v : center
        w.yaw += Math.max(-5*dt,Math.min(5*dt,deltaAngle(bearing(w.pos,look)-w.yaw)))
        w.pose = !returning && (phase === 'warning' || (phase === 'meeting' && age < 2.6 && (w.id === DIRECTOR_ID+2 || w.id === DIRECTOR_ID+5))) ? 'guard' : 'idle'
        w.gaze = Math.sin(this.now*1.3+w.id)*.16
        return
      }
    }
    w.speed = 0
    const target = phase === 'warning' ? v : phase === 'meeting' && age < 5.6 && !lead ? this.director.pos :
      phase === 'peace' && c.helped && age < 2.6 && w === a ? v : w === a ? b.pos : w === b ? a.pos : center
    w.yaw += Math.max(-5*dt, Math.min(5*dt, deltaAngle(bearing(w.pos, target) - w.yaw)))
    w.pose = 'listen'
    if (phase === 'warning') { w.pose = 'guard'; w.text = line.warn; return }
    if (phase === 'argument' || phase === 'called') {
      if (w === a || w === b) {
        const opening = phase === 'argument', rebuttal = age >= 2.9 && age < 5.8
        const speaking = opening && (rebuttal ? w === b : w === a)
        w.pose = speaking ? 'angry' : !opening || age > 5.8 ? 'guard' : 'listen'
        w.gestureProgress = (age % 2.9) / 2.9
        if (speaking) w.text = rebuttal ? s.defend : age < 2.9 ? s.accuse : s.escalate
      } else if (w === witnesses[0] && phase === 'called' && age < 2) {
        w.pose = 'wave'; w.text = line.call
      } else if (w === witnesses[0] && age > 5.8) w.pose = 'phone'
      else if (w === witnesses[1] && age > 3.8) w.pose = 'wave'
      else if (w === witnesses[2]) w.pose = 'guard'
      return
    }
    const settled = phase === 'meeting' ? age - 5.6 : age - 2.6
    if (settled < 0) {
      if (lead && phase === 'meeting') {
        w.pose = age < 2.8 ? 'guard' : 'talk'; w.text = age < 2.8 ? line.stop : line.ask
      } else if (phase === 'peace' && (c.helped ? w === a : w === witnesses[0])) {
        w.pose = 'wave'; w.text = c.helped ? line.thanks : line.help
      }
    } else if (settled < 3 && w === b) { w.pose = 'phone'; w.text = s.clarify }
    else if (settled >= 3 && settled < 6.1 && w === a) { w.pose = 'talk'; w.text = s.apology }
    else if (settled >= 6.1 && lead) { w.pose = 'wave'; w.text = line.clear }
  }
}
