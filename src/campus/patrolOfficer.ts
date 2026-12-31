import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeCrowdActor, type CampusPose } from './crowdActor'
import { part as addMesh, reuse } from './crowdSurface'

/**
 * A fictional Taiwanese campus patrol officer built on the adult teacher actor.
 *
 * The base actor keeps the existing face, body proportions and crowd animation rig.  All added
 * uniform pieces are untextured geometry from crowdSurface's shared caches, so a patrol officer
 * can be mounted beside the normal CrowdRenderer batches without adding an atlas or mutating a
 * shared material.
 */
const NAVY = 0x183758
const NAVY_DARK = 0x132945
const NAVY_LIGHT = 0x34567c
const REFLECTIVE_YELLOW = 0xf4d34f
const BADGE_SILVER = 0xdce4e9
const RADIO_BLACK = 0x202a35
const RADIO_LIGHT = 0x526577

function rounded(key: string, width: number, height: number, depth: number, radius: number) {
  return reuse(
    `patrol-officer:${key}`,
    () => new RoundedBoxGeometry(width, height, depth, 1, radius),
  )
}

function box(key: string, width: number, height: number, depth: number) {
  return reuse(`patrol-officer:${key}`, () => new THREE.BoxGeometry(width, height, depth))
}

function cylinder(key: string, top: number, bottom: number, height: number, segments: number) {
  return reuse(
    `patrol-officer:${key}`,
    () => new THREE.CylinderGeometry(top, bottom, height, segments),
  )
}

function costumePart(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  color: number,
  position: readonly [number, number, number],
  name: string,
  scale: readonly [number, number, number] = [1, 1, 1],
) {
  const mesh = addMesh(parent, geometry, color)
  mesh.name = `patrol-${name}`
  mesh.position.set(position[0], position[1], position[2])
  mesh.scale.set(scale[0], scale[1], scale[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function findLeftShoulder(upper: THREE.Group): THREE.Group {
  const shoulder = upper.children.find(
    (child): child is THREE.Group =>
      child instanceof THREE.Group && child.position.x < -0.15 && Math.abs(child.position.y - 0.488) < 0.04,
  )
  if (!shoulder) throw new Error('Patrol officer left shoulder is missing')
  return shoulder
}

function findRightShoulder(actor: ReturnType<typeof makeCrowdActor>): THREE.Group {
  const shoulder = actor.hands.right.parent?.parent
  if (!(shoulder instanceof THREE.Group)) throw new Error('Patrol officer right shoulder is missing')
  return shoulder
}

function tintWearToUniform(root: THREE.Group) {
  // The atlas material is cloned per officer.  Recolouring this officer therefore never changes
  // the shared wardrobe material used by ordinary students, teachers or instanced crowd batches.
  root.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      object.geometry.userData.atlas !== 'wear' ||
      !(object.material instanceof THREE.MeshLambertMaterial)
    )
      return
    const material = object.material.clone()
    material.color.setHex(NAVY)
    object.material = material
  })
}

function tintTeacherTrousers(actor: ReturnType<typeof makeCrowdActor>) {
  // Teacher trousers are plain geometry rather than atlas geometry.  Clone only the direct trouser
  // meshes; the shoe mesh lives below the ankle group and remains the inherited dress shoe.
  for (const leg of actor.hands.legs) {
    for (const joint of [leg.hip, leg.knee]) {
      for (const child of joint.children) {
        if (!(child instanceof THREE.Mesh) || !(child.material instanceof THREE.MeshLambertMaterial))
          continue
        const material = child.material.clone()
        material.color.setHex(NAVY_DARK)
        child.material = material
      }
    }
  }
}

function hideClipboard(actor: ReturnType<typeof makeCrowdActor>) {
  // Teacher is deliberately used for the adult face and long-sleeve proportions, but a patrol
  // officer must remain empty-handed and never expose the teacher's clipboard.
  if (actor.hands.clipboard) actor.hands.clipboard.visible = false
  actor.hands.book.visible = false
  actor.hands.cameraProp.visible = false
  if (actor.hands.drink) actor.hands.drink.visible = false
}

function addUniform(
  upper: THREE.Group,
  head: THREE.Group,
  leftShoulder: THREE.Group,
  rightShoulder: THREE.Group,
) {
  // Long navy duty shirt and collar, placed on the actor's local +Z front side.
  costumePart(upper, rounded('shirt-front', 0.37, 0.49, 0.034, 0.018), NAVY, [0, 0.31, 0.12], 'uniform-front')
  costumePart(upper, rounded('collar', 0.205, 0.09, 0.026, 0.012), NAVY_DARK, [0, 0.535, 0.13], 'collar')

  // High-visibility yellow bands are intentionally plain geometric strips, not logos or text.
  costumePart(
    upper,
    rounded('reflective-band', 0.345, 0.022, 0.014, 0.006),
    REFLECTIVE_YELLOW,
    [0, 0.405, 0.145],
    'reflective-chest-band',
  )
  costumePart(
    upper,
    rounded('reflective-band-lower', 0.345, 0.018, 0.014, 0.005),
    REFLECTIVE_YELLOW,
    [0, 0.245, 0.146],
    'reflective-chest-band-lower',
  )

  // Generic shoulder tabs and a second narrow yellow edge make the silhouette legible at a distance.
  for (const [side, shoulder] of [
    [-1, leftShoulder],
    [1, rightShoulder],
  ] as const) {
    costumePart(
      upper,
      rounded('shoulder-tab', 0.105, 0.026, 0.07, 0.006),
      NAVY_LIGHT,
      [side * 0.18, 0.492, 0.045],
      side < 0 ? 'shoulder-tab-left' : 'shoulder-tab-right',
    )
    costumePart(
      upper,
      box('shoulder-reflective-edge', 0.074, 0.012, 0.012),
      REFLECTIVE_YELLOW,
      [side * 0.18, 0.505, 0.084],
      side < 0 ? 'shoulder-reflective-left' : 'shoulder-reflective-right',
    )
    // Keep the shoulder groups referenced by the returned actor so the animation can present
    // open-palmed stopping gestures without creating a second rig.
    shoulder.userData.patrolShoulder = side
  }

  // Belt, generic buckle and a compact radio: recognisable duty equipment, with no weapon.
  costumePart(upper, rounded('duty-belt', 0.39, 0.06, 0.024, 0.012), NAVY_DARK, [0, 0.065, 0.12], 'duty-belt')
  costumePart(upper, rounded('buckle', 0.065, 0.057, 0.03, 0.008), REFLECTIVE_YELLOW, [0, 0.065, 0.145], 'belt-buckle')

  const radio = new THREE.Group()
  radio.name = 'patrol-radio'
  upper.add(radio)
  costumePart(radio, rounded('radio-body', 0.07, 0.12, 0.04, 0.008), RADIO_BLACK, [0, 0, 0], 'radio-body')
  costumePart(radio, box('radio-panel', 0.045, 0.038, 0.006), RADIO_LIGHT, [0, 0.012, 0.024], 'radio-panel')
  const antenna = costumePart(radio, cylinder('radio-antenna', 0.005, 0.005, 0.058, 8), RADIO_BLACK, [0.018, 0.087, 0], 'radio-antenna')
  antenna.rotation.z = 0.12
  radio.position.set(-0.14, 0.255, 0.151)

  // A plain rectangular ID plate and a small round metallic dot are a fictional badge, with no
  // real agency mark, seal, lettering or national emblem.
  costumePart(upper, rounded('badge-plate', 0.085, 0.066, 0.012, 0.006), BADGE_SILVER, [0.105, 0.435, 0.151], 'badge-plate')
  const badgeDot = costumePart(
    upper,
    cylinder('badge-dot', 0.017, 0.017, 0.012, 10),
    REFLECTIVE_YELLOW,
    [0.105, 0.435, 0.162],
    'badge-dot',
  )
  badgeDot.rotation.x = Math.PI / 2

  // Deep cap, light band and a non-symbolic round cap badge.
  costumePart(head, cylinder('cap-crown', 0.124, 0.14, 0.078, 12), NAVY_DARK, [0, 0.195, 0], 'cap-crown')
  costumePart(head, cylinder('cap-band', 0.141, 0.141, 0.018, 12), NAVY_LIGHT, [0, 0.16, 0], 'cap-band')
  costumePart(head, rounded('cap-brim', 0.24, 0.018, 0.13, 0.006), NAVY_DARK, [0, 0.143, 0.068], 'cap-brim')
  const capBadge = costumePart(
    head,
    cylinder('cap-badge', 0.037, 0.037, 0.012, 12),
    BADGE_SILVER,
    [0, 0.188, 0.127],
    'cap-badge',
  )
  capBadge.rotation.x = Math.PI / 2
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

/**
 * Build the fictional campus patrol officer.
 *
 * The root is local +Z facing and is intentionally never translated or rotated by animate; the
 * caller owns root.position and root.rotation just as it does for makeStoreClerk.
 */
export function makePatrolOfficer(): {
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
  // Teacher gives an adult face and long sleeves.  All teacher-only props are hidden below.
  const actor = makeCrowdActor(118, 'teacher')
  const root = actor.root
  root.name = 'patrol-officer'

  const upper = actor.hands.upper
  const head = actor.hands.head
  const leftShoulder = findLeftShoulder(upper)
  const rightShoulder = findRightShoulder(actor)
  const leftHand = leftShoulder.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && Math.abs(child.position.y + 0.295) < 0.04,
  )?.children.find(
    (child): child is THREE.Group => child instanceof THREE.Group && Math.abs(child.position.y + 0.25) < 0.04,
  )
  if (!(leftHand instanceof THREE.Group)) throw new Error('Patrol officer left hand is missing')

  actor.hands.right.name = 'patrol-officer-right-hand'
  leftHand.name = 'patrol-officer-left-hand'
  tintWearToUniform(root)
  tintTeacherTrousers(actor)
  hideClipboard(actor)
  addUniform(upper, head, leftShoulder, rightShoulder)

  root.userData.patrolRole = 'fictional campus patrol officer'
  root.userData.uniform = 'deep navy with generic badge, radio and reflective yellow bands'
  root.userData.contactShadow = 'use CrowdRenderer shadow'
  root.updateMatrixWorld(true)

  const phase = 1.13
  const animate = (
    pose: CampusPose,
    time: number,
    speed: number,
    distance: number,
    gaze: number,
    dt: number,
    progress = 0,
  ): void => {
    actor.animate(pose, time, speed, distance, gaze, dt, clamp01(progress))
    hideClipboard(actor)

    // The inherited guard IK already puts both open hands forward.  These small rotations turn the
    // palms toward the people being calmed and add a restrained outward separation, without moving
    // the root or replacing the shared arm rig.
    const blend = dt === 0 ? 1 : 1 - Math.exp(-14 * Math.min(Math.max(dt, 0), 0.1))
    if (pose === 'guard') {
      const pulse = Math.sin(time * 1.7 + phase) * 0.035
      rightShoulder.rotation.z += (0.055 + pulse - rightShoulder.rotation.z) * blend
      leftShoulder.rotation.z += (-0.055 - pulse - leftShoulder.rotation.z) * blend
      actor.hands.right.rotation.y += (0.24 - actor.hands.right.rotation.y) * blend
      actor.hands.right.rotation.z += (-0.08 - actor.hands.right.rotation.z) * blend
      leftHand.rotation.y += (-0.24 - leftHand.rotation.y) * blend
      leftHand.rotation.z += (0.08 - leftHand.rotation.z) * blend
    } else if (pose === 'talk') {
      const cue = Math.sin(time * 1.55 + phase) * 0.035
      rightShoulder.rotation.z += (0.02 + cue - rightShoulder.rotation.z) * blend
      leftShoulder.rotation.z += (-0.02 - cue - leftShoulder.rotation.z) * blend
      actor.hands.right.rotation.y += (0.08 + cue - actor.hands.right.rotation.y) * blend
      leftHand.rotation.y += (-0.08 - cue - leftHand.rotation.y) * blend
    }

  }

  return { root, animate }
}
