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
const terrace = 18.35 + datum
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

// undefined: retain original ground. null: wall, rail or planter. Number: top of the walkable surface.
export function plazaFloor(x: number, z: number, feet?: number): number | null | undefined {
  if (x < -109 || x > -67 || z < -45 || z > -17 || (feet !== undefined && feet > 28.6)) return undefined
  const {u,v} = plazaLocal(x,z)
  if (u > 21.8 && u < 31.95 && v >= -.49 && v <= 2.05) {
    if (v <= .27 || (u > 24.25 && v >= 1.34)) return null
    if (u >= 24.7 && u <= 31.104) return tread(Math.min(6.399,31.104-u))
    return brickFoot(u,v)
  }
  if (u < -8.6 || u > 8.35 || v < -6.95 || v > 6.3) return undefined
  if ((u-terraceLamp.u)**2 + (v-terraceLamp.v)**2 < (radius+terraceLamp.baseRadius)**2) return null
  // The high brick parapet and the stepped coping are wider than a sprint frame including body clearance.
  if (u >= -radius && u < 8.22+radius && v > -0.23-radius && v < 0.01+radius) return null
  if (u >= -0.55-radius && u < 6.60+radius && v >= 1.56-radius && v <= 1.86+radius) return null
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
