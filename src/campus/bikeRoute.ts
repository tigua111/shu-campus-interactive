import * as THREE from 'three'
import { walkHeight } from './data'

// The double door of AUDWAY/p_walls/15 faces the brick lane behind the hall.
// u follows the wall eastward and v points out of campus.
export const SIDE_GATE = { x: 115.38, y: 19.797, z: 21.04, yaw: -Math.atan2(1.52, 3.87) }
export const gateCos = Math.cos(SIDE_GATE.yaw), gateSin = Math.sin(SIDE_GATE.yaw)
export function outsideDistance(x: number, z: number) {
  return (x - SIDE_GATE.x) * gateSin + (z - SIDE_GATE.z) * gateCos
}

// Keep the wheels on the southern through lane, clear of the square's trees,
// parasols, stage plinth and both flights of external auditorium stairs.
const waypoints = [
  [16,-16], [26,-16], [35,-16], [40,-15.55], [48,-13.85], [58,-13.35], [69,-13.35],
  [75,-12.9], [78.6,-10.6], [80.6,-5.1], [83.5,-1.65], [87.5,-1.05], [92,-1.45],
  [94.9,-.2], [96.25,3.4], [96.5,10], [96.5,15.7], [97.1,18.1], [99.2,19.46],
  [102,19.56], [108,19.57], [112.2,19.4], [114,19.13], [115.18,19.3], [115.63,20.06],
  [SIDE_GATE.x,SIDE_GATE.z], [114.97,22.08], [114.27,23.03], [113,23.53], [110,23.6], [106,23.55],
] as const
const path = new THREE.CatmullRomCurve3(waypoints.map(([x,z]) => new THREE.Vector3(x,0,z)))
path.arcLengthDivisions = 720
export const RIDE_LENGTH = path.getLength()
export function bikePoint(metres: number, out: THREE.Vector3) {
  return path.getPointAt(THREE.MathUtils.clamp(metres / RIDE_LENGTH, 0, 1), out)
}
export function nearBikeRoute(x: number, z: number) {
  if (x < -12 || x > 145 || z < -45 || z > 52) return false
  return waypoints.some(([px,pz]) => (x-px)**2 + (z-pz)**2 <= 28**2)
}

// The imported paving ends at the threshold. Continue down the short apron
// to street level instead of falling onto the lower terrain in one frame.
export const APRON_LENGTH = 2.75, APRON_FALL = 1.12
export function bikeGround(x: number, z: number) {
  // Ease each wheel over the join between the plaza and the hall paving.
  if (x > 90.5 && x < 91.7 && z > -2 && z < 0) {
    return THREE.MathUtils.lerp(walkHeight(90.5,z), walkHeight(91.7,z), THREE.MathUtils.smoothstep(x,90.5,91.7))
  }
  if (x > 111 && z > 20) {
    const v = outsideDistance(x,z)
    if (v >= 0 && v <= APRON_LENGTH) return SIDE_GATE.y - APRON_FALL * v / APRON_LENGTH
  }
  return walkHeight(x,z)
}
