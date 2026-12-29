import * as THREE from 'three'

export type CampusRole = 'student' | 'teacher' | 'runner' | 'filmer'
export type CampusPose = 'idle' | 'walk' | 'jog' | 'talk' | 'listen' | 'phone' | 'read' | 'film' | 'wave' | 'sit' | 'stretch'

const TAU = Math.PI * 2
const geometryCache = new Map<string, THREE.BufferGeometry>()
const materialCache = new Map<number, THREE.MeshLambertMaterial>()

function cachedGeometry<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  const existing = geometryCache.get(key)
  if (existing) return existing as T
  const geometry = make()
  geometryCache.set(key, geometry)
  return geometry
}

function box(width: number, height: number, depth: number): THREE.BoxGeometry {
  return cachedGeometry(`box:${width}:${height}:${depth}`, () => new THREE.BoxGeometry(width, height, depth))
}

function cylinder(radiusTop: number, radiusBottom: number, height: number, segments: number): THREE.CylinderGeometry {
  return cachedGeometry(
    `cylinder:${radiusTop}:${radiusBottom}:${height}:${segments}`,
    () => new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
  )
}

function sphere(radius: number, widthSegments: number, heightSegments: number): THREE.SphereGeometry {
  return cachedGeometry(
    `sphere:${radius}:${widthSegments}:${heightSegments}`,
    () => new THREE.SphereGeometry(radius, widthSegments, heightSegments),
  )
}

function hairCap(radius: number): THREE.SphereGeometry {
  return cachedGeometry(`hair-cap:${radius}`, () => new THREE.SphereGeometry(radius, 8, 5, 0, TAU, 0, Math.PI * 0.58))
}

function cone(radius: number, height: number, segments: number): THREE.ConeGeometry {
  return cachedGeometry(`cone:${radius}:${height}:${segments}`, () => new THREE.ConeGeometry(radius, height, segments))
}

function material(color: number): THREE.MeshLambertMaterial {
  let value = materialCache.get(color)
  if (!value) {
    value = new THREE.MeshLambertMaterial({ color, flatShading: true })
    materialCache.set(color, value)
  }
  return value
}

function addMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number, castsShadow = true): THREE.Mesh {
  const value = new THREE.Mesh(geometry, material(color))
  value.castShadow = castsShadow
  value.receiveShadow = false
  parent.add(value)
  return value
}

function mix(current: number, target: number, amount: number): number {
  return current + (target - current) * amount
}

function mixAngle(current: number, target: number, amount: number): number {
  let delta = target - current
  while (delta > Math.PI) delta -= TAU
  while (delta < -Math.PI) delta += TAU
  return current + delta * amount
}

interface Palette {
  skin: number
  hair: number
  shirt: number
  sleeve: number
  forearm: number
  pants: number
  shin: number
  shoes: number
  accent: number
  bag: number
  hat: number
}

const SKIN_TONES = [0xf1c8a7, 0xe4ad87, 0xc98766, 0xf4d2b3]
const HAIR_TONES = [0x171719, 0x2b211d, 0x4a2d23, 0x6c4633]
const STUDENT_SHIRTS = [0x2f5d8f, 0xe3e0d5, 0xb94f49, 0x4d8060, 0xce8a31, 0x824869, 0x26334a, 0x81a7ac, 0xa6a37d, 0x7566a3, 0xe9b2ac]
const STUDENT_PANTS = [0x26374d, 0x4b4c45, 0x24252b]
const TEACHER_JACKETS = [0x3e4d59, 0x695447, 0x5b5d58]
const RUNNER_TOPS = [0xc94c42, 0x2f7c78, 0xe09a3a, 0x596faf]
const FILMER_TOPS = [0x42554d, 0x59636f, 0x6c4d43]

function paletteFor(role: CampusRole, seed: number): Palette {
  const skin = SKIN_TONES[(seed >>> 3) % SKIN_TONES.length]
  const hair = HAIR_TONES[(seed >>> 7) % HAIR_TONES.length]
  const variant = seed % 3

  if (role === 'teacher') {
    return {
      skin,
      hair,
      shirt: TEACHER_JACKETS[variant],
      sleeve: TEACHER_JACKETS[variant],
      forearm: TEACHER_JACKETS[variant],
      pants: [0x30353d, 0x51483e, 0x252b32][variant],
      shin: [0x30353d, 0x51483e, 0x252b32][variant],
      shoes: [0x292a2c, 0x5a3e31, 0x343a42][variant],
      accent: [0xe8e0cf, 0xb7c7ca, 0xc1a576][variant],
      bag: [0x5f4032, 0x35434a, 0x4b4a43][variant],
      hat: 0x3f4548,
    }
  }

  if (role === 'runner') {
    return {
      skin,
      hair,
      shirt: RUNNER_TOPS[variant],
      sleeve: skin,
      forearm: skin,
      pants: [0x252a36, 0x323c48, 0x34302f][variant],
      shin: skin,
      shoes: [0xe4e8e7, 0xd9c965, 0xd8e2ed][variant],
      accent: [0xf1d47f, 0xe9eee9, 0xf5d0bd][variant],
      bag: 0x3d454b,
      hat: [0x363c46, 0x465e58, 0x724b40][variant],
    }
  }

  if (role === 'filmer') {
    return {
      skin,
      hair,
      shirt: FILMER_TOPS[variant],
      sleeve: FILMER_TOPS[variant],
      forearm: skin,
      pants: [0x30343b, 0x4a4b45, 0x273a43][variant],
      shin: [0x30343b, 0x4a4b45, 0x273a43][variant],
      shoes: [0x292e33, 0x554a3e, 0x313a35][variant],
      accent: [0xd1b36c, 0xb8c6bc, 0xd3945d][variant],
      bag: [0x293237, 0x4d463d, 0x34463f][variant],
      hat: [0x303a3b, 0x4d4f4b, 0x6a493c][variant],
    }
  }

  return {
    skin,
    hair,
    shirt: STUDENT_SHIRTS[seed % STUDENT_SHIRTS.length],
    sleeve: STUDENT_SHIRTS[seed % STUDENT_SHIRTS.length],
    forearm: skin,
    pants: STUDENT_PANTS[(seed >>> 5) % STUDENT_PANTS.length],
    shin: STUDENT_PANTS[(seed >>> 5) % STUDENT_PANTS.length],
    shoes: [0x2a3039, 0xede8d8, 0x423934][variant],
    accent: [0xd7b15f, 0x719bb4, 0xe0b28c][variant],
    bag: [0x394f63, 0x5d4e43, 0x3c5d4b][variant],
    hat: 0x39434a,
  }
}

interface LimbPair {
  hip: THREE.Group
  knee: THREE.Group
}

interface ArmRig {
  shoulder: THREE.Group
  elbow: THREE.Group
  hand: THREE.Group
}

function makeLeg(parent: THREE.Group, side: number, hipHeight: number, thighColor: number, shinColor: number, shoeColor: number): LimbPair {
  const hip = new THREE.Group()
  hip.position.set(side * 0.105, hipHeight, 0)

  const thigh = addMesh(hip, cylinder(0.086, 0.071, 0.44, 7), thighColor)
  thigh.position.y = -0.22

  const knee = new THREE.Group()
  knee.position.y = -0.44
  const shin = addMesh(knee, cylinder(0.066, 0.052, 0.44, 7), shinColor)
  shin.position.y = -0.22

  const ankle = new THREE.Group()
  ankle.position.y = -0.44
  const shoe = addMesh(ankle, box(0.145, 0.08, 0.275), shoeColor)
  shoe.position.set(0, -0.015, 0.055)

  knee.add(shin, ankle)
  hip.add(thigh, knee)
  parent.add(hip)
  return { hip, knee }
}

function makeArm(parent: THREE.Group, side: number, skin: number, sleeve: number, forearm: number): ArmRig {
  const shoulder = new THREE.Group()
  shoulder.position.set(side * 0.225, 0.58, 0)
  const upper = addMesh(shoulder, cylinder(0.06, 0.052, 0.29, 6), sleeve)
  upper.position.y = -0.145

  const elbow = new THREE.Group()
  elbow.position.y = -0.29
  const lower = addMesh(elbow, cylinder(0.048, 0.041, 0.255, 6), forearm)
  lower.position.y = -0.1275

  const hand = new THREE.Group()
  hand.position.y = -0.255
  const palm = addMesh(hand, sphere(0.05, 7, 5), skin, false)
  palm.scale.set(0.9, 1.05, 0.8)

  elbow.add(lower, hand)
  shoulder.add(upper, elbow)
  parent.add(shoulder)
  return { shoulder, elbow, hand }
}

/** 建立腳底在原點、面朝本地 +Z 的低多邊數校園 NPC。 */
export function makeCrowdActor(
  id: number,
  role: CampusRole,
): {
  root: THREE.Group
  animate: (pose: CampusPose, time: number, speed: number, distance: number, gaze: number, dt: number) => void
} {
  const seed = (Math.imul((id + 53) ^ 0x39ac, 0x9e3779b1) ^ (id * 5701)) >>> 0
  const phaseOffset = (seed % 6283) / 1000
  const palette = paletteFor(role, seed)
  const hipHeight = 0.88

  const root = new THREE.Group()
  root.name = `crowd-actor-${id}-${role}`
  const rig = new THREE.Group()
  root.add(rig)

  const leftLeg = makeLeg(rig, -1, hipHeight, palette.pants, palette.shin, palette.shoes)
  const rightLeg = makeLeg(rig, 1, hipHeight, palette.pants, palette.shin, palette.shoes)
  const pelvis = addMesh(rig, box(0.35, 0.16, 0.23), palette.pants)
  pelvis.position.set(0, hipHeight + 0.02, 0)

  const upper = new THREE.Group()
  upper.position.y = hipHeight
  rig.add(upper)

  const torso = addMesh(upper, cylinder(0.205, 0.17, 0.56, 8), palette.shirt)
  torso.position.y = 0.35
  torso.scale.z = 0.67

  const frontDetail = addMesh(upper, box(role === 'teacher' ? 0.18 : 0.21, 0.045, 0.012), palette.accent, false)
  frontDetail.position.set(0, 0.37, 0.128)
  if (role === 'teacher') frontDetail.scale.y = 2.8
  if (role === 'filmer') frontDetail.scale.x = 0.58

  const head = new THREE.Group()
  head.position.y = 0.62
  const neck = addMesh(head, cylinder(0.052, 0.057, 0.1, 6), palette.skin, false)
  neck.position.y = -0.025
  const skull = addMesh(head, sphere(0.118, 10, 7), palette.skin)
  skull.position.y = 0.105
  skull.scale.set(0.95, 1.08, 0.94)

  const hair = addMesh(head, hairCap(0.137), palette.hair)
  hair.position.set(0, 0.145, -0.012)
  const backHair = addMesh(head, sphere(0.095, 8, 5), palette.hair, false)
  backHair.position.set(0, 0.095, -0.085)
  backHair.scale.set(1, 1.05, 0.56)

  if (role === 'student' && (seed >>> 9) % 3 !== 0) {
    const longHair = addMesh(head, sphere(0.13, 8, 6), palette.hair, false)
    longHair.position.set(0, 0.024, -0.079)
    longHair.scale.set(1.04, 1.44, 0.58)
    if ((seed >>> 13) % 2) {
      const tie = addMesh(head, sphere(0.065, 7, 5), palette.hair, false)
      tie.position.set(0, 0.19, -0.135)
      tie.scale.set(0.95, 1.36, 1.1)
    }
  }
  if (role === 'runner') {
    const band = addMesh(head, box(0.255, 0.035, 0.035), palette.accent, false)
    band.position.set(0, 0.198, 0.045)
    band.rotation.x = -0.05
    const ponytail = addMesh(head, sphere(0.075, 7, 5), palette.hair, false)
    ponytail.position.set(0, 0.145, -0.14)
    ponytail.scale.set(0.8, 1.25, 0.7)
  } else if (role === 'filmer') {
    const crown = addMesh(head, cylinder(0.14, 0.15, 0.09, 8), palette.hat)
    crown.position.y = 0.215
    const brim = addMesh(head, box(0.27, 0.025, 0.18), palette.hat, false)
    brim.position.set(0, 0.175, 0.065)
  } else if (role === 'teacher') {
    const bun = addMesh(head, sphere(0.075, 7, 5), palette.hair, false)
    bun.position.set(0.075, 0.2, -0.09)
    bun.scale.set(0.9, 1.1, 0.7)
  }

  for (const side of [-1, 1]) {
    const eye = addMesh(head, sphere(0.014, 6, 4), 0x171719, false)
    eye.position.set(side * 0.041, 0.11, 0.111)
    const ear = addMesh(head, sphere(0.027, 6, 4), palette.skin, false)
    ear.position.set(side * 0.117, 0.105, 0.0)
  }
  const nose = addMesh(head, cone(0.018, 0.045, 5), palette.skin, false)
  nose.position.set(0, 0.083, 0.111)
  nose.rotation.x = Math.PI / 2
  const mouth = addMesh(head, box(0.038, 0.009, 0.008), 0x7c3c3b, false)
  mouth.position.set(0, 0.047, 0.112)

  upper.add(torso, head)
  const leftArm = makeArm(upper, -1, palette.skin, palette.sleeve, palette.forearm)
  const rightArm = makeArm(upper, 1, palette.skin, palette.sleeve, palette.forearm)

  let clipboard: THREE.Group | undefined
  if (role === 'teacher') {
    clipboard = new THREE.Group()
    const board = addMesh(clipboard, box(0.17, 0.235, 0.025), 0x967252, false)
    board.position.z = 0.015
    const paper = addMesh(clipboard, box(0.145, 0.19, 0.009), 0xe9e3d1, false)
    paper.position.set(0, -0.008, 0.033)
    const clip = addMesh(clipboard, box(0.06, 0.018, 0.012), 0x555b5b, false)
    clip.position.set(0, 0.102, 0.038)
    clipboard.position.set(0, -0.02, 0.04)
    leftArm.hand.add(clipboard)
  }

  if (role === 'teacher') {
    const lensL = addMesh(head, box(0.055, 0.039, 0.012), 0x25292c, false)
    lensL.position.set(-0.044, 0.112, 0.12)
    const lensR = addMesh(head, box(0.055, 0.039, 0.012), 0x25292c, false)
    lensR.position.set(0.044, 0.112, 0.12)
    const bridge = addMesh(head, box(0.035, 0.012, 0.012), 0x25292c, false)
    bridge.position.set(0, 0.113, 0.12)

    const lanyardL = addMesh(upper, box(0.016, 0.27, 0.012), palette.accent, false)
    lanyardL.position.set(-0.038, 0.285, 0.132)
    lanyardL.rotation.z = -0.18
    const lanyardR = addMesh(upper, box(0.016, 0.27, 0.012), palette.accent, false)
    lanyardR.position.set(0.038, 0.285, 0.132)
    lanyardR.rotation.z = 0.18
    const badge = addMesh(upper, box(0.058, 0.072, 0.014), 0xe2d5ae, false)
    badge.position.set(0, 0.14, 0.14)
  }

  if (role === 'student') {
    const backpack = new THREE.Group()
    const pack = addMesh(backpack, box(0.31, 0.38, 0.13), palette.bag)
    pack.position.set(0, 0.19, -0.17)
    const strapL = addMesh(backpack, box(0.035, 0.42, 0.035), palette.bag, false)
    strapL.position.set(-0.135, 0.23, -0.105)
    strapL.rotation.z = -0.09
    const strapR = addMesh(backpack, box(0.035, 0.42, 0.035), palette.bag, false)
    strapR.position.set(0.135, 0.23, -0.105)
    strapR.rotation.z = 0.09
    upper.add(backpack)
  }

  if (role === 'runner') {
    const wristL = addMesh(leftArm.hand, box(0.064, 0.032, 0.064), palette.accent, false)
    wristL.position.y = 0.018
    const wristR = addMesh(rightArm.hand, box(0.064, 0.032, 0.064), palette.accent, false)
    wristR.position.y = 0.018
    const bottle = new THREE.Group()
    const bottleBody = addMesh(bottle, cylinder(0.034, 0.038, 0.145, 7), 0x9cb7ae, false)
    bottleBody.position.y = 0.075
    const bottleCap = addMesh(bottle, cylinder(0.027, 0.027, 0.025, 7), palette.accent, false)
    bottleCap.position.y = 0.16
    bottle.position.set(-0.25, 0.77, 0.035)
    rig.add(bottle)
  }

  if (role === 'filmer') {
    const strap = addMesh(upper, box(0.035, 0.78, 0.027), palette.bag, false)
    strap.position.set(0.015, 0.24, 0.132)
    strap.rotation.z = 0.4
    const shoulderPatch = addMesh(upper, box(0.09, 0.07, 0.02), palette.accent, false)
    shoulderPatch.position.set(-0.17, 0.53, 0.035)
    shoulderPatch.rotation.z = -0.2
  }

  const book = new THREE.Group()
  const cover = addMesh(book, box(0.285, 0.025, 0.215), 0x8b5a3f, false)
  cover.position.z = -0.004
  const pages = addMesh(book, box(0.265, 0.012, 0.2), 0xf1e6c9, false)
  pages.position.z = 0.014
  upper.add(book)
  book.visible = false

  const phone = new THREE.Group()
  const phoneBody = addMesh(phone, box(0.068, 0.12, 0.014), 0x20252c, false)
  phoneBody.position.z = 0.003
  const phoneScreen = addMesh(phone, box(0.052, 0.092, 0.006), 0x8eb6bd, false)
  phoneScreen.position.z = 0.013
  upper.add(phone)
  phone.visible = false

  const cameraProp = new THREE.Group()
  const cameraBody = addMesh(cameraProp, box(0.145, 0.105, 0.095), 0x25282b, false)
  cameraBody.position.z = 0.005
  const lens = addMesh(cameraProp, cylinder(0.04, 0.045, 0.045, 8), 0x111417, false)
  lens.rotation.x = Math.PI / 2
  lens.position.z = 0.074
  const lensGlass = addMesh(cameraProp, cylinder(0.026, 0.026, 0.008, 8), 0x6d979b, false)
  lensGlass.rotation.x = Math.PI / 2
  lensGlass.position.z = 0.1
  const grip = addMesh(cameraProp, box(0.035, 0.11, 0.05), 0x34383a, false)
  grip.position.set(-0.073, -0.015, 0.0)
  upper.add(cameraProp)
  cameraProp.visible = role === 'filmer'

  root.scale.setScalar(role === 'teacher' ? 1.03 : role === 'runner' ? 0.98 : 1)

  let rigY = 0
  let bookX = 0
  let bookY = 0.28
  let bookZ = 0.1
  let bookRotX = -0.18
  let phoneX = 0.2
  let phoneY = 0.26
  let phoneZ = 0.1
  let phoneRotX = -0.1
  let cameraX = 0.2
  let cameraY = 0.18
  let cameraZ = 0.12
  let cameraRotX = 0.45

  const animate = (pose: CampusPose, time: number, speed: number, distance: number, gaze: number, dt: number): void => {
    const frameDt = Math.min(Math.max(dt, 0), 0.1)
    const jointBlend = frameDt === 0 ? 0 : 1 - Math.exp(-12 * frameDt)
    const propBlend = frameDt === 0 ? 0 : 1 - Math.exp(-15 * frameDt)
    const idleSway = Math.sin(time * 1.65 + phaseOffset)
    const idleBreath = Math.sin(time * 2.05 + phaseOffset * 0.7)
    const walkPhase = distance * 5.35 + phaseOffset
    const jogPhase = distance * 3.4 + phaseOffset
    const walkStep = Math.sin(walkPhase)
    const jogStep = Math.sin(jogPhase)
    const walkAmount = Math.min(1, Math.abs(speed) / 1.35)
    const jogAmount = Math.min(1, Math.abs(speed) / 2.5)

    let rigYTarget = 0
    let upperXTarget = idleBreath * 0.008
    let upperZTarget = idleSway * 0.012
    let hipLTarget = idleSway * 0.018
    let hipRTarget = -idleSway * 0.018
    let kneeLTarget = 0.025
    let kneeRTarget = 0.025
    let shoulderLTarget = idleSway * 0.025
    let shoulderRTarget = -idleSway * 0.025
    let elbowLTarget = 0.035
    let elbowRTarget = 0.035
    let headXTarget = 0
    let headYTarget = gaze
    let headZTarget = 0

    let bookXTarget = 0
    let bookYTarget = 0.28
    let bookZTarget = 0.1
    let bookRotTarget = -0.18
    let phoneXTarget = 0.2
    let phoneYTarget = 0.26
    let phoneZTarget = 0.1
    let phoneRotTarget = -0.1
    let cameraXTarget = 0.2
    let cameraYTarget = 0.18
    let cameraZTarget = 0.12
    let cameraRotTarget = 0.45

    switch (pose) {
      case 'walk':
        hipLTarget = walkStep * 0.42 * walkAmount
        hipRTarget = -walkStep * 0.42 * walkAmount
        kneeLTarget = 0.025 + Math.max(0, Math.cos(walkPhase) * -1) * 0.46 * walkAmount
        kneeRTarget = 0.025 + Math.max(0, Math.cos(walkPhase)) * 0.46 * walkAmount
        shoulderLTarget = -walkStep * 0.43 * walkAmount
        shoulderRTarget = walkStep * 0.43 * walkAmount
        elbowLTarget = 0.035 + Math.max(0, -walkStep) * 0.08 * walkAmount
        elbowRTarget = 0.035 + Math.max(0, walkStep) * 0.08 * walkAmount
        upperXTarget = walkStep * 0.014
        upperZTarget = walkStep * 0.018
        break
      case 'jog':
        hipLTarget = jogStep * 0.78 * jogAmount
        hipRTarget = -jogStep * 0.78 * jogAmount
        kneeLTarget = 0.05 + Math.max(0, -Math.cos(jogPhase)) * 1.1 * jogAmount
        kneeRTarget = 0.05 + Math.max(0, Math.cos(jogPhase)) * 1.1 * jogAmount
        shoulderLTarget = -jogStep * 0.68 * jogAmount
        shoulderRTarget = jogStep * 0.68 * jogAmount
        elbowLTarget = -1.05 + Math.max(0, -jogStep) * 0.12 * jogAmount
        elbowRTarget = -1.05 + Math.max(0, jogStep) * 0.12 * jogAmount
        upperXTarget = 0.035 + Math.abs(jogStep) * 0.018
        upperZTarget = jogStep * 0.024
        break
      case 'talk': {
        const gesture = Math.sin(time * 2.1 + phaseOffset)
        const gesture2 = Math.sin(time * 2.1 + phaseOffset + 1.7)
        shoulderLTarget = -0.32 + gesture * 0.22
        shoulderRTarget = -0.5 + gesture2 * 0.2
        elbowLTarget = -0.32 + gesture2 * 0.18
        elbowRTarget = -0.12 + gesture * 0.16
        upperXTarget = 0.018 + idleBreath * 0.009
        upperZTarget = gesture * 0.018
        headYTarget = gaze + gesture * 0.045
        headZTarget = gesture2 * 0.025
        break
      }
      case 'listen':
        shoulderLTarget = 0.05
        shoulderRTarget = -0.02
        elbowLTarget = 0.12
        elbowRTarget = 0.1
        headXTarget = 0.075
        headYTarget = gaze + 0.12
        headZTarget = 0.035
        upperZTarget = -0.012
        break
      case 'phone':
        shoulderLTarget = -0.06
        shoulderRTarget = -1.1
        elbowLTarget = 0.13
        elbowRTarget = -0.72 + Math.sin(time * 1.6 + phaseOffset) * 0.025
        headXTarget = 0.16
        headYTarget = gaze + 0.08
        upperXTarget = 0.035
        phoneXTarget = 0.18
        phoneYTarget = 0.5
        phoneZTarget = 0.27
        phoneRotTarget = -0.17
        break
      case 'read':
        shoulderLTarget = -0.72
        shoulderRTarget = -0.77
        elbowLTarget = -0.34
        elbowRTarget = -0.36
        headXTarget = 0.17
        headYTarget = gaze
        upperXTarget = 0.085
        bookXTarget = 0
        bookYTarget = 0.3
        bookZTarget = 0.29
        bookRotTarget = -0.24
        break
      case 'film':
        shoulderLTarget = -0.94
        shoulderRTarget = -0.98
        elbowLTarget = -0.68
        elbowRTarget = -0.7
        headXTarget = 0.02
        headYTarget = gaze
        upperXTarget = 0.055
        cameraXTarget = 0
        cameraYTarget = 0.52
        cameraZTarget = 0.28
        cameraRotTarget = 0.02
        break
      case 'wave':
        shoulderLTarget = 0.04
        shoulderRTarget = -2.66
        elbowLTarget = 0.1
        elbowRTarget = 0.25 + Math.sin(time * 7 + phaseOffset) * 0.3
        headYTarget = gaze + 0.14
        upperZTarget = 0.02
        break
      case 'sit':
        rigYTarget = -0.43
        hipLTarget = -Math.PI / 2
        hipRTarget = -Math.PI / 2
        kneeLTarget = Math.PI / 2
        kneeRTarget = Math.PI / 2
        shoulderLTarget = -0.72
        shoulderRTarget = -0.77
        elbowLTarget = -0.34
        elbowRTarget = -0.36
        headXTarget = 0.2
        upperXTarget = 0.14
        bookXTarget = 0
        bookYTarget = 0.34
        bookZTarget = 0.33
        bookRotTarget = -0.3
        break
      case 'stretch':
        shoulderLTarget = -2.78 + Math.sin(time * 1.8 + phaseOffset) * 0.08
        shoulderRTarget = -2.78 + Math.sin(time * 1.8 + phaseOffset + 0.5) * 0.08
        elbowLTarget = 0.02
        elbowRTarget = 0.02
        hipLTarget = Math.sin(time * 1.8 + phaseOffset) * 0.12
        hipRTarget = -hipLTarget
        headXTarget = -0.035
        upperXTarget = -0.02
        break
      case 'idle':
        break
    }

    rigY = mix(rigY, rigYTarget, jointBlend)
    upper.rotation.x = mix(upper.rotation.x, upperXTarget, jointBlend)
    upper.rotation.z = mix(upper.rotation.z, upperZTarget, jointBlend)

    leftLeg.hip.rotation.x = mix(leftLeg.hip.rotation.x, hipLTarget, jointBlend)
    rightLeg.hip.rotation.x = mix(rightLeg.hip.rotation.x, hipRTarget, jointBlend)
    leftLeg.knee.rotation.x = mix(leftLeg.knee.rotation.x, kneeLTarget, jointBlend)
    rightLeg.knee.rotation.x = mix(rightLeg.knee.rotation.x, kneeRTarget, jointBlend)
    // 腳跟相對踝點低 5.5 cm（在根節點計入）；屈膝時下沉骨盆，讓支撐腳保持接地。
    const reachL = 0.44 * (Math.cos(leftLeg.hip.rotation.x) + Math.cos(leftLeg.hip.rotation.x + leftLeg.knee.rotation.x))
    const reachR = 0.44 * (Math.cos(rightLeg.hip.rotation.x) + Math.cos(rightLeg.hip.rotation.x + rightLeg.knee.rotation.x))
    rig.position.y = rigY + (pose === 'walk' || pose === 'jog' ? Math.max(-0.095, Math.max(reachL, reachR) - hipHeight) : 0)
    leftArm.shoulder.rotation.x = mix(leftArm.shoulder.rotation.x, shoulderLTarget, jointBlend)
    rightArm.shoulder.rotation.x = mix(rightArm.shoulder.rotation.x, shoulderRTarget, jointBlend)
    leftArm.elbow.rotation.x = mix(leftArm.elbow.rotation.x, elbowLTarget, jointBlend)
    rightArm.elbow.rotation.x = mix(rightArm.elbow.rotation.x, elbowRTarget, jointBlend)
    head.rotation.x = mix(head.rotation.x, headXTarget, jointBlend)
    head.rotation.y = mixAngle(head.rotation.y, headYTarget, jointBlend)
    head.rotation.z = mix(head.rotation.z, headZTarget, jointBlend)

    bookX = mix(bookX, bookXTarget, propBlend)
    bookY = mix(bookY, bookYTarget, propBlend)
    bookZ = mix(bookZ, bookZTarget, propBlend)
    bookRotX = mix(bookRotX, bookRotTarget, propBlend)
    book.position.set(bookX, bookY, bookZ)
    book.rotation.x = bookRotX

    phoneX = mix(phoneX, phoneXTarget, propBlend)
    phoneY = mix(phoneY, phoneYTarget, propBlend)
    phoneZ = mix(phoneZ, phoneZTarget, propBlend)
    phoneRotX = mix(phoneRotX, phoneRotTarget, propBlend)
    phone.position.set(phoneX, phoneY, phoneZ)
    phone.rotation.x = phoneRotX

    cameraX = mix(cameraX, cameraXTarget, propBlend)
    cameraY = mix(cameraY, cameraYTarget, propBlend)
    cameraZ = mix(cameraZ, cameraZTarget, propBlend)
    cameraRotX = mix(cameraRotX, cameraRotTarget, propBlend)
    cameraProp.position.set(cameraX, cameraY, cameraZ)
    cameraProp.rotation.x = cameraRotX

    book.visible = pose === 'read' || pose === 'sit'
    phone.visible = pose === 'phone'
    cameraProp.visible = role === 'filmer' || pose === 'film'
    if (clipboard) clipboard.visible = pose !== 'read' && pose !== 'sit' && pose !== 'film'
  }

  return { root, animate }
}
