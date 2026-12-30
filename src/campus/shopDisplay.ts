import * as THREE from 'three'
import { signTexture } from './textures'
import { SHOP_X, SHOP_Y, SHOP_Z, COS, SIN, lowerShop, shopPoint } from './shopWalk'

export type ShopDisplayId = 'tea' | 'beauty' | 'burger' | 'convenience'

export interface ShopDisplayLayout {
  readonly id: ShopDisplayId
  readonly title: string
  readonly subtitle: string
  readonly centerU: number
  readonly recessed?: boolean
  readonly width: number
  readonly accent: number
  readonly frontColor: string
}

/** Four fascia positions in the imported shop-local frame, from west to east. */
export const SHOP_DISPLAY_LAYOUT: readonly ShopDisplayLayout[] = [
  { id: 'tea', title: '十八茶屋', subtitle: '茶香手作', centerU: -3.1, width: 2.6, recessed: true, accent: 0xd3a55e, frontColor: '#234b4d' },
  { id: 'beauty', title: '醜有辦法', subtitle: '日常好看', centerU: 0.49, width: 3.34, recessed: true, accent: 0xd990a2, frontColor: '#3c3044' },
  { id: 'burger', title: '摩斯福爾', subtitle: 'BURGER & GRILL', centerU: 6.75, width: 5.15, accent: 0xe1ad45, frontColor: '#622d24' },
  { id: 'convenience', title: 'SEVEN SEVEN', subtitle: '便利補給站', centerU: 16.55, width: 10.25, accent: 0x69b8b2, frontColor: '#173c47' },
]

/** Existing collision rectangles that the new floor racks deliberately occupy. */
export const SHOP_SHELF_FOOTPRINTS = [
  { id: 'grocery-west-front', u0: 12.24, u1: 16.29, v0: -8.44, v1: -7.56 },
  { id: 'grocery-west-back', u0: 12.24, u1: 16.29, v0: -6.4, v1: -5.5 },
  { id: 'grocery-east-front', u0: 17.22, u1: 20.0, v0: -9.85, v1: -8.95 },
  { id: 'grocery-east-mid', u0: 17.22, u1: 20.0, v0: -8.04, v1: -7.15 },
  { id: 'grocery-east-back', u0: 17.22, u1: 20.0, v0: -6.05, v1: -5.15 },
] as const

/**
 * These imported pieces use a texture atlas containing the original shop names.
 * Keep the source meshes in the scene for debugging, but make them non-rendering;
 * the opaque fascia/boards below also cover any copied decals on neighbouring faces.
 */
const ORIGINAL_NAME_PARTS = [
  'SHOPS/p_shops2/4',
  'SHOPS/p_shops2/7',
  'SIGNS/p_signs/1',
  'SHOPS/i_food2/0',
  'SHOPS/i_food2/2',
  'SHOPS/i_food2/3',
  'SHOPS/i_food2/7',
  'SHOPS/i_food2/10',
  'SHOPS/i_food2/13',
] as const

export function hideOriginalShopNames(scene: THREE.Scene): void {
  const names = new Set<string>(ORIGINAL_NAME_PARTS)
  // traverse instead of getObjectByName: survey packs can contain duplicate
  // node names under separate roots, and one visible copy is enough to leak
  // an atlas word through a replacement fascia.
  scene.traverse(object => {
    if (names.has(object.name)) object.visible = false
  })
}

/** Compact fascia proportions calibrated against the teacher's storefront photos. */
export const SHOP_SIGN_TRIM = {
  frontWidthScale: 0.82,
  frontPanelHeight: 1.18,
  frontFaceHeight: 0.78,
  interiorWidthScale: 0.72,
  interiorPanelHeight: 0.86,
  interiorFaceHeight: 0.54,
} as const

function box(group: THREE.Group, name: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material)
  mesh.name = name
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.castShadow = true
  mesh.receiveShadow = true
  group.add(mesh)
  return mesh
}

function addFrontSign(group: THREE.Group, layout: ShopDisplayLayout): void {
  const backing = new THREE.MeshStandardMaterial({ color: 0x171d20, roughness: 0.48, metalness: 0.16 })
  const accent = new THREE.MeshStandardMaterial({ color: layout.accent, roughness: 0.34, metalness: 0.22 })
  const panelDepth = 0.16
  const width = layout.width * SHOP_SIGN_TRIM.frontWidthScale
  // The lit bays sit behind the main street fascia. Mount these signs on
  // their own canopy rail (v=3.83), not on the forward rail at v=4.64.
  const centerY = layout.recessed ? 3.36 : 3.02
  const frontV = layout.recessed ? 3.91 : 4.72
  const faceV = frontV + panelDepth / 2 + 0.015
  const height = layout.recessed ? 0.92 : SHOP_SIGN_TRIM.frontPanelHeight
  const edge = height / 2 - 0.04
  const faceHeight = layout.recessed ? 0.68 : SHOP_SIGN_TRIM.frontFaceHeight
  const pixels = layout.recessed ? Math.round((width - 0.16) / faceHeight * 220) : 1024
  // Keep the opaque cover inside the imported lintel instead of spanning the
  // whole bay; old atlas and extruded letters remain hidden independently.
  box(group, `shop:display/${layout.id}/name-cover`, layout.centerU, centerY, frontV, width + 0.24, height, panelDepth, backing)
  box(group, `shop:display/${layout.id}/accent-top`, layout.centerU, centerY + edge, faceV, width + 0.28, 0.06, 0.035, accent)
  box(group, `shop:display/${layout.id}/accent-bottom`, layout.centerU, centerY - edge, faceV, width + 0.28, 0.06, 0.035, accent)
  const texture = signTexture(layout.title, { color: '#fff5dc', bg: layout.frontColor, sub: layout.subtitle, w: pixels, h: 220, size: layout.id === 'convenience' ? 76 : 96 })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, faceHeight), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }))
  face.name = `shop:display/${layout.id}/front-text`
  face.position.set(layout.centerU, centerY, faceV)
  group.add(face)
  // A small raised badge differentiates each fascia without adding more text meshes.
  const radius = layout.recessed ? 0.075 : 0.12
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.035, 16), accent)
  badge.name = `shop:display/${layout.id}/badge`
  badge.rotation.x = Math.PI / 2
  badge.position.set(layout.centerU - width / 2 + (layout.recessed ? 0.12 : 0.22), centerY, frontV + 0.19)
  group.add(badge)
}

function addInteriorBoard(group: THREE.Group, layout: ShopDisplayLayout): void {
  const boardWidth = layout.id === 'convenience' ? 4.9 : layout.width * SHOP_SIGN_TRIM.interiorWidthScale
  const u = layout.id === 'convenience' ? 16.55 : layout.centerU
  const v = layout.id === 'convenience' ? -11.17 : -1.43
  const material = new THREE.MeshStandardMaterial({ color: 0x202a2c, roughness: 0.5, metalness: 0.08 })
  box(group, `shop:display/${layout.id}/inside-cover`, u, 2.64, v, boardWidth + 0.18, SHOP_SIGN_TRIM.interiorPanelHeight, 0.09, material)
  const texture = signTexture(layout.title, { color: '#f9e9c9', bg: layout.frontColor, w: 768, h: 128, size: layout.id === 'convenience' ? 54 : 60 })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(boardWidth, SHOP_SIGN_TRIM.interiorFaceHeight), new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }))
  face.name = `shop:display/${layout.id}/inside-text`
  face.position.set(u, 2.64, v + 0.055)
  group.add(face)
}

function addCounterDisplays(group: THREE.Group): void {
  const counterMaterial = new THREE.MeshStandardMaterial({ color: 0xd2a56f, roughness: 0.52 })
  const trayMaterial = new THREE.MeshStandardMaterial({ color: 0xf0e0bd, roughness: 0.58 })
  box(group, 'shop:display/tea/counter-tray', -3.0, 1.03, -2.1, 1.45, 0.07, 0.46, trayMaterial)
  box(group, 'shop:display/tea/counter-body', -3.0, 0.79, -2.1, 1.54, 0.42, 0.52, counterMaterial)
  box(group, 'shop:display/beauty/counter-tray', -0.65, 1.02, -2.05, 1.2, 0.07, 0.42, trayMaterial)
  const cupGeometry = new THREE.CylinderGeometry(0.08, 0.07, 0.22, 8)
  const cupMaterial = new THREE.MeshStandardMaterial({ color: 0xd3ad73, roughness: 0.38 })
  const cups = new THREE.InstancedMesh(cupGeometry, cupMaterial, 6)
  cups.name = 'shop:display/tea/cups'
  const dummy = new THREE.Object3D()
  for (let i = 0; i < 6; i++) {
    dummy.position.set(-3.46 + (i % 3) * 0.38, 1.18, -2.24 + Math.floor(i / 3) * 0.2)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(1, 1 + (i % 2) * 0.12, 1)
    dummy.updateMatrix()
    cups.setMatrixAt(i, dummy.matrix)
  }
  cups.instanceMatrix.needsUpdate = true
  cups.computeBoundingSphere()
  group.add(cups)
}

/** Add the replacement fascias and all compact product displays to the imported west scene. */
export function addShopDisplays(scene: THREE.Scene): THREE.Group {
  hideOriginalShopNames(scene)
  scene.getObjectByName('shop:display')?.removeFromParent()
  const group = new THREE.Group()
  group.name = 'shop:display'
  group.position.set(SHOP_X, SHOP_Y, SHOP_Z)
  group.rotation.y = Math.atan2(SIN, COS)
  group.userData.collisionFootprints = SHOP_SHELF_FOOTPRINTS.map(r => ({ ...r }))
  group.userData.originalNameParts = [...ORIGINAL_NAME_PARTS]
  scene.add(group)

  const backing = new THREE.MeshStandardMaterial({ color: 0x20272a, roughness: 0.6, metalness: 0.08 })
  for (const layout of SHOP_DISPLAY_LAYOUT) {
    addFrontSign(group, layout)
    addInteriorBoard(group, layout)
  }
  // Narrow top trim makes the replacement read as a continuous, finished shopfront.
  box(group, 'shop:display/continuous-top-trim', 3.0, 3.78, 4.64, 31.2, 0.11, 0.18, backing)
  addCounterDisplays(group)

  // Keep the exported footprints honest if a future edit moves a rack: each centre
  // is already a null result in the shared lowerShop collision map.
  group.userData.shelfCollisionChecks = SHOP_SHELF_FOOTPRINTS.map(r => {
    const p = shopPoint((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2)
    return { id: r.id, x: p.x, z: p.z, blocked: lowerShop(p.x, p.z) === null }
  })
  return group
}

export { SHOP_X, SHOP_Y, SHOP_Z }
