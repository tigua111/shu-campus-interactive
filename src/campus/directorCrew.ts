import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { makeCrowdActor, type CampusPose } from './crowdActor'
import { part as addMesh, reuse, Surface } from './crowdSurface'

const DIRECTOR_BURGUNDY = 0x731d35
const DIRECTOR_LAPEL = 0x541326
const BLACK = 0x101216
const BLACK_SOFT = 0x1c1d21
const WHITE = 0xf8f7f1
const ID_BLUE = 0x365b9b
const LENS = 0x111318

// These ids preserve teacher 118 as the adult female face and choose only the male teacher faces
// (8/9) for the six suits. The gaps are intentional: teacher ids 121/122 resolve to female faces.
const BLACK_SUIT_IDS = [119, 120, 123, 124, 127, 128] as const

type CrewActor = Pick<ReturnType<typeof makeCrowdActor>, 'root' | 'animate'>

type HiddenPropGroups = THREE.Group[]

function rounded(key: string, width: number, height: number, depth: number, radius: number) {
  return reuse(
    `director-crew:${key}`,
    () => new RoundedBoxGeometry(width, height, depth, 1, radius),
  )
}

function box(key: string, width: number, height: number, depth: number) {
  return reuse(`director-crew:${key}`, () => new THREE.BoxGeometry(width, height, depth))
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
  mesh.name = `director-crew-${name}`
  mesh.position.set(position[0], position[1], position[2])
  mesh.scale.set(scale[0], scale[1], scale[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

function recolourWear(root: THREE.Group, colour: number) {
  // Atlas materials are cloned per crew actor. Ordinary crowd batches and the shared wardrobe
  // material therefore never get recoloured by this special scene character.
  root.traverse((object) => {
    if (
      !(object instanceof THREE.Mesh) ||
      object.geometry.userData.atlas !== 'wear' ||
      !(object.material instanceof THREE.MeshLambertMaterial)
    )
      return
    const material = object.material.clone()
    material.color.setHex(colour)
    object.material = material
  })
}

function tintLegs(actor: ReturnType<typeof makeCrowdActor>, colour: number) {
  for (const leg of actor.hands.legs) {
    leg.hip.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshLambertMaterial)) return
      const material = object.material.clone()
      material.color.setHex(colour)
      object.material = material
    })
    leg.knee.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshLambertMaterial)) return
      const material = object.material.clone()
      material.color.setHex(colour)
      object.material = material
    })
  }
}

function hideTeacherDetails(actor: ReturnType<typeof makeCrowdActor>) {
  // dress() adds shirt, neck and collar first, followed by the teacher-only staff piping and ID
  // pieces. Hide only those latter direct meshes; the new suit remains an ordinary local overlay.
  const directMeshes = actor.hands.upper.children.filter(
    (child): child is THREE.Mesh => child instanceof THREE.Mesh,
  )
  directMeshes.slice(3).forEach((mesh) => {
    mesh.visible = false
  })
}

function findArmGroup(actor: ReturnType<typeof makeCrowdActor>, side: -1 | 1): THREE.Group | null {
  if (side === 1) {
    const shoulder = actor.hands.right.parent?.parent
    return shoulder instanceof THREE.Group ? shoulder : null
  }
  return (
    actor.hands.upper.children.find(
      (child): child is THREE.Group =>
        child instanceof THREE.Group && child.position.x < -0.15 && Math.abs(child.position.y - 0.488) < 0.04,
    ) ?? null
  )
}

function hideBaseProps(actor: ReturnType<typeof makeCrowdActor>): HiddenPropGroups {
  const upper = actor.hands.upper
  const keep = new Set<THREE.Object3D>([actor.hands.head])
  for (const arm of [findArmGroup(actor, -1), findArmGroup(actor, 1)]) {
    if (arm) keep.add(arm)
  }
  const hidden: THREE.Group[] = []
  for (const child of upper.children) {
    if (child instanceof THREE.Group && !keep.has(child)) {
      child.visible = false
      hidden.push(child)
    }
  }
  if (actor.hands.clipboard) actor.hands.clipboard.visible = false
  actor.hands.book.visible = false
  actor.hands.cameraProp.visible = false
  if (actor.hands.drink) actor.hands.drink.visible = false
  return hidden
}

function keepHandsEmpty(actor: ReturnType<typeof makeCrowdActor>, hidden: HiddenPropGroups) {
  // makeCrowdActor can reveal its generic book/phone/camera for other campus roles. These
  // characters are always empty-handed, including if a caller probes an unrelated pose.
  hidden.forEach((group) => {
    group.visible = false
  })
  if (actor.hands.clipboard) actor.hands.clipboard.visible = false
  actor.hands.book.visible = false
  actor.hands.cameraProp.visible = false
  if (actor.hands.drink) actor.hands.drink.visible = false
}

// 前襟沿原教師上衣的胸、肩和領口弧度收窄。兩側翻領與白襯衫共用同一條接縫。
function tailoredFront(upper: THREE.Group, director: boolean) {
  // 高度、襯衫半寬、翻領外緣、胸前深度（mm）。
  const rows = [
    [220, 1, 7, 122], [317, 27, 64, 129], [401, 49, 108, 133],
    [449, 60, 129, 126], [476, 66, 102, 118], [482, 67, 126, 114],
    [515, 74, 110, 100], [548, 60, 78, 82],
  ]
  for (const side of [-1, 0, 1]) {
    const geom = reuse(`director-crew:front:${side}`, () => {
      const s = new Surface()
      rows.forEach(([y, inner, outer, z], row) => {
        const left = side === 0 ? -inner : side < 0 ? -outer : inner
        const right = side === 0 ? inner : side < 0 ? -inner : outer
        for (let j=0; j<=4; j++) {
          const x = left + (right-left)*j/4
          const depth = z - x*x/540 + (side && j===2 ? 5 : 0)
          const k = s.v(x*.001, y*.001, depth*.001, side && j===2 ? 1.2 : 1)
          if (row && j) s.quad(k-6,k-5,k,k-1)
        }
      })
      return s.bake()
    })
    const edge = side<0 ? 'left' : 'right'
    const name = side ? `${director ? 'director' : 'black'}-jacket-${edge}` :
      director ? 'white-blouse-front' : 'white-shirt-front'
    costumePart(upper,geom,side ? (director ? DIRECTOR_BURGUNDY : BLACK_SOFT) : WHITE,[0,0,0],name)
  }
}

function addBlackSunglasses(head: THREE.Group) {
  for (const side of [-1, 1] as const) {
    const lens = costumePart(
      head,
      rounded('sunglasses-lens', 0.052, 0.029, 0.008, 0.005),
      LENS,
      [side * 0.034, 0.105, 0.111],
      side < 0 ? 'sunglasses-left' : 'sunglasses-right',
    )
    lens.rotation.y = side * 0.18
  }
  costumePart(head, box('sunglasses-bridge', 0.027, 0.008, 0.009), LENS, [0, 0.105, 0.111], 'sunglasses-bridge')
}

function addBlackSuit(actor: ReturnType<typeof makeCrowdActor>) {
  const upper = actor.hands.upper

  tailoredFront(upper, false)
  const knot = costumePart(upper, rounded('black-tie-knot', .04, .04, .018, .005), BLACK, [0, .512, .11], 'black-tie-knot')
  knot.rotation.z = Math.PI / 4
  const tie = reuse('director-crew:tie', () => {
    const s = new Surface()
    for (const [y, width, depth] of [[265, 1, 130], [284, 21, 133], [401, 16, 138], [451, 14, 131], [501, 11, 113]]) {
      s.v(-width*.001,y*.001,depth*.001)
      const k = s.v(width*.001,y*.001,depth*.001)
      if (k>1) s.quad(k-3,k-2,k,k-1)
    }
    return s.bake()
  })
  costumePart(upper,tie,BLACK,[0,0,0],'black-tie')
  addBlackSunglasses(actor.hands.head)
}

function addDirectorSuit(actor: ReturnType<typeof makeCrowdActor>) {
  const upper = actor.hands.upper
  tailoredFront(upper, true)
  // Clip the badge to the jacket, just above the pocket.
  const badge = new THREE.Group()
  upper.add(badge)
  badge.position.set(.096,.32,.114)
  badge.rotation.y = .37
  costumePart(badge, rounded('director-id-card', .072, .091, .008, .004), WHITE, [0,0,0], 'director-id-card')
  costumePart(badge, box('director-id-strip', .068, .018, .01), ID_BLUE, [0,.031,.002], 'director-id-strip')
  costumePart(badge, box('director-id-clip', .022, .021, .009), DIRECTOR_LAPEL, [0,.048,.002], 'director-id-clip')
}

function finishActor(
  actor: ReturnType<typeof makeCrowdActor>,
  hidden: HiddenPropGroups,
  rootName: string,
  userData: Record<string, unknown>,
  phase: number,
): CrewActor {
  const root = actor.root
  root.name = rootName
  Object.assign(root.userData, userData, {
    contactShadow: 'use CrowdRenderer shadow',
    rootMotion: false,
    emptyHands: true,
  })

  const animate = (
    pose: CampusPose,
    time: number,
    speed: number,
    distance: number,
    gaze: number,
    dt: number,
    progress = 0,
  ): void => {
    actor.animate(pose, time + phase, speed, distance, gaze, dt, progress)
    keepHandsEmpty(actor, hidden)
  }

  // Updating the matrix is safe for scene registration and never translates the root.
  root.updateMatrixWorld(true)
  return { root, animate }
}

/** Build the mature female campus director in a burgundy suit, with a white blouse and ID card. */
export function makeDirector(): CrewActor {
  const actor = makeCrowdActor(118, 'teacher')
  hideTeacherDetails(actor)
  const hidden = hideBaseProps(actor)
  recolourWear(actor.root, DIRECTOR_BURGUNDY)
  tintLegs(actor, 0x29252b)
  addDirectorSuit(actor)

  return finishActor(
    actor,
    hidden,
    'director',
    {
      crewRole: 'director',
      gender: 'female',
      face: 'mature-female-teacher-118',
      hairstyle: 'long professional hair',
      uniform: 'burgundy red suit jacket with white blouse and fictional ID card',
      hat: false,
      baseCrowdId: 118,
    },
    0.41,
  )
}

/** Build one of the six empty-handed male black-suit crew members. */
export function makeBlackSuit(index: number): CrewActor {
  if (!Number.isInteger(index) || index < 0 || index > 5) {
    throw new RangeError('makeBlackSuit index must be an integer from 0 to 5')
  }

  const baseId = BLACK_SUIT_IDS[index]
  const actor = makeCrowdActor(baseId, 'teacher')
  hideTeacherDetails(actor)
  const hidden = hideBaseProps(actor)
  recolourWear(actor.root, BLACK)
  tintLegs(actor, BLACK)
  addBlackSuit(actor)

  return finishActor(
    actor,
    hidden,
    `black-suit-${index}`,
    {
      crewRole: 'black-suit',
      suitIndex: index,
      gender: 'male',
      face: 'adult-male-teacher',
      uniform: 'black suit, white shirt collar, black tie and black shoes',
      sunglasses: true,
      hat: false,
      baseCrowdId: baseId,
    },
    0.77 + index * 0.33,
  )
}
