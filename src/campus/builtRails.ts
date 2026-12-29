import { landing } from './managementWay'
import * as THREE from 'three'
import type { Rail } from './railCollision'
import {
  BANK_LEN,
  BANK_TOE,
  BUILDINGS,
  DECK_2F,
  DECK_EAST,
  DECK_FRONT,
  DECK_H,
  GATE_OPEN_HALF,
  GATE_UF,
  J_FACE,
  JR,
  PATHS,
  SPLIT_EDGE,
  SPLIT_LEN,
  STAIR_PARTS,
  TUNNEL_AXIS,
  TUNNEL_GATE_D,
  TUNNEL_HALF,
  audBase,
  bankProject,
  bankTop,
  frameToWorld,
  groundHeight,
  shiftDorm,
  stairBase,
  stairH0,
  splitPoint,
} from './data'
import { distToPolyline } from './geometry'
import { westEnabled } from './westWalk'

type Point = { x: number; z: number }

/**
 * Native model rails only.  The survey .bin sections have their own geometry and
 * are deliberately not represented here while the survey replacement is active.
 */
const surveyActive = typeof location === 'undefined' || new URLSearchParams(location.search).get('campus') !== 'original'

function add(out: Rail[], a: Point, ya: number, b: Point, yb: number, halfWidth: number): void {
  out.push([a.x, ya, a.z, b.x, yb, b.z, halfWidth])
}

function horizontal(out: Rail[], a: Point, b: Point, y: number, halfWidth: number): void {
  add(out, a, y, b, y, halfWidth)
}

function framePoint(frame: { o: Point; u: Point; n: Point }, u: number, d: number): Point {
  return frameToWorld(frame, u, d)
}

function rampPoint(a: Point, b: Point, t: number, lateral: Point, offset: number, localY: number, yA: number, yB: number, length: number): { p: Point; y: number } {
  const d = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const x = t - length / 2
  const theta = Math.atan2(yB - yA, length)
  return {
    p: { x: (a.x + b.x) / 2 + d.x * x + lateral.x * offset, z: (a.z + b.z) / 2 + d.z * x + lateral.z * offset },
    y: (yA + yB) / 2 + Math.sin(theta) * x + Math.cos(theta) * localY,
  }
}

function rampRails(out: Rail[]): void {
  const a = { x: 201.6, z: 216.4 }
  const b = { x: 190.2, z: 200.6 }
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const d = { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  const lateral = { x: -d.z, z: d.x }
  const yA = groundHeight(a.x, a.z)
  const yB = groundHeight(b.x, b.z)
  for (const [offset, localY] of [[1.5, 2.45], [1.5, 1.95], [-1.5, 1.05]] as [number, number][]) {
    const p0 = rampPoint(a, b, 0, lateral, offset, localY, yA, yB, length)
    const p1 = rampPoint(a, b, length, lateral, offset, localY, yA, yB, length)
    add(out, p0.p, p0.y + 0.03, p1.p, p1.y + 0.03, 0.03)
  }
}

function auditoriumRails(out: Rail[]): void {
  const y0 = audBase()
  const h = 4.2
  const mainLine = (z: number) => (z < -31 ? ((z + 34.6) / 3.6) * (h / 2) : z < -29.6 ? h / 2 : h / 2 + ((z + 29.6) / 3.6) * (h / 2))
  const mainWallTop = (z: number) => z < -31
    ? y0 + 1.1 + ((z + 34.6) / 3.6) * (h / 2 + 1.0 - 1.1)
    : z < -29.6
      ? y0 + h / 2 + 1.0
      : y0 + h / 2 + 1.0 + ((z + 29.6) / 3.6) * (h / 2 + 1.05 - 1.0)
  for (const [za, zb] of [[-34.4, -31], [-31, -29.6], [-29.6, -26.1]] as [number, number][]) {
    add(out, { x: 101.5, z: za }, y0 + mainLine(za) + 0.985, { x: 101.5, z: zb }, y0 + mainLine(zb) + 0.985, 0.035)
  }
  // The generated stair-side walls are the walkable-edge guardrails, not air walls.
  for (const x of [98.5, 104.45])
    add(out, { x, z: -34.6 }, mainWallTop(-34.6), { x, z: -26 }, mainWallTop(-26), x === 98.5 ? 0.2 : 0.15)

  const side = STAIR_PARTS.find(s => s.id === 'side-flight')!
  const sh0 = stairH0(side)
  add(out, { x: 88.5, z: -47.5 }, y0 + sh0 + 1.035, { x: 95.9, z: -47.5 }, y0 + h + 0.985, 0.035)
  const sideWallTop = (x: number) => y0 + sh0 + 1.05 + ((x - 88.4) / 7.5) * (h - sh0)
  add(out, { x: 88.4, z: -45.4 }, sideWallTop(88.4), { x: 96.3, z: -45.4 }, sideWallTop(96.3), 0.2)
  add(out, { x: 88.4, z: -49.6 }, sideWallTop(88.4), { x: 100, z: -49.6 }, sideWallTop(100), 0.2)
  const platformTop = y0 + h + 1.05
  add(out, { x: 96.1, z: -45.0 }, platformTop, { x: 96.1, z: -41.8 }, platformTop, 0.2)
  add(out, { x: 95.9, z: -41.95 }, platformTop, { x: 100, z: -41.95 }, platformTop, 0.15)
  add(out, { x: 99.85, z: -49.4 }, platformTop, { x: 99.85, z: -44.5 }, platformTop, 0.15)
  add(out, { x: 100.15, z: -41.95 }, platformTop, { x: 104.45, z: -41.95 }, platformTop, 0.15)
  add(out, { x: 100.15, z: -44.35 }, platformTop, { x: 104.45, z: -44.35 }, platformTop, 0.15)
}

function tunnelFloor(s: number): number {
  const raw: number[] = []
  for (let t = -4; t <= TUNNEL_AXIS.len + 6; t += 1) {
    const p = frameToWorld(TUNNEL_AXIS, 0, t)
    raw.push(groundHeight(p.x, p.z))
  }
  const smoothed = raw.map((_, i) => {
    let sum = 0
    let count = 0
    for (let k = -2; k <= 2; k++) {
      if (raw[i + k] === undefined) continue
      sum += raw[i + k]
      count++
    }
    return sum / count
  })
  const x = Math.max(0, Math.min(smoothed.length - 1.001, s + 4))
  const i = Math.floor(x)
  return smoothed[i] + (smoothed[i + 1] - smoothed[i]) * (x - i)
}

function tunnelRails(out: Rail[]): void {
  const start = (u: number) => u * Math.tan(TUNNEL_AXIS.skew)
  for (const side of [-1, 1]) {
    const u = side * TUNNEL_HALF
    const s0 = start(u)
    const a = frameToWorld(TUNNEL_AXIS, u, s0)
    const b = frameToWorld(TUNNEL_AXIS, u, TUNNEL_AXIS.len)
    add(out, a, tunnelFloor(s0) + 1.07, b, tunnelFloor(TUNNEL_AXIS.len) + 1.07, 0.06)
  }
  const gy = groundHeight(GATE_UF.o.x, GATE_UF.o.z)
  for (const side of [-1, 1]) {
    const u = side * (GATE_OPEN_HALF - 0.015)
    const a = framePoint(GATE_UF, u, 0.25)
    const b = framePoint(GATE_UF, u, TUNNEL_GATE_D - 0.02)
    horizontal(out, a, b, gy + 1.07, 0.06)
  }
}

function worldNativeRails(out: Rail[]): void {
  rampRails(out)
  if (westEnabled) {
    const {x,half,start,end,top,bottom}=landing
    for (const side of [-1,1]) {
      const u=x+side*(half-.045)
      out.push([u,top+1,start,u,bottom+1,end,.04])
    }
  }

  // Northern edge of the native She-Wo timber deck.
  const x0 = -35
  const x1 = -24
  const z = -51.5
  const deckY = groundHeight((x0 + x1) / 2, (-51.5 - 43) / 2)
  horizontal(out, { x: x0, z }, { x: x1, z }, deckY + 1.29, 0.04)

  // These three native objects are removed by the court survey section.
  if (!surveyActive) {
    const r = BUILDINGS.find(b => b.id === 'R')
    if (r) {
      const base = Math.min(...r.pts.map(p => groundHeight(p.x, p.z))) + (r.groundH ?? 0)
      const floors = Math.floor((r.h - (r.groundH ?? 0)) / 3.8) - 1
      const xA = r.box.x0 + 1
      const xB = r.box.x0 + 33
      for (let f = 1; f <= floors; f++) {
        const y = base + f * 3.8
        const depth = 0.8 + Math.max(0, 2 - f) * 0.6
        horizontal(out, { x: xA, z: r.box.z0 - depth + 0.06 }, { x: xB, z: r.box.z0 - depth + 0.06 }, y + 1.1, 0.06)
      }

      const yR = Math.min(...r.pts.map(p => groundHeight(p.x, p.z)))
      const y2 = yR + (r.groundH ?? 4.4)
      horizontal(out, { x: -27, z: -38.36 }, { x: 5.4, z: -38.36 }, y2 + 1.1, 0.14)
      const xs0 = -3.7
      const xs1 = -1.9
      const zb = -46.2
      const zt = -40.4
      const y0 = groundHeight((xs0 + xs1) / 2, zb)
      const rise = y2 - y0
      for (const x of [xs0 + 0.12, xs1 - 0.12]) {
        add(out, { x, z: zb }, y0 + 1.12, { x, z: zt }, y0 + rise + 1.12, 0.12)
      }
      horizontal(out, { x: xs0 + 0.12, z: zt }, { x: xs0 + 0.12, z: -38.5 }, y2 + 1.22, 0.12)
    }
  }
}

function jPodiumAndFrontRails(out: Rail[]): void {
  const J = BUILDINGS.find(b => b.id === 'J')
  const base = J ? Math.min(...J.pts.map(p => groundHeight(p.x, p.z))) : groundHeight(J_FACE.o.x, J_FACE.o.z)
  const podiumTop = base + 5.6
  const p0 = framePoint(J_FACE, -J_FACE.len + 0.2, 2.4 + 0.12)
  const p1 = framePoint(J_FACE, -3.1, 2.4 + 0.12)
  horizontal(out, p0, p1, podiumTop + 1.078, 0.028)

  const part = (id: string) => STAIR_PARTS.find(s => s.id === id)!
  const gs = part('gs-1')
  const gsMid = part('gs-mid')
  const gsBase = stairBase(gs)
  const lo = gsBase + gs.h0
  const hi = gsBase + gs.h1
  const landY = gsBase + gsMid.h0
  for (const [u, toBack] of [[gs.x0 + 0.06, false], [gs.x1 - 0.06, true]] as [number, boolean][]) {
    const points: [number, number][] = [[gs.z0 + 0.05, lo], [gs.z1, hi]]
    if (toBack) points.push([gsMid.z1 - 0.05, landY])
    for (let i = 1; i < points.length; i++) {
      const [da, ya] = points[i - 1]
      const [db, yb] = points[i]
      add(out, framePoint(GATE_UF, u, da), ya + 0.982, framePoint(GATE_UF, u, db), yb + 0.982, 0.032)
    }
  }

  const solid = (s: typeof gs) => {
    const u0 = Math.min(s.x0, s.x1)
    const u1 = Math.max(s.x0, s.x1)
    const low = gsBase + Math.min(s.h0, s.h1)
    const high = gsBase + Math.max(s.h0, s.h1)
    const xl = s.h0 <= s.h1 ? s.x0 : s.x1
    const xh = s.h0 <= s.h1 ? s.x1 : s.x0
    const line = (u: number) => (xh === xl ? high : low + ((high - low) * (u - xl)) / (xh - xl))
    add(out, framePoint(GATE_UF, u0, s.z0 + 0.1), line(u0) + 1.032, framePoint(GATE_UF, u1, s.z0 + 0.1), line(u1) + 1.032, 0.032)
  }
  solid(part('gs-2'))
  solid(part('gs-top'))

  const top = gsBase + part('gs-top').h0
  for (const d of [part('gs-top').z0 + 0.04, part('gs-top').z1 - 0.04])
    horizontal(out, framePoint(GATE_UF, part('gs-top').x0 + 0.02, d), framePoint(GATE_UF, part('gs-top').x1 - 0.12, d), top + 2.72, 0.06)

  // J west ramp: one top rail per generated wall tier.
  const ramp = part('jr-ramp')
  const rampBase = stairBase(ramp)
  const yTop = rampBase + JR.rise
  const Dp = JR.d0 - 0.5
  const PL = 1.05
  const PH = 0.9
  const CAP = 0.2
  const PITCH = PH + CAP
  const sw = (u: number) => {
    const p = framePoint(J_FACE, u, Dp - 0.3)
    return groundHeight(p.x, p.z)
  }
  const hAt = (u: number) => rampBase + (u >= JR.foot ? 0 : u <= JR.top ? JR.rise : (JR.rise * (JR.foot - u)) / (JR.foot - JR.top))
  const tiersAt = (u: number) => Math.max(1, Math.ceil((hAt(u) + 1.0 - sw(u) - PL) / PITCH - 0.05))
  const dK = (k: number) => Dp + 0.08 + 0.12 * (k - 1)
  const w0 = JR.end - 0.3
  const cuts: number[] = []
  for (let u = JR.foot; u > w0 + 0.6; u -= 2.7) cuts.push(u)
  cuts.push(w0)
  for (let i = 0; i + 1 < cuts.length; i++) {
    const ub = cuts[i]
    const ua = cuts[i + 1]
    const n = tiersAt(ua)
    const topOffset = PL + n * PITCH
    const dr = dK(n) + 0.07
    const ga = sw(ua)
    const gb = sw(ub)
    add(out, framePoint(J_FACE, ua + 0.08, dr), ga + topOffset + 0.482, framePoint(J_FACE, ub - 0.08, dr), gb + topOffset + 0.482, 0.03)
  }

  // J west entrance stair and landing, matching the two rail polylines in gateFront.ts.
  const stair = part('jr-stair')
  const yUp = rampBase + JR.up
  const wy = (d: number) => d <= JR.stairD1 ? yTop + ((yUp - yTop) * (d - JR.d1)) / (JR.stairD1 - JR.d1) : yUp
  const rails: [number, number, number, number][] = [
    [stair.x0 - 0.15, JR.d1 + 0.2, stair.x0 - 0.15, JR.upD1 + 0.15],
    [stair.x0 - 0.15, JR.upD1 + 0.15, stair.x1 - 0.1, JR.upD1 + 0.15],
  ]
  for (const [ua, da, ub, db] of rails)
    add(out, framePoint(J_FACE, ua, da), wy(da) + 1.085, framePoint(J_FACE, ub, db), wy(db) + 1.085, 0.035)

  // Street-side J ramp rails, including the separate gate-frame section.
  const jRail = (frame: { o: Point; u: Point; n: Point }, u0: number, u1: number, d: number) => {
    const a = framePoint(frame, u0, d)
    const b = framePoint(frame, u1, d)
    add(out, a, groundHeight(a.x, a.z) + 0.14 + 1.08, b, groundHeight(b.x, b.z) + 0.14 + 1.08, 0.03)
  }
  jRail(J_FACE, -4, 0, -4.9)
  jRail(GATE_UF, -24.4, -19.4, -4.9)
}

function busRail(out: Rail[]): void {
  const road = PATHS.find(p => p.id === 'muzha-w')
  if (!road) return
  const curb = (u: number) => {
    for (let d = -34; d < -4; d += 0.1) {
      const p = framePoint(GATE_UF, u, d)
      if (distToPolyline(p, road.pts) <= road.w / 2) return d - 0.1
    }
    return -20.7
  }
  const dAt = (u: number) => curb(u) - 0.32
  const yAt = (u: number) => {
    const p = framePoint(GATE_UF, u, dAt(u))
    return groundHeight(p.x, p.z) + 0.14 + 1.03
  }
  for (let u = 4; u < 13.6 - 0.01; u += 1.2) {
    const ub = Math.min(13.6, u + 1.2)
    add(out, framePoint(GATE_UF, u, dAt(u)), yAt(u), framePoint(GATE_UF, ub, dAt(ub)), yAt(ub), 0.03)
  }
}

function legacyWestRails(out: Rail[]): void {
  // addDeck2F() — omitted whenever the west survey replacement is active.
  if (DECK_2F.length) {
    const top = DECK_H + 0.02
    const outward = (a: Point, b: Point): Point => {
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
      let n = { x: (b.z - a.z) / length, z: -(b.x - a.x) / length }
      const m = { x: (a.x + b.x) / 2 + n.x * 0.6, z: (a.z + b.z) / 2 + n.z * 0.6 }
      const inside = DECK_2F.some((p, i) => {
        const q = DECK_2F[(i + 1) % DECK_2F.length]
        return (p.z > m.z) !== (q.z > m.z) && m.x < ((q.x - p.x) * (m.z - p.z)) / (q.z - p.z) + p.x
      })
      if (inside) n = { x: -n.x, z: -n.z }
      return n
    }
    const addDeckRail = (a: Point, b: Point) => {
      const n = outward(a, b)
      const aa = { x: a.x - n.x * 0.15, z: a.z - n.z * 0.15 }
      const bb = { x: b.x - n.x * 0.15, z: b.z - n.z * 0.15 }
      horizontal(out, aa, bb, top + 1.085, 0.035)
    }
    const [p0, f1, f2, f3, f4, f5, w13] = DECK_FRONT
    addDeckRail(p0, f1)
    addDeckRail(f2, f3)
    addDeckRail(f3, f4)
    addDeckRail(f4, f5)
    // The remaining rotunda rails are generated from the same data as world.ts.
    const rotunda = (lx: number, lz: number): Point => {
      const yaw = Math.atan2(0.492, 0.87)
      const c = Math.cos(yaw)
      const s = Math.sin(yaw)
      return { x: -84 + lx * c + lz * s, z: -32 - lx * s + lz * c }
    }
    addDeckRail(f5, w13)
    addDeckRail(w13, rotunda(-7.2, 0))
    addDeckRail(rotunda(7.2, 0), DECK_EAST[0])
    addDeckRail(DECK_EAST[0], DECK_EAST[1])
  }

  // Native upper shop edge (addTunnelExitTerrace()).
  const shopStart = 19
  const shopEnd = SPLIT_LEN - 0.5
  const upAt = (s: number) => {
    const p = splitPoint(s, SPLIT_EDGE + 0.05)
    return groundHeight(p.x, p.z)
  }
  for (let s = shopStart; s < shopEnd; s += 2) {
    const e = Math.min(shopEnd, s + 2)
    const a = splitPoint(s, SPLIT_EDGE + 0.2)
    const b = splitPoint(e, SPLIT_EDGE + 0.2)
    add(out, a, upAt(s) + 1.14, b, upAt(e) + 1.14, 0.04)
  }

  // D2 green canopy stairs (addTunnelExitTerrace()).
  const start = shiftDorm({ x: -133.8 + -0.821 * 2.6, z: 20.2 + 0.573 * 2.6 })
  const dir = { x: -0.821, z: 0.573 }
  const lateral = { x: -dir.z, z: dir.x }
  const length = 17
  const liftBase = shiftDorm({ x: -133.8, z: 20.2 })
  const top = bankTop(bankProject(liftBase.x, liftBase.z).t) + 0.15
  const rise = Math.max(6.5, top - groundHeight(start.x + dir.x * length, start.z + dir.z * length))
  for (const side of [-1.05, 1.05]) {
    for (let k = 0; k < 4; k++) {
      const x0 = (k * length) / 4
      const x1 = ((k + 1) * length) / 4
      const a = { x: start.x + dir.x * x0 + lateral.x * side, z: start.z + dir.z * x0 + lateral.z * side }
      const b = { x: start.x + dir.x * x1 + lateral.x * side, z: start.z + dir.z * x1 + lateral.z * side }
      add(out, a, top - (rise * x0) / length + 1.03, b, top - (rise * x1) / length + 1.03, 0.03)
    }
  }

  // Native slope-toe low wall (addDormBank()).
  const acc: number[] = [0]
  for (let i = 1; i < BANK_TOE.length; i++) acc.push(acc[i - 1] + Math.hypot(BANK_TOE[i].x - BANK_TOE[i - 1].x, BANK_TOE[i].z - BANK_TOE[i - 1].z))
  const at = (t: number): Point => {
    let i = 1
    while (i < BANK_TOE.length - 1 && acc[i] < t) i++
    const a = BANK_TOE[i - 1]
    const b = BANK_TOE[i]
    const span = acc[i] - acc[i - 1] || 1
    const u = Math.max(0, Math.min(1, (t - acc[i - 1]) / span))
    return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }
  }
  const lift = shiftDorm({ x: -133.8, z: 20.2 })
  for (let t = 0; t < BANK_LEN - 0.3; t += 2) {
    const a = at(t)
    const b = at(Math.min(BANK_LEN, t + 2))
    const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
    if (Math.hypot(mid.x - lift.x, mid.z - lift.z) < 3) continue
    add(out, a, groundHeight(a.x, a.z) + 0.65, b, groundHeight(b.x, b.z) + 0.65, 0.15)
  }
}

export function builtRails(scene: THREE.Scene): Rail[] {
  const out: Rail[] = []
  // Only native fence meshes still attached after the survey swap.
  for (const group of scene.children) {
    if (group.name === 'obj:m-ramp') {
      for (const part of group.children) if (part.userData.railSpans) out.push(...part.userData.railSpans)
    }
    if (!group.name.startsWith('obj:fence-')) continue
    const spans = group.children[0]?.userData.railSpans as Rail[] | undefined
    if (spans) out.push(...spans)
  }
  worldNativeRails(out)
  jPodiumAndFrontRails(out)
  auditoriumRails(out)
  tunnelRails(out)
  busRail(out)
  if (!westEnabled) legacyWestRails(out)
  return out
}
