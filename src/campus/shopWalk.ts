// Storefront reference frame in metres: u follows the shopfront, v points towards the brick road.
// Origin: shared corner of p_shops2.ground[1] and [2]. Keep the deck above independent.
export const SHOP_X = 39.02296008939201 - 172
export const SHOP_Z = -38.08698560001808 + 40
export const COS = 0.87370187, SIN = 0.48646176
export const SHOP_Y = 18.35 + 7.85
export function shopPoint(u: number, v: number) {
  return { x: SHOP_X + COS * u + SIN * v, z: SHOP_Z - SIN * u + COS * v }
}
export function shopLocal(x: number, z: number) {
  return { u: (x - SHOP_X) * COS - (z - SHOP_Z) * SIN, v: (x - SHOP_X) * SIN + (z - SHOP_Z) * COS }
}

// SHOPS/p_shops2/3: the existing wooden bar at the back of the tea shop.
export const TEA_BAR = { left: -4.4, right: -2.16, back: -.55, front: .26, top: 1.25 } as const
export function atTeaBar(u: number, v: number, floor: number, yaw: number): boolean {
  const depth = v - TEA_BAR.front
  if (Math.abs(floor - SHOP_Y) > .35 || depth < 0 || depth > 1.65 || u < TEA_BAR.left || u > TEA_BAR.right) return false
  const angle = yaw - Math.atan2(SIN, COS)
  // Facing the service window, not passing sideways or looking into the adjacent shop.
  const facing = Math.cos(angle)
  if (facing < .45) return false
  const aim = u - depth * Math.sin(angle) / facing
  return aim >= TEA_BAR.left - .15 && aim <= TEA_BAR.right + .15
}

// Footprints taken from the lower, non-reflected triangles of p_shops2, i_food and i_food2.
// A small body radius leaves the narrowest checkout aisle passable, unlike the outdoor camera radius.
type Rect = readonly [number, number, number, number]
const body = 0.235
export const POST = { center: -7.45, left: -9.28, right: -5.62, glass: 1.03, leaf: .87, counter: -1.24 } as const

// Door travel is tied to approach distance so that even a sprint or a slow frame
// cannot outrun the panels. A visitor in the threshold always has a clear path.
export function postSlide(u: number, v: number) {
  const t = Math.max(0, Math.min(1, (1.7 - Math.max(Math.abs(v-POST.glass), Math.abs(u-POST.center)-.9)) / 1.14))
  return POST.leaf * t*t*(3-2*t)
}

function postFloor(u:number,v:number): number | null {
  if (u < POST.left + .15 + body || u > POST.right - .1 - body || v < POST.counter + body) return null
  if (Math.abs(v-POST.glass) < .07+body && Math.abs(u-POST.center) > POST.leaf-body) return null
  if (u > -6.21-body && v < .67+body) return null // 寄件台
  for (const z of [-.65, .19]) if (Math.hypot(u+8.32,v-z) < .14+body) return null
  return SHOP_Y + .042
}

const fixtures: Rect[] = [
  // West shop walls, service fronts and freestanding piers.
  [-14,-4.63,-1,2.75], [-4.65,-2.12,-1.1,TEA_BAR.front], [-2.16,3.9,-1.1,-0.68],
  [-1.8,-1.18,2.38,2.75], [2.16,3.94,2.38,2.75], [6.1,7.11,2.4,2.75],
  [7.11,9.26,2.55,2.72], [9.26,22.6,2.4,2.78],
  // Glass and vertical slats, plant pot, bins. The open storefront entry is west of u=0.42.
  [0.39,0.46,3.75,4.72], [0.39,23.02,4.54,4.72], [4.55,5.45,3.55,4.44],
  [9.38,10.43,2.78,3.5], [11.28,13.23,3.93,4.52], [14.08,14.86,3.9,4.52],
  [15.38,16.02,3.93,4.52], [20.8,22.72,2.8,3.91],
  // Burger shop: glass storefront with one open sliding leaf, counter and waiting seats.
  [3.9,7.59,-1.66,-1.54], [8.71,10.15,-1.66,-1.54], [3.85,3.99,-4.62,-1.56],
  [3.9,10.15,-4.69,-4.54], [4.31,5.1,-4.55,-2.64], [7.9,9.45,-4.58,-3.85],
  [5.79,6.18,-4.1,-3.68], [6.57,6.92,-3.78,-3.43], [7.07,7.52,-4.25,-3.78],
  [8.93,9.98,-2.25,-1.74], [9.18,9.65,-2.82,-2.37],
  // The actual shop entrance is a dogleg: open bay u=3.94..6.10, then v=0.53..2.15.
  [10.05,10.17,-12.18,0.53], [10.05,10.17,2.15,2.62], [10.12,22.08,-12.2,-12.05],
  [21.94,22.12,-12.14,2.55], [11.0,13.06,1.43,2.5], [14.62,16.95,1.43,2.5],
  // Checkout, staff-only back of counter, columns, food island and window end cap.
  [19.32,22.02,-2.73,2.46], [18.43,19.52,1.56,2.4], [17.85,18.54,-3.52,-2.63],
  [10.17,10.88,-4.8,-4.0], [10.15,10.83,-3.54,-1.94], [10.25,10.6,-1.23,-0.88],
  [13.04,13.77,-5.38,-3.49], [13.54,14.22,-3.53,-2.61], [14.32,16.39,-3.47,-2.7],
  [13.59,14.35,-9.78,-9.01], [10.65,13.79,-11.92,-11.36],
  // Shelving islands, wall cabinets and refrigeration.
  [12.24,16.29,-8.44,-7.56], [12.24,16.29,-6.4,-5.5], [17.22,20.0,-9.85,-8.95],
  [17.22,20.0,-8.04,-7.15], [17.22,20.0,-6.05,-5.15],
  [15.52,21.99,-12.11,-11.28], [21.2,22.04,-11.33,-2.75],
]

// undefined = outside this patch, null = physical barrier, number = floor elevation.
export function lowerShop(x: number, z: number): number | null | undefined {
  if (x < -148 || x > -109 || z < -20 || z > 14) return undefined
  const { u, v } = shopLocal(x,z)
  // Two trunks remain outside the railing. Keep the street's original grade around them.
  if (v > 5.3 && v < 6.3 && (Math.hypot(u-15.94, v-5.74) < body+0.15 || Math.hypot(u-17.7, v-5.85) < body+0.15)) return null
  if (u < -13.6 || u > 23.04 || v < -12.48 || v > 5.56) return undefined
  if (u >= 0.4 && v >= 4.72 + body) return undefined
  if (u < -1.64 && v > 4.36) return undefined
  if (u > POST.left && u < POST.right && v >= -2.96 && v <= 2.75+body) return postFloor(u,v)
  if (u > -11.84-body && u < POST.left+body && v >= 2.7 && v < (Math.abs(u+10.84)<.59+body ? 3.076 : 2.82)+body) return null
  if (u < 3.95 && v < -1.05 || u < 10.1 && v < -4.87 || u > 22.36 && v < 2.38) return undefined
  for (const [a,b,c,d] of fixtures) {
    if (u > a-body && u < b+body && v > c-body && v < d+body) return null
  }
  if (u < -4.62 && v < 2.75 || u < 3.95 && v < -0.68 || u < 10.1 && v < -4.56 || u > 21.98 && v < 2.6) return null
  if (v < -12.06) return null
  if (u < 0.4 && v > 3.4) {
    // Taper from the shop apron to the sloping street alongside the drain.
    const fall = Math.max(0, 0.308 + Math.min(0, u) * 0.0474)
    return SHOP_Y - fall * Math.min(1, (v - 3.4) / (u < -1.64 ? 0.95 : 2.15))
  }
  return SHOP_Y
}
