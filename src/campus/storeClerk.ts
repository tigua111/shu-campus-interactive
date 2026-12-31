import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeCrowdActor, type CampusPose } from './crowdActor'
import { part as addMesh, reuse } from './crowdSurface'

/**
 * A compact SEVEN SEVEN clerk built on the existing adult actor.
 *
 * The base actor deliberately remains a normal CrowdActor: its Taiwanese adult face and
 * wardrobe-atlas geometry are still resolved by CrowdRenderer.  The new uniform pieces are
 * untextured, low-poly meshes, so they use the renderer's shared plain material instead of
 * introducing another image or material atlas.
 */
const INK_GREEN = 0x123d36
const MINT_GREEN = 0x9bd8bd
const CREAM = 0xf4ead5
const ORANGE_YELLOW = 0xf3b538

function rounded(key: string, width: number, height: number, depth: number, radius: number) {
  return reuse(
    `store-clerk:${key}`,
    () => new RoundedBoxGeometry(width, height, depth, 1, radius),
  )
}

function box(key: string, width: number, height: number, depth: number) {
  return reuse(`store-clerk:${key}`, () => new THREE.BoxGeometry(width, height, depth))
}

function cylinder(key: string, top: number, bottom: number, height: number, segments: number) {
  return reuse(`store-clerk:${key}`, () => new THREE.CylinderGeometry(top, bottom, height, segments))
}

function costumePart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  color: number,
  position: readonly [number, number, number],
  scale: readonly [number, number, number] = [1, 1, 1],
) {
  const mesh = addMesh(parent, geometry, color)
  mesh.position.set(position[0], position[1], position[2])
  mesh.scale.set(scale[0], scale[1], scale[2])
  // CrowdRenderer also enables these flags on its instanced copies.  Keeping them here makes
  // a directly-mounted clerk behave correctly with the normal Three.js shadow-map renderer.
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function findUpper(root: THREE.Group): THREE.Group {
  const rig = root.children[0]
  if (!(rig instanceof THREE.Group)) throw new Error('Store clerk actor rig is missing')
  const upper = rig.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && child.children.length > 4,
  )
  if (!upper) throw new Error('Store clerk actor upper body is missing')
  return upper
}

function findHead(upper: THREE.Group): THREE.Group {
  const head = upper.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && child.position.y > 0.5,
  )
  if (!head) throw new Error('Store clerk actor head is missing')
  return head
}

function tintWearToUniform(upper: THREE.Group) {
  // The normal actor materials are intentionally copied per clerk before tinting.  The shared
  // crowd material cache must not turn every unrelated campus shirt into the clerk uniform.
  upper.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      object.geometry.userData.atlas !== 'wear' ||
      !(object.material instanceof THREE.MeshLambertMaterial)
    )
      return
    const material = object.material.clone()
    material.color.setHex(INK_GREEN)
    object.material = material
  })
}

function hideTeacherClipboard(upper: THREE.Group): THREE.Group | undefined {
  const leftArm = upper.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && child.position.x < -0.15,
  )
  if (!leftArm) return undefined

  // makeCrowdActor's teacher prop is the only all-mesh group nested below the left hand.  Hiding
  // that prop keeps the adult teacher base while preventing a clipboard from reading as a POS.
  let clipboard: THREE.Group | undefined
  leftArm.traverse((object) => {
    if (
      object instanceof THREE.Group &&
      object.children.length === 2 &&
      object.children.every((child) => child instanceof THREE.Mesh)
    )
      clipboard = object
  })
  if (clipboard) clipboard.visible = false
  return clipboard
}

function addUniform(upper: THREE.Group, head: THREE.Group) {
  const vestBody = rounded('vest-body', 0.355, 0.49, 0.034, 0.018)
  const trim = box('trim', 0.02, 0.44, 0.012)
  const badge = rounded('badge', 0.075, 0.06, 0.012, 0.004)

  // Ink-green work vest, with mint edging and the warm yellow/orange store accent.
  costumePart(upper, vestBody, INK_GREEN, [0, 0.31, 0.118])
  costumePart(upper, trim, MINT_GREEN, [-0.163, 0.31, 0.143])
  costumePart(upper, trim, MINT_GREEN, [0.163, 0.31, 0.143])
  const chestBand = costumePart(upper, trim, ORANGE_YELLOW, [0, 0.39, 0.145], [14.5, 0.07, 1.25])
  chestBand.rotation.z = 0

  // Cream apron front and a small mint pocket.  They sit on +Z, the actor's forward side.
  costumePart(upper, rounded('apron', 0.235, 0.295, 0.022, 0.012), CREAM, [0, 0.16, 0.143])
  costumePart(upper, badge, MINT_GREEN, [0, 0.13, 0.159], [1.12, 0.72, 0.85])
  costumePart(upper, trim, MINT_GREEN, [0, 0.292, 0.158], [11.1, 0.055, 1.35])

  // Cream name badge with two yellow bars as a deliberately texture-free “77” mark.
  costumePart(upper, badge, CREAM, [0.108, 0.445, 0.145])
  for (const x of [0.097, 0.119]) {
    costumePart(upper, trim, ORANGE_YELLOW, [x, 0.445, 0.154], [0.48, 0.052, 0.86])
  }

  // A simple low-sided service cap follows the head group, so it remains aligned through talk,
  // wave, angry and punch poses without any per-frame prop transform.
  costumePart(head, cylinder('cap-crown', 0.123, 0.136, 0.075, 12), INK_GREEN, [0, 0.195, 0])
  costumePart(head, cylinder('cap-band', 0.136, 0.136, 0.018, 12), MINT_GREEN, [0, 0.16, 0])
  costumePart(head, rounded('cap-brim', 0.235, 0.018, 0.13, 0.006), INK_GREEN, [0, 0.143, 0.068])
  costumePart(head, badge, ORANGE_YELLOW, [0, 0.185, 0.128], [0.52, 0.34, 0.72])
}

/**
 * Build one SEVEN SEVEN convenience-store clerk.
 *
 * The returned root faces local +Z, uses the campus ground offset, and never moves
 * itself during animation.  The caller owns root.position and root.rotation; animate only updates
 * the inherited actor rig.  `CrowdRenderer` should still be used when the face and clothing atlas
 * is required, because it supplies the shared `wardrobeMaterials()` resolver exactly as it does
 * for the existing campus crowd.
 */
export function makeStoreClerk(id = 76): {
  root: THREE.Group
  animate: (
    pose: CampusPose,
    time: number,
    speed: number,
    distance: number,
    gaze: number,
    dt: number,
    progress?: number,
  ) => void
} {
  // Teacher supplies adult trousers, long sleeves and no backpack or drink.  The clipboard is
  // hidden below; the visible uniform then reads as a tidy cashier rather than a student.
  // Teacher appearance(76) resolves to face 8, an adult male face in the existing atlas.
  const actor = makeCrowdActor(id, 'teacher')
  const root = actor.root
  root.name = 'store-clerk-seven-seven'

  const upper = findUpper(root)
  const head = findHead(upper)
  tintWearToUniform(upper)
  const clipboard = hideTeacherClipboard(upper)
  addUniform(upper, head)

  // Position with the same per-frame groundOffset as the other pedestrians.
  root.userData.brand = 'SEVEN SEVEN'
  root.userData.contactShadow = 'use CrowdRenderer shadow'
  root.updateMatrixWorld(true)

  const animate = (
    pose: CampusPose,
    time: number,
    speed: number,
    distance: number,
    gaze: number,
    dt: number,
    progress = 0,
  ) => {
    actor.animate(pose, time, speed, distance, gaze, dt, progress)
    // makeCrowdActor owns this legacy teacher prop and toggles it by pose, so re-hide it after
    // the inherited animation has updated the rig.
    if (clipboard) clipboard.visible = false
  }

  return { root, animate }
}
