import { studioFloor, slideGlass } from './studioWall'
import type { Vec2 } from './data'

// Reference frame of zone_c/47. u descends to the round studio, v points to the planter.
const x0 = 75.118 - 172, z0 = -67.842 + 40
const c = 0.87830103, s = 0.47810804
export function plazaPoint(u: number, v: number) {
  return { x: x0 + c*u + s*v, z: z0 - s*u + c*v }
}
export function plazaLocal(x: number, z: number) {
  return { u: (x-x0)*c - (z-z0)*s, v: (x-x0)*s + (z-z0)*c }
}
const datum = 7.85
export const terrace = 18.35 + datum
const radius = 0.26
export const terraceLamp = { u: 1.5, v: -0.64, baseRadius: 0.172 } as const
// The model uses two different tread depths and a level landing, not a continuous ramp.
function tread(u: number) {
  if (u < 2.56) return terrace - Math.floor(u * 9 / 2.56) * (1.38 / 9)
  if (u < 3.42) return 16.97 + datum
  return 16.97 + datum - Math.floor((u - 3.42) * 9 / 2.98) * (1.28 / 9)
}

// Endpoints of zone_c/47, and the cut edges of the radial paving, zone_c/41.
export const brickEnds = [
  {foot:6.404, rim:8.4, edge:.903, grade:.158/5.412},
  {foot:24.70, rim:21.905, edge:1.165, grade:-.158/5.411},
]
export const brickLevel = (u:number,rim:number,grade:number) => 23.571 + (u-rim)*grade
function brickFoot(u:number,v:number) {
  for (const {foot,rim,edge,grade} of brickEnds) {
    const t=(u-foot)/(rim-foot)
    if (t>=0 && t<=1 && v>=0 && v<=edge+(.26-edge)*t) return brickLevel(u,rim,grade)
  }
  return undefined
}

// Offset profile of the planter along the public side of the stairs (zone_c/42,43).
const bed: [number, number][] = [
  [-0.55,2.88],[2.85,3.06],[3.5,3.46],[3.95,3.96],[4.4,4.26],
  [4.9,4.46],[5.5,4.51],[6,4.36],[6.4,4.01],[6.6,3.56],[6.55,2.96],[6.3,2.36],[6.1,1.81],
]
function inPlanter(u: number, v: number) {
  if (u > 7 || v > 4.9 || v < 1.55 || u < -0.55) return false
  for (let i=1; i<bed.length; i++) {
    const [a,b] = bed[i-1], [x,z] = bed[i]
    const du=x-a, dv=z-b
    const t=Math.min(1, Math.max(0, ((u-a)*du+(v-b)*dv)/(du*du+dv*dv)))
    if ((u-a-t*du)**2 + (v-b-t*dv)**2 < radius**2) return true
    if (u >= a && u <= x && v < b + (u-a)*dv/du) return true
  }
  return false
}

// zone_c/40 is a single tiled deck above the studio. The original height grid
// was generated from the paving below it and ends exactly at the last tread.
export const deckEnd = 35.94, deckFront = 1.61
const tables = [[10.60,1.36,.84],[15,2.16,.93],[20.50,1.36,.97]]
const doorBays = [[4.26,7.77],[13.18,16.69],[22.12,25.63],[31.06,34.59]]
function upperGallery(u: number, v: number, feet?: number) {
  if (u < 0 || u > 36.1 || v < -6.3 || v > 5.2) return undefined
  if (v <= -3.5) {
    if (v >= -6.24+radius && doorBays.some(([a,b]) => u > a+radius && u < b-radius)) return terrace
    return null
  }
  // Turn around the end of the inner handrail, not through the parapet.
  if (u > 31.104 && v < 1.87) {
    return u < deckEnd-.10-radius && v < deckFront-radius ? terrace : null
  }
  if (u >= 31.104-radius && u <= 31.104 && v > -.5 && v <= .27) return terrace
  // The lower studio and this circular terrace overlap in plan. Do not
  // promote visitors entering the glass room to the roof, even on a jump.
  if (u > 8.27 && u < 22.04) {
    if (feet === undefined ? v > -1.95 : feet < 25.4) return undefined
    if ((u-15.152)**2 + (v+1.939)**2 < (7-.20-radius)**2) {
      for (const [x,z,r] of tables) if ((u-x)**2+(v-z)**2 < (r+radius)**2) return null
      return terrace
    }
    if (v > -.49) return null
  }
  if (u >= 8.27 && v <= -.49) return terrace
  return undefined
}

// undefined: retain original ground. null: wall, rail or planter. Number: top of the walkable surface.
export function plazaFloor(x: number, z: number, feet?: number): number | null | undefined {
  if (x < -109 || x > -64 || z < -51 || z > -17 || (feet !== undefined && feet > 28.6)) return undefined
  const {u,v} = plazaLocal(x,z)
  const upper = upperGallery(u,v,feet)
  if (upper !== undefined) return upper
  const studio = studioFloor(u,v,feet)
  if (studio !== undefined) return studio
  if (u > 21.8 && u < 31.95 && v >= -.49 && v <= 2.05) {
    if (v <= .27 || (u > 24.25 && v >= 1.30)) return null
    if (u >= 24.7 && u <= 31.104) return tread(Math.min(6.399,31.104-u))
    return brickFoot(u,v)
  }
  if (u < -8.6 || u > 8.35 || v < -6.95 || v > 6.3) return undefined
  if ((u-terraceLamp.u)**2 + (v-terraceLamp.v)**2 < (radius+terraceLamp.baseRadius)**2) return null
  // The high brick parapet and the stepped coping are wider than a sprint frame including body clearance.
  if (u >= -radius && u < 8.22+radius && v > -0.23-radius && v < 0.01+radius) return null
  if (u >= -0.55-radius && u < 6.60+radius && v >= 1.56-radius && v <= 1.86+radius) {
    if (u <= 6.60 || (u-6.60)**2 + Math.max(1.56-v,0,v-1.86)**2 < radius**2) return null
  }
  if (u >= 0 && u < 6.4 && v >= 0 && v < 1.56) return tread(u)
  const patch = brickFoot(u,v)
  if (patch !== undefined) return patch
  if (inPlanter(u,v)) return null
  // Return wall under the Student Affairs canopy and its continuation across the terrace.
  if (v >= 1.56-radius && v < 5.2 && u >= -1.15 && u < -0.13) return null
  if (u < -0.13 && v > 4.63 - 0.1285*u && v < 5.24 - 0.1285*u) return null
  if (u < 0 && u >= -8.4 && v > -4.22 && v <= 4.63 - 0.1285*u) {
    if (u > -1.55 && v < -3.52) return null // concrete column beside the lift
    return terrace
  }
  if (u > -4.57 && u < -1.55 && v <= -4.22) return v > -6.47 ? terrace : null
  if (u >= 0 && u < 8.27 && v <= -0.23-radius && v > -3.7) return terrace
  return undefined
}

export function slidePlaza(from: Vec2, to: Vec2, feet: number) {
  if (feet < 23 || feet > 27 || to.x < -109 || to.x > -64 || to.z < -51 || to.z > -17) return
  const p = plazaLocal(from.x,from.z), q = plazaLocal(to.x,to.z)
  if (q.u < -1 || q.u > 36 || q.v < -6.3 || q.v > 6) return
  if (feet < 25.4 && q.u > 7.3 && q.u < 23) {
    const hit = slideGlass(p.u,p.v,q.u,q.v)
    if (hit) return plazaPoint(hit.u,hit.v)
  }
  if (q.u > 6.6 && q.u < 6.6+radius && q.v > 1.3 && q.v < 2.12) {
    const v = Math.max(1.56,Math.min(q.v,1.86))
    const dx = q.u-6.6, dz = q.v-v, length = Math.hypot(dx,dz)
    if (length < radius) return plazaPoint(6.6+dx*(radius+.00001)/length,v+dz*(radius+.00001)/length)
  }
  // Along the two sloping flights the long faces run parallel to u.
  if ((q.u < 7 || q.u > 24 || feet >= 25.4) && q.v < 2.1) return plazaPoint(q.u,p.v)
}
