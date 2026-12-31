import { bearing, deltaAngle, dist, type Pavement } from './crowdNav'
import { walkHeight, type Vec2 } from './data'
import type { Walker, Witness } from './crowdSim'
import { disputes, disputeText as line } from './disputeLines'

export const OFFICER_ID = -37
export type Phase = 'argument' | 'called' | 'police' | 'peace' | 'warning' | 'return'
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
  patrol?: { from: Vec2; stop: Vec2 }
}
const offset = (p: Vec2, yaw: number, d: number) => ({x: p.x + d * Math.sin(yaw), z: p.z + d * Math.cos(yaw)})

/** Borrow nearby pedestrians without replacing their routes, destinations or rest timers. */
export class CampusDisputes {
  current: Case | null = null
  private next = 6
  private lastTopic = -1
  private previousPolice = false
  private now = 0
  private readonly cast = new Set<Walker>()
  constructor(private people: Walker[], private pavement: Pavement, readonly officer: Walker, private random: () => number) {}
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
    for (const w of this.cast) if (w !== this.officer) this.release(w)
    if (c.patrol) this.change(c, 'return')
    else this.finish()
  }
  private finish() {
    for (const w of this.cast) this.release(w)
    const i = this.people.indexOf(this.officer)
    if (i >= 0) this.people.splice(i, 1)
    this.current = null
    this.next = this.now + 22 + this.random() * 20
  }
  // Ordinary collisions/hits keep their own recoil, speech and apology controls.
  interrupt(w: Walker, hit: boolean, v: Vec2) {
    const c = this.current
    if (!c || !this.involved(w)) return
    if (w !== this.officer) this.release(w)
    if (w !== this.officer && w !== c.first && w !== c.second) {
      c.witnesses = c.witnesses.filter(o => o !== w)
      return
    }
    if (hit && c.phase !== 'return') {
      if (!c.patrol) this.dispatch(c, v)
      if (c.patrol) {
        for (const o of this.cast) if (o !== this.officer) this.release(o)
        this.change(c, 'warning')
        return
      }
    }
    if (c.phase !== 'return') this.disperse(c)
  }
  private start(viewer: Witness) {
    this.next = this.now + .85
    const pool = this.people.filter(w => !w.conflict && !w.mate && !w.chat && !w.moment && !w.seated && w.role !== 'runner' &&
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
    const witnesses = pool.filter(w => w !== first && w !== second && dist(w.pos, center) < 6.8 &&
      dist(w.pos, center) > 1.6 && this.pavement.reachable(w.pos, center, w.y))
      .sort((a,b) => dist(a.pos, center) - dist(b.pos, center)).slice(0,2)
    const initial = this.lastTopic < 0
    this.lastTopic = initial ? Math.floor(this.random() * disputes.length) :
      (this.lastTopic + 1 + Math.floor(this.random() * (disputes.length - 1))) % disputes.length
    this.current = { first, second, witnesses, center, since: this.now, phase: 'argument', helped: false,
      serious: initial || (!this.previousPolice && this.random() < .72), script: disputes[this.lastTopic] }
    this.previousPolice = false
    for (const w of [first, second, ...witnesses]) this.cast.add(w)
  }
  private dispatch(c: Case, viewer: Vec2) {
    // Approach from the far side of the pair, then retrace a clear strip of real pavement.
    const along = bearing(c.first.pos, c.second.pos), y = c.first.y
    const side = Math.sin(bearing(c.center, viewer) - along) > 0 ? -1 : 1
    const stage = c.first.circuit && c.second.circuit
    for (const sign of [side, -side]) {
      const stop = offset(c.center, along + sign * Math.PI / 2, stage ? .88 : 1.38)
      if (!this.pavement.canStep(stop, y) || !this.pavement.reachable(stop, c.center, y) || dist(viewer, stop) < .95) continue
      if (this.people.some(w => Math.abs(w.y-y) < .9 && dist(w.pos, stop) < .88)) continue
      for (const bend of [Math.PI, 0, sign*.44, Math.PI-sign*.44, sign*1.1, Math.PI-sign*1.1, sign*Math.PI/2]) {
        const heading = along + bend
        let length = 0, floor = walkHeight(stop.x, stop.z, y)
        for (let i = 1; i <= 48; i++) {
          const p = offset(stop, heading, i*.25)
          if (!this.pavement.canStep(p, floor) || dist(viewer, p) < .9) break
          floor = walkHeight(p.x, p.z, floor)
          if (Math.abs(floor - y) > 1.2) break
          length = i*.25
        }
        if (length < 6) continue
        const from = offset(stop, heading, length)
        if (!this.pavement.reachable(stop, from, y) || this.people.some(w => dist(w.pos, from) < 1)) continue
        c.patrol = {from, stop}
        const o = this.officer
        Object.assign(o.pos, from)
        o.y = walkHeight(from.x, from.z, y)
        o.yaw = bearing(from, stop)
        o.gaze = o.distance = o.speed = o.stalled = 0
        o.snapshot()
        this.people.push(o)
        this.cast.add(o)
        this.previousPolice = true
        return
      }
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
      this.change(c, c.patrol ? 'called' : 'peace')
    } else if (c.phase === 'called') {
      if (dist(this.officer.pos, c.patrol!.stop) < .3) this.change(c, 'police')
      else if (age > 8) this.change(c, 'peace')
    } else if ((c.phase === 'police' && age > 14.5) || (c.phase === 'peace' && age > 9) || (c.phase === 'warning' && age > 7)) {
      this.disperse(c)
    } else if (c.phase === 'return' && (dist(this.officer.pos, c.patrol!.from) < .5 || age > 13)) this.finish()
  }
  play(w: Walker, v: Witness, dt: number, move: (goal: Vec2, speed: number) => void) {
    const c = this.current!, age = this.now - c.since
    const {first:a, second:b, script:s, witnesses, center, phase, patrol} = c
    const police = w === this.officer
    w.text = ''
    w.gaze = 0
    if (police && patrol) {
      if (phase === 'return') { move(patrol.from, 1.72); return }
      if (dist(w.pos, patrol.stop) > .28 && phase !== 'police') {
        move(patrol.stop, 3.45)
        if (phase === 'warning') w.text = line.warn
        else if (phase === 'called' && age > 2) w.text = line.stop
        return
      }
    }
    w.speed = 0
    const target = phase === 'warning' ? v : phase === 'police' && age < 5.6 && !police ? this.officer.pos :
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
      return
    }
    const settled = phase === 'police' ? age - 5.6 : age - 2.6
    if (settled < 0) {
      if (police && phase === 'police') {
        w.pose = age < 2.8 ? 'guard' : 'talk'; w.text = age < 2.8 ? line.stop : line.ask
      } else if (phase === 'peace' && (c.helped ? w === a : w === witnesses[0])) {
        w.pose = 'wave'; w.text = c.helped ? line.thanks : line.help
      }
    } else if (settled < 3 && w === b) { w.pose = 'phone'; w.text = s.clarify }
    else if (settled >= 3 && settled < 6.1 && w === a) { w.pose = 'talk'; w.text = s.apology }
    else if (settled >= 6.1 && police) { w.pose = 'wave'; w.text = line.clear }
  }
}
