export interface CirclePoint {
  x: number
  z: number
}

/** A Walker can implement this directly: its position is the collider center. */
export interface CircleBody {
  readonly pos: CirclePoint
  readonly radius: number
}

export interface CircleHit<T extends CircleBody> {
  body: T
  /** Fraction along the tested segment at which the expanded circles touch. */
  t: number
  /** Unit normal from the other body towards the moving circle. */
  nx: number
  nz: number
}

export const CROWD_BODY_RADIUS = 0.37
const EPSILON = 1e-7
const CONTACT_EPSILON = 0.0005

/**
 * Find the first swept-circle contact. An overlapping start is allowed to leave
 * the body; it only counts as a hit when the tested motion goes further in.
 */
export function firstCircleHit<T extends CircleBody>(
  from: CirclePoint,
  to: CirclePoint,
  bodies: readonly T[],
  radius: number,
  canCollide: (body: T) => boolean = () => true,
): CircleHit<T> | undefined {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const length2 = dx * dx + dz * dz
  if (length2 <= EPSILON) return undefined

  let best: CircleHit<T> | undefined
  for (const body of bodies) {
    if (!canCollide(body)) continue
    const combined = radius + body.radius
    const rx = from.x - body.pos.x
    const rz = from.z - body.pos.z
    const start2 = rx * rx + rz * rz
    const r2 = combined * combined
    const approach = rx * dx + rz * dz

    let t: number | undefined
    if (start2 <= r2 + EPSILON) {
      // A teleported/previously overlapping body must be able to escape.
      if (approach < -EPSILON) t = 0
    } else {
      const b = 2 * approach
      const c = start2 - r2
      const discriminant = b * b - 4 * length2 * c
      if (discriminant <= 0) continue
      const root = Math.sqrt(discriminant)
      const entry = (-b - root) / (2 * length2)
      if (entry >= -EPSILON && entry <= 1 + EPSILON) t = Math.max(0, entry)
    }
    if (t === undefined || (best && t >= best.t)) continue

    const cx = from.x + dx * t - body.pos.x
    const cz = from.z + dz * t - body.pos.z
    const n = Math.hypot(cx, cz)
    const length = Math.sqrt(length2)
    best = {
      body,
      t,
      nx: n > EPSILON ? cx / n : -dx / length,
      nz: n > EPSILON ? cz / n : -dz / length,
    }
  }
  return best
}

/**
 * Resolve a short movement against circular bodies without teleporting.
 * At each contact the remaining motion is projected onto the contact tangent;
 * a small fixed iteration count handles a second body without frame-heavy
 * global physics. The returned point never intentionally crosses a body.
 */
export function resolveCircleMotion<T extends CircleBody>(
  from: CirclePoint,
  to: CirclePoint,
  bodies: readonly T[],
  radius: number,
  canCollide: (body: T) => boolean = () => true,
  iterations = 3,
): CirclePoint {
  let current = { x: from.x, z: from.z }
  let goal = { x: to.x, z: to.z }

  for (let i = 0; i < iterations; i++) {
    const hit = firstCircleHit(current, goal, bodies, radius, canCollide)
    if (!hit) return goal

    const dx = goal.x - current.x
    const dz = goal.z - current.z
    const contact = {
      x: current.x + dx * hit.t,
      z: current.z + dz * hit.t,
    }
    const remX = goal.x - contact.x
    const remZ = goal.z - contact.z
    const into = remX * hit.nx + remZ * hit.nz
    const tangentX = into < 0 ? remX - hit.nx * into : remX
    const tangentZ = into < 0 ? remZ - hit.nz * into : remZ

    // Move just outside the contact so the next sweep cannot repeatedly report
    // t=0 due to floating point noise. This is not a push or a teleport.
    current = {
      x: contact.x + hit.nx * CONTACT_EPSILON,
      z: contact.z + hit.nz * CONTACT_EPSILON,
    }
    goal = {
      x: current.x + tangentX,
      z: current.z + tangentZ,
    }
    if (tangentX * tangentX + tangentZ * tangentZ <= EPSILON) return current
  }
  return current
}
