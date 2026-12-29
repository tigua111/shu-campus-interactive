import type { Vec2 } from './data'

export type Landing = Vec2 & { y: number; yaw: number }
export type Blocker = (x: number, z: number, feet: number, radius: number) => boolean
export type Surface = (x: number, z: number, feet?: number) => number | undefined

/** Keep the selected storey when entering a cabin or a reading room. */
export interface IndoorWalk {
  surface: Surface
  blocked: Blocker
}

/** Sweep even a full sprint frame in short increments. Slide only inside the room;
 * on campus the rail/terrain solver has already approved the exact segment. */
export function accessStep(from: Vec2, to: Vec2, y: number, blocked: Blocker, room?: IndoorWalk): Vec2 {
  const count = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / .14))
  const dx = (to.x - from.x) / count, dz = (to.z - from.z) / count
  const clear = (x: number, z: number) => (!room || room.surface(x, z, y) !== undefined) && !blocked(x, z, y, .32)
  let { x, z } = from
  for (let i = 0; i < count; i++) {
    if (clear(x + dx, z + dz)) { x += dx; z += dz }
    else if (room && dx && clear(x + dx, z)) x += dx
    else if (room && dz && clear(x, z + dz)) z += dz
    else break
  }
  return { x, z }
}
