import { westEnabled } from './westWalk'
import { TRACK, managementRoutes, walkHeight, type Vec2 } from './data'
import { worldRails, type RailIndex } from './railCollision'
import { insideSolid, isWalkable, type Obstacle } from './geometry'
import type { CampusZone } from './crowdLines'
import { guardLane } from './gateWalk'
import map from './crowdRoads.json'

export type Stop = keyof typeof map.stops
export const dist = (p: Vec2, q: Vec2) => Math.hypot(q.x - p.x, q.z - p.z)
export const bearing = (p: Vec2, q: Vec2) => Math.atan2(q.x - p.x, q.z - p.z)
export const deltaAngle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x))
const point = ([x, z]: number[]): Vec2 => ({ x, z })
export const stops = Object.fromEntries(Object.entries(map.stops).map(([key, v]) => [key, point(v)])) as Record<Stop, Vec2>
export function nearestStop(p: Vec2): Stop {
  let best: Stop = Object.keys(stops)[0] as Stop
  let bestDistance = Infinity
  for (const key of Object.keys(stops) as Stop[]) {
    const d = dist(p, stops[key])
    if (d < bestDistance) {
      best = key
      bestDistance = d
    }
  }
  return best
}
interface Edge {
  to: Stop
  path: Vec2[]
  length: number
}
const graph = new Map<Stop, Edge[]>()
function link(a: Stop, b: Stop, path: Vec2[]) {
  if (!graph.has(a)) graph.set(a, [])
  const length = path.reduce((n, p, i) => n + dist(p, i ? path[i - 1] : stops[a]), 0)
  graph.get(a)!.push({ to: b, path, length })
}
for (const r of map.roads) {
  const a = r.a as Stop,
    b = r.b as Stop,
    path = r.path.map(point)
  link(a, b, [...path, stops[b]])
  link(b, a, [...path.reverse(), stops[a]])
}
if (westEnabled) {
  const viaC = managementRoutes.shortcut.filter((_, i, a) => i > 0 && i < a.length-1 && i % 3 === 0)
  link('back','fountain',[...viaC,stops.fountain])
  link('fountain','back',[...viaC.reverse(),stops.back])
}
// Dijkstra 只在下一堂課改變目的地時執行。所有旅客共用同一條路的不可變座標。
const cache = new Map<string, Vec2[]>()
export function route(a: Stop, b: Stop): Vec2[] {
  const id = a + ':' + b
  const found = cache.get(id)
  if (found) return found
  const costs = new Map<Stop, number>([[a, 0]])
  const prev = new Map<Stop, { parent: Stop; edge: Edge }>()
  const open = new Set<Stop>([a])
  while (open.size) {
    let cur: Stop = a,
      min = Infinity
    for (const k of open)
      if (costs.get(k)! < min) {
        cur = k
        min = costs.get(k)!
      }
    if (cur === b) break
    open.delete(cur)
    for (const e of graph.get(cur) ?? []) {
      if (min + e.length >= (costs.get(e.to) ?? Infinity)) continue
      costs.set(e.to, min + e.length)
      prev.set(e.to, { parent: cur, edge: e })
      open.add(e.to)
    }
  }
  const path: Vec2[] = []
  for (let k = b; k !== a; ) {
    const r = prev.get(k)
    if (!r) throw new Error(`Unreachable campus route ${id}`)
    path.unshift(...r.edge.path)
    k = r.parent
  }
  cache.set(id, path)
  return path
}
export function zone(p: Vec2): CampusZone {
  if (p.z > 150) return 'square'
  if (p.x < -231) return 'gate'
  if (p.x < -177) return 'tunnel'
  if (p.x < -80 && p.z < -19) return 'library'
  if (p.x < -80) return 'admin'
  if (p.x < 90) return 'square'
  if (p.x < 157) return 'hall'
  if (p.x < 245) return 'field'
  return 'media'
}
// 半圓 + 直道，與 world.ts 的跑道中心、旋轉與寬度共用資料。
export function trackPath(lane: number): Vec2[] {
  const a = (TRACK.len - TRACK.w) / 2,
    r = TRACK.w / 2 - (TRACK.lane * (lane + 0.5)) / 5
  const c = Math.cos(TRACK.rot),
    s = Math.sin(TRACK.rot),
    out: Vec2[] = []
  for (const side of [1, -1])
    for (let i = 0; i <= 20; i++) {
      const th = Math.PI * (i / 20 - 0.5),
        x = side * (a + r * Math.cos(th)),
        z = side * r * Math.sin(th)
      out.push({ x: TRACK.x + x * c + z * s, z: TRACK.z - x * s + z * c })
    }
  return out
}
const key = (x: number, z: number) => x * 4096 + z
export class Pavement {
  private readonly grid = new Map<number, Obstacle[]>()
  readonly rails?: RailIndex
  constructor(obstacles: Obstacle[]) {
    this.rails = worldRails.get(obstacles)
    for (const o of [
      ...obstacles,
      ...guardLane,
      { x: -54, z: -43, r: 2.45 },
      ...(westEnabled ? [] : [-20.5, -17.5, -15].map((x) => ({ x, z: -47.85, r: 0.94 }))),
    ]) {
      const r = o.r + 0.5
      for (let x = Math.floor((o.x - r) / 4); x <= Math.floor((o.x + r) / 4); x++)
        for (let z = Math.floor((o.z - r) / 4); z <= Math.floor((o.z + r) / 4); z++) {
          const k = key(x, z)
          if (!this.grid.has(k)) this.grid.set(k, [])
          this.grid.get(k)!.push(o)
        }
    }
  }
  clear(p: Vec2, floor?: number) {
    const objects = this.grid.get(key(Math.floor(p.x / 4), Math.floor(p.z / 4)))
    if (objects) for (const o of objects) if ((p.x - o.x) ** 2 + (p.z - o.z) ** 2 < (o.r + 0.29) ** 2) return false
    if (this.rails?.contains(p, floor ?? walkHeight(p.x,p.z))) return false
    return isWalkable(p, 0.29)
  }
  canStep(p: Vec2, y: number) {
    return this.clear(p,y) && Math.abs(walkHeight(p.x, p.z, y) - y) < 0.48
  }
  // 近身互動除視線外也要檢查實體欄杆和高障礙，矮椅則不擋手。
  reachable(a: Vec2, b: Vec2, floor: number) {
    if (this.rails && dist(this.rails.move(a, b, floor, false), b) > 0.001) return false
    const n = Math.ceil(dist(a, b) / 0.16)
    for (let i = 1; i < n; i++) {
      const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n
      if (insideSolid({ x, z }, 0.02)) return false
      const objects = this.grid.get(key(Math.floor(x / 4), Math.floor(z / 4)))
      if (objects) for (const o of objects) {
        if ((o.h ?? Infinity) < 1 || (o.minFloor ?? -Infinity) > floor) continue
        if ((x-o.x)**2 + (z-o.z)**2 < (o.r + 0.03)**2) return false
      }
    }
    return true
  }
  // 禁止隔著建築與牆角交談；校園地形落差另由呼叫端檢查。
  sight(a: Vec2, b: Vec2) {
    const n = Math.ceil(dist(a, b) * 2.6)
    for (let i = 1; i < n; i++) if (insideSolid({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }, 0.05)) return false
    return true
  }
}
