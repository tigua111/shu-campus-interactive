// In the zone_c/47 frame: the broadcast table and the curved facade are NOT
// concentric. The old 20 cm grid used the table centre for both.
export const studioU = 15.152, studioV = -1.939
const inside = 6.82, outside = 7.58 // glass layers r=7.16..7.24 plus player clearance
const door = .62 // clear half-width between the two jambs after body clearance

export function studioFloor(u:number, v:number, feet?:number): number | null | undefined {
  if ((feet !== undefined && feet >= 25.4) || u < 7.3 || u > 23 || v < -3.5 || v > 10.86) return undefined
  const x = u-studioU, z = v-studioV, r = Math.hypot(x,z)
  if (v < .27 && Math.abs(x) > 6.48) return undefined // brick wall and stair feet
  if (r < inside || v < .27) {
    if (v < -3.08 || Math.abs(x) > 6.48) return null
    if (x*x+(v-2.773)**2 < 1.25**2) return null // recording desk
    return 23.59
  }
  if (r < outside) return Math.abs(x) < door ? 23.59 : null
  // zone_c/41 paving falls 158 mm over the first ring. Its two outer
  // steps are walkable: leave them to the original mesh height samples.
  if (r <= 12.79) return 23.57-(r-7.1)*.158/(12.79-7.1)
  return undefined
}

// Only project a rejected move. Preserve the tangential component instead of
// snapping the player along world X/Z, which locks up on a rotated facade.
export function slideGlass(u:number,v:number,U:number,V:number) {
  if (V < .27 || Math.abs(U-studioU) < door) return
  const x = U-studioU, z = V-studioV, r = Math.hypot(x,z)
  if (r < inside || r >= outside) return
  const prev = Math.hypot(u-studioU,v-studioV)
  const limit = prev >= outside ? outside+.00001 : prev < inside ? inside-.00001 : undefined
  if (limit === undefined) return
  return {u:studioU+x*limit/r, v:studioV+z*limit/r}
}
