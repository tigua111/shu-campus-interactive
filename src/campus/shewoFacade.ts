import * as THREE from 'three'

// In the court pack the two wings share materials with unrelated meshes.
// Restore only the missing finish on the original shell's vertex colours.
const brick = new THREE.Color(0xc69882)
const balcony = new THREE.Color(0xbb8f79)
const tower = new THREE.Color(0xd9ad9c)
const band = new THREE.Color(0xf5eadc)
const finishes = new Map<string, THREE.Color>([
  ['SE/zone_d/0', brick],       // west wall and balcony fronts
  ['SE/zone_d/3', brick],       // sloping faces below the tall window
  ['SE/zone_d/4', brick],
  ['SE/zone_d/5', tower],
  ['SE/zone_d/6', band],        // also contains the black lettering
  ['SE/zone_d/13', brick],      // courtyard arcade
  ['SE/zone_d/14', brick],
  ['SE/zone_d/16', balcony],
  ['SE/zone_d/24', brick],
  ['SE/zone_d/28', tower],
  ['SE/p_shewo2/0', brick],     // east, north and south elevations
])

export function finishShewoFacade(group: THREE.Object3D) {
  for (const mesh of group.children) {
    const tint = finishes.get(mesh.name)
    if (!tint || !(mesh instanceof THREE.Mesh) || mesh instanceof THREE.InstancedMesh) continue
    const g = mesh.geometry
    const color = g.getAttribute('color')
    const normal = g.getAttribute('normal')
    if (!color || !normal || g.userData.shewoFinished) continue
    const shaded = mesh.name === 'SE/p_shewo2/0' || mesh.name === 'SE/zone_d/13'
    const slope = mesh.name === 'SE/zone_d/3'
    for (let i = 0; i < color.count; i++) {
      const r = color.getX(i), green = color.getY(i), b = color.getZ(i)
      if (tint === band) {
        // The light hoops and the building name are in the same draw call.
        if (r > 0.5 && green > 0.5 && b > 0.5) color.setXYZ(i, tint.r, tint.g, tint.b)
        continue
      }
      if (!slope && Math.abs(normal.getY(i)) > 0.5) continue // slabs, caps and soffits
      if (shaded) {
        // The extension and the grey aisle panels beside the tower have baked shading.
        // Reject coloured brickwork; keep the neutral shading in linear RGB.
        if (Math.max(r, green, b) - Math.min(r, green, b) > 0.05) continue
      } else if (Math.min(r, green, b) < 1) continue // already coloured masonry
      color.setXYZ(i, r * tint.r, green * tint.g, b * tint.b)
    }
    color.needsUpdate = true
    g.userData.shewoFinished = true
  }
}
