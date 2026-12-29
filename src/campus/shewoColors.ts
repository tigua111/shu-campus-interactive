import { Color, type BufferAttribute, type InterleavedBufferAttribute } from 'three'

const brick = new Color(0xc69882)
const balcony = new Color(0xbb8f79)
const tower = new Color(0xd9ad9c)
const band = new Color(0xf5eadc)

// Only the exterior masonry and the two cylindrical towers in court.bin.
// Glass, frames, signs, roof surfaces and instanced objects keep their own colours.
const finishes = new Map<string, Color>([
  ['zone_d/0', brick], ['zone_d/3', brick], ['zone_d/4', brick],
  ['zone_d/5', tower], ['zone_d/6', band], ['zone_d/28', tower],
  ['zone_d/13', brick], ['zone_d/14', brick], ['zone_d/16', balcony],
  ['zone_d/24', brick], ['p_shewo2/0', brick],
])

// Work on a render-only copy. Never write into the survey pack or shared materials.
export function shewoColors(part: string, source: BufferAttribute, normal: BufferAttribute | InterleavedBufferAttribute) {
  const tint = finishes.get(part)
  if (!tint || source.itemSize !== 3 || normal.count !== source.count) return source
  const result = source.clone()
  const shaded = part === 'p_shewo2/0' || part === 'zone_d/13'
  for (let i = 0; i < source.count; i++) {
    const r = source.getX(i), g = source.getY(i), b = source.getZ(i)
    if (tint === band) {
      // The black building name shares the same mesh as the pale double hoops.
      if (Math.min(r, g, b) > 0.5) result.setXYZ(i, tint.r, tint.g, tint.b)
      continue
    }
    // Keep horizontal faces intact. Part 3 is the sloped brickwork below the window.
    if (part !== 'zone_d/3' && Math.abs(normal.getY(i)) > 0.5) continue
    const min = Math.min(r, g, b)
    if (shaded ? Math.max(r, g, b) - min > 0.05 : min < 1) continue
    result.setXYZ(i, r * tint.r, g * tint.g, b * tint.b)
  }
  return result
}
