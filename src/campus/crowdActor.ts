import * as THREE from 'three'
import { makeArm, makeLeg } from './crowdLimbs'
import { ADULT_STATURE_SCALE, appearance, dress } from './crowdWear'
import { addHead } from './crowdHead'
import { part as addMesh, reuse } from './crowdSurface'

export type CampusRole = 'student' | 'teacher' | 'runner' | 'filmer'
export type CampusPose =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'talk'
  | 'listen'
  | 'phone'
  | 'read'
  | 'film'
  | 'wave'
  | 'sit'
  | 'stretch'
  | 'recoil'
  | 'angry'
  | 'punch'
  | 'guard'
  | 'smoke'

function box(w: number, h: number, d: number) {
  return reuse(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d))
}
function cylinder(t: number, b: number, h: number, n: number) {
  return reuse(`cyl:${t}:${b}:${h}:${n}`, () => new THREE.CylinderGeometry(t, b, h, n))
}
function sphere(radius: number, width: number, height: number) {
  return reuse(`sphere:${radius}:${width}:${height}`, () => new THREE.SphereGeometry(radius, width, height))
}

/** 手搖杯保持直立，手掌由握點反解；各杯型零件共用幾何。 */
function teaCup(upper: THREE.Group, id: number) {
  const cup = new THREE.Group()
  cup.name = 'campus-tea'
  upper.add(cup)
  addMesh(cup, cylinder(0.047, 0.033, 0.153, 14), [0xd7a674, 0xa6b978, 0xb2763d][id % 3])
  addMesh(cup, cylinder(0.049, 0.048, 0.009, 14), 0xfff8e1).position.y = 0.077
  addMesh(cup, cylinder(0.043, 0.039, 0.042, 14), 0x8a1732).position.y = 0.004
  const straw = addMesh(cup, cylinder(0.0055, 0.0055, 0.105, 8), 0x38252a)
  straw.position.set(0.006, 0.124, -0.02)
  straw.rotation.x = -0.44
  cup.visible = false
  return cup
}

function mix(current: number, target: number, amount: number): number {
  return current + (target - current) * amount
}

function mixAngle(current: number, target: number, amount: number): number {
  let delta = target - current
  while (delta > Math.PI) delta -= 2 * Math.PI
  while (delta < -Math.PI) delta += 2 * Math.PI
  return current + delta * amount
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

function smoothstep(value: number): number {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

export const PLAYER_EYE_HEIGHT = 1.65
const PELVIS_BOTTOM = 0.88 - 0.088
// Walker.y is the per-seat world anchor. Keep the pelvis support at the old 0.418 m
// seat-surface offset while the actor itself is uniformly scaled down.
const SEATED_SUPPORT_OFFSET = 0.418

/** 上臂和前臂分別指向手肘、握點；只有閱讀、操作手機和取景時使用。 */
function armTarget(arm: ReturnType<typeof makeArm>, side: number) {
  const { shoulder, elbow, hand } = arm
  const reach = elbow.position.length(),
    tip = hand.position.clone()
  tip.y -= 0.068
  const span = tip.length(),
    u = elbow.position.clone().normalize(),
    v = tip.normalize()
  const delta = new THREE.Vector3(),
    bend = new THREE.Vector3(),
    next = new THREE.Quaternion(),
    inverse = new THREE.Quaternion()
  return (x: number, y: number, z: number, mix: number) => {
    delta.set(x, y, z).sub(shoulder.position)
    const length = Math.min(delta.length(), reach + span - 0.001),
      along = (reach * reach - span * span + length * length) / (2 * length)
    delta.normalize()
    bend.set(side * 0.48, -1, -0.25)
    bend
      .addScaledVector(delta, -bend.dot(delta))
      .setLength(Math.sqrt(Math.max(0, reach * reach - along * along)))
      .addScaledVector(delta, along)
    delta.multiplyScalar(length).sub(bend).normalize()
    next.setFromUnitVectors(u, bend.normalize())
    shoulder.quaternion.slerp(next, mix)
    inverse.copy(next).invert()
    next.setFromUnitVectors(v, delta.applyQuaternion(inverse))
    elbow.quaternion.slerp(next, mix)
  }
}
/** 以玩家可接近的真人比例製作，腳踝對齊原本根節點，面朝本地 +Z。 */
export function makeCrowdActor(
  id: number,
  role: CampusRole,
  variation = 0,
): {
  root: THREE.Group
  hands: {
    rig: THREE.Group; legs: ReturnType<typeof makeLeg>[]
    right: THREE.Group; grip: ReturnType<typeof armTarget>; upper: THREE.Group; head: THREE.Group
    book: THREE.Group; cameraProp: THREE.Group; clipboard: THREE.Group | null; drink: THREE.Group | null
  }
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
  const seed = (Math.imul((id + 53) ^ 0x39ac, 0x9e3779b1) ^ (id * 5701)) + Math.imul(variation, 0x9e3779b1) >>> 0
  const phaseOffset = (seed % 6283) / 1000
  const outfit = appearance(id, role, seed)
  const hipHeight = 0.88

  const root = new THREE.Group()
  root.name = `crowd-actor-${id}-${role}`
  const rig = new THREE.Group()
  root.add(rig)

  const { pants, skin, shoes, runner, teacher, sleeve } = outfit
  const leftLeg = makeLeg(rig, -1, hipHeight, pants, skin, shoes, runner, teacher)
  const rightLeg = makeLeg(rig, 1, hipHeight, pants, skin, shoes, runner, teacher)
  const upper = new THREE.Group()
  upper.position.y = hipHeight
  rig.add(upper)
  const shirt = dress(rig, upper, outfit, id, seed)
  const { head, emote } = addHead(upper, outfit.face, outfit.female, teacher, runner, seed)
  const drink = role === 'student' && id % 4 === 0 ? teaCup(upper, id) : null
  const leftArm = makeArm(upper, -1, skin, sleeve, runner),
    rightArm = makeArm(upper, 1, skin, sleeve, runner)
  // 從同件上衣的側面取樣，延續針織紋理，領口與門襟不應重複到袖子上。
  for (const arm of [leftArm, rightArm]) {
    const pieces = runner ? [arm.shoulder.children[0]] : [arm.shoulder.children[0], arm.elbow.children[0]]
    for (const piece of pieces)
      if (piece instanceof THREE.Mesh) {
        const original = piece.geometry as THREE.BufferGeometry
        piece.geometry = reuse('sleeve:' + original.id + ':' + outfit.top, () => {
          const g = original.clone(),
            pos = g.getAttribute('position'),
            uv = []
          for (let i = 0; i < pos.count; i++) {
            const u = 0.075 + pos.getX(i) * 0.54
            const v = (piece.parent === arm.shoulder ? 0.235 : 0.621) - pos.getY(i) * 1.13
            uv.push(((outfit.top % 3) + u) / 3, 1 - (Math.floor(outfit.top / 3) + v) / 2)
          }
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
          g.userData.atlas = 'wear'
          return g
        })
        piece.material = shirt.material
      }
  }
  const gripL = armTarget(leftArm, -1),
    gripR = armTarget(rightArm, 1)
  const clipboard = teacher ? new THREE.Group() : null
  if (clipboard) {
    const folder = addMesh(clipboard, box(0.227, 0.31, 0.027), 0x6b4836)
    folder.position.z = 0.014
    const paper = addMesh(clipboard, box(0.217, 0.299, 0.015), 0xebe4d6)
    paper.position.z = 0.022
    clipboard.rotation.set(0.3, Math.PI / 2, 0)
    clipboard.position.set(-0.022, -0.143, 0.006)
    leftArm.hand.add(clipboard)
  }
  if (runner) {
    const watch = addMesh(rightArm.hand, cylinder(0.039, 0.038, 0.033, 12), 0x30363c)
    watch.position.y = 0.033
  }

  const book = new THREE.Group()
  const cover = addMesh(book, box(0.285, 0.025, 0.215), 0x8b5a3f)
  cover.position.z = -0.004
  const pages = addMesh(book, box(0.265, 0.012, 0.2), 0xf1e6c9)
  pages.position.set(0, 0.016, 0.001)
  upper.add(book)
  book.visible = false

  const phone = new THREE.Group()
  const phoneBody = addMesh(phone, box(0.068, 0.12, 0.014), 0x20252c)
  phoneBody.position.z = 0.003
  const phoneScreen = addMesh(phone, box(0.052, 0.092, 0.006), 0x8eb6bd)
  phoneScreen.position.z = -0.006
  upper.add(phone)
  phone.visible = false

  const cameraProp = new THREE.Group()
  const cameraBody = addMesh(cameraProp, box(0.145, 0.105, 0.095), 0x25282b)
  cameraBody.position.z = 0.005
  const lens = addMesh(cameraProp, cylinder(0.04, 0.045, 0.045, 8), 0x111417)
  lens.rotation.x = Math.PI / 2
  lens.position.z = 0.074
  const lensGlass = addMesh(cameraProp, cylinder(0.026, 0.026, 0.008, 8), 0x6d979b)
  lensGlass.rotation.x = Math.PI / 2
  lensGlass.position.z = 0.1
  const grip = addMesh(cameraProp, box(0.035, 0.11, 0.05), 0x34383a)
  grip.position.set(-0.073, -0.015, 0.0)
  upper.add(cameraProp)
  cameraProp.visible = role === 'filmer'

  // 香菸只在第一次進入 smoke 時建立；零件幾何和顏色材質都由共用 cache 重用。
  let smokeProp: THREE.Group | null = null
  const ensureSmokeProp = () => {
    if (smokeProp) return smokeProp
    smokeProp = new THREE.Group()
    smokeProp.name = 'rail-cigarette-hold'
    upper.add(smokeProp)

    const paper = addMesh(smokeProp, cylinder(0.006, 0.006, 0.07, 8), 0xf8f8f2)
    paper.name = 'rail-cigarette'
    paper.rotation.x = Math.PI / 2
    paper.position.z = 0.035

    const filter = addMesh(smokeProp, cylinder(0.0063, 0.0063, 0.022, 8), 0x8b5a3c)
    filter.name = 'rail-filter'
    filter.rotation.x = Math.PI / 2
    filter.position.z = -0.011

    const ember = addMesh(smokeProp, sphere(0.008, 8, 6), 0xf05a2a)
    ember.name = 'rail-ember'
    ember.position.z = 0.078
    smokeProp.visible = false
    return smokeProp
  }
  const setSmokeVisible = (visible: boolean) => {
    if (!smokeProp || smokeProp.visible === visible) return
    smokeProp.visible = visible
    smokeProp.traverse((object) => {
      object.visible = visible
    })
  }

  root.scale.set(outfit.width, outfit.height, (outfit.width + outfit.height) * 0.5)
  root.updateMatrixWorld(true)
  const bounds = new THREE.Box3().setFromObject(root),
    groundOffset = -bounds.min.y,
    seatRigY = (SEATED_SUPPORT_OFFSET - groundOffset) / root.scale.y - PELVIS_BOTTOM
  root.userData.profile = {
    face: outfit.face,
    top: outfit.top,
    identity: teacher ? 'teacher' : 'student',
    statureScale: ADULT_STATURE_SCALE,
    groundOffset,
    seatRigY,
    seatSupportOffset: SEATED_SUPPORT_OFFSET,
    playerEyeHeight: PLAYER_EYE_HEIGHT,
  }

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
  let sip = 0
  let smokeLift = 0

  const animate = (
    pose: CampusPose,
    time: number,
    speed: number,
    distance: number,
    gaze: number,
    dt: number,
    progress = 0,
  ): void => {
    const frameDt = Math.min(Math.max(dt, 0), 0.1)
    const jointBlend = 1 - Math.exp(-(pose === 'recoil' ? 32 : pose === 'punch' ? 22 : 12) * frameDt)
    const propBlend = frameDt === 0 ? 0 : 1 - Math.exp(-15 * frameDt)
    const gestureProgress = clamp01(progress)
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
    let upperDepthTarget = 0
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
    let cameraXTarget = 0
    let cameraYTarget = 0.245
    let cameraZTarget = 0.215
    let cameraRotTarget = 0.45
    let smokeLiftTarget = 0
    const gestureArms = pose === 'angry' || pose === 'punch' || pose === 'guard'
    emote(pose === 'recoil' ? 'flinch' : gestureArms ? 'tense' : 'relaxed')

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
        elbowLTarget = -0.78 + gesture2 * 0.23
        elbowRTarget = -0.83 + gesture * 0.35
        upperXTarget = 0.018 + idleBreath * 0.009
        upperZTarget = gesture * 0.018
        headYTarget = gaze + gesture * 0.045
        headXTarget = 0.036 * Math.sin(time * 6.1 + phaseOffset) + 0.02 * gesture
        headZTarget = gesture2 * 0.025
        break
      }
      case 'listen':
        shoulderLTarget = 0.05
        shoulderRTarget = -0.02
        elbowLTarget = 0.12
        elbowRTarget = 0.1
        headXTarget = 0.04 + 0.085 * Math.max(0, Math.sin(time * 3.4 + phaseOffset)) ** 4
        headYTarget = gaze + 0.12
        headZTarget = 0.035
        upperZTarget = -0.012
        break
      case 'phone':
        shoulderLTarget = -0.06
        shoulderRTarget = -1.1
        elbowLTarget = 0.13
        elbowRTarget = -0.72 + Math.sin(time * 1.6 + phaseOffset) * 0.025
        headXTarget = 0.3
        headYTarget = gaze + 0.08
        upperXTarget = 0.035
        phoneXTarget = 0.122
        phoneYTarget = 0.43
        phoneZTarget = 0.365
        phoneRotTarget = 0.45
        break
      case 'read':
        shoulderLTarget = -0.72
        shoulderRTarget = -0.77
        elbowLTarget = -0.34
        elbowRTarget = -0.36
        headXTarget = 0.33
        headYTarget = gaze
        upperXTarget = 0.085
        bookXTarget = 0
        bookYTarget = 0.3
        bookZTarget = 0.365
        bookRotTarget = -0.54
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
        cameraYTarget = 0.62
        cameraZTarget = 0.235
        cameraRotTarget = 0.02
        break
      case 'wave':
        shoulderLTarget = 0.04
        shoulderRTarget = -1.66
        elbowLTarget = 0.1
        elbowRTarget = -1.36
        headYTarget = gaze
        upperZTarget = 0.02
        break
      case 'sit':
        rigYTarget = root.userData.profile.seatRigY
        hipLTarget = -Math.PI / 2
        hipRTarget = -Math.PI / 2
        kneeLTarget = Math.PI / 2
        kneeRTarget = Math.PI / 2
        shoulderLTarget = -0.72
        shoulderRTarget = -0.77
        elbowLTarget = -0.34
        elbowRTarget = -0.36
        headXTarget = 0.35
        upperXTarget = 0.14
        bookXTarget = 0
        bookYTarget = 0.34
        bookZTarget = 0.38
        bookRotTarget = -0.51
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
      case 'recoil': {
        // 上身先吃到衝擊，再屈肘護身、回穩。根節點的退距仍交給碰撞解算。
        const snap = 1 - smoothstep(gestureProgress)
        const side = id % 2 ? 1 : -1
        upperXTarget = 0.045 - 0.32 * snap
        upperZTarget = side * 0.095 * snap
        upperDepthTarget = -0.057 * snap
        shoulderLTarget = -0.46 - 0.17 * snap
        shoulderRTarget = -0.61 + 0.17 * snap
        elbowLTarget = -1.32 + 0.7 * snap
        elbowRTarget = -1.25 + 0.52 * snap
        headXTarget = 0.09 - 0.27 * snap
        headYTarget = gaze + side * 0.29 * snap
        headZTarget = side * 0.1 * snap
        break
      }
      case 'angry':
        // Actors face local +Z. The IK target below therefore points at an opponent
        // in front of the actor instead of silently mirroring the gesture backwards.
        upperXTarget = 0.035
        upperDepthTarget = 0.018
        headXTarget = 0.035
        headYTarget = gaze
        headZTarget = -0.025
        break
      case 'punch':
        upperXTarget = 0.045
        upperDepthTarget = 0.012
        headXTarget = 0.015
        headYTarget = gaze
        break
      case 'guard':
        upperXTarget = -0.018
        upperDepthTarget = -0.008
        headXTarget = 0.02
        headYTarget = gaze
        break
      case 'smoke': {
        // 背對欄杆、臉朝本地 +Z；負 X 讓頭肩向後靠，單側膝蓋只微屈。
        const bentSide = id % 2 ? 1 : -1
        upperXTarget = -0.19
        upperDepthTarget = -0.056
        headXTarget = .135
        headYTarget = gaze
        if (bentSide < 0) kneeLTarget = 0.3
        else kneeRTarget = 0.3
        shoulderLTarget = 0.08
        elbowLTarget = 0.04
        shoulderRTarget = -0.35
        elbowRTarget = -0.15

        // 從低位拿著到嘴側短暫停留，再自然放下；不建立或表現煙霧。
        const cycle = 6.4
        const beat = ((time + phaseOffset * 0.7) % cycle + cycle) % cycle
        ensureSmokeProp().userData.breath = beat - 3.84
        smokeLiftTarget =
          beat < 1.55
            ? smoothstep(beat / 1.55)
            : beat < 3.15
              ? 1
              : 1 - smoothstep((beat - 3.15) / (cycle - 3.15))
        break
      }
      case 'idle':
        break
    }

    if (drink) {
      drink.visible = ['walk', 'idle', 'listen', 'talk', 'wave', 'phone'].includes(pose)
      const pause = pose === 'listen' || pose === 'idle'
      const beat = (time + phaseOffset) % 8.5
      sip = mix(sip, pause && beat > 5 && beat < 6.5 ? 1 : 0, 1 - Math.exp(-7 * frameDt))
      headXTarget += sip * 0.12
      headYTarget *= 1 - sip
      drink.position.set(-0.17 + 0.163 * sip, 0.255 + 0.203 * sip + idleBreath * 0.007, 0.27 - 0.1 * sip)
    }
    rigY = mix(rigY, rigYTarget, jointBlend)
    smokeLift = mix(smokeLift, smokeLiftTarget, propBlend)
    if (pose === 'smoke') headYTarget *= 1 - smokeLift
    upper.rotation.x = mix(upper.rotation.x, upperXTarget, jointBlend)
    upper.rotation.z = mix(upper.rotation.z, upperZTarget, jointBlend)
    upper.position.z = mix(upper.position.z, upperDepthTarget, jointBlend)

    leftLeg.hip.rotation.x = mix(leftLeg.hip.rotation.x, hipLTarget, jointBlend)
    rightLeg.hip.rotation.x = mix(rightLeg.hip.rotation.x, hipRTarget, jointBlend)
    leftLeg.knee.rotation.x = mix(leftLeg.knee.rotation.x, kneeLTarget, jointBlend)
    rightLeg.knee.rotation.x = mix(rightLeg.knee.rotation.x, kneeRTarget, jointBlend)
    // 腳跟相對踝點低 5.5 cm（在根節點計入）；屈膝時下沉骨盆，讓支撐腳保持接地。
    const reachL = 0.44 * (Math.cos(leftLeg.hip.rotation.x) + Math.cos(leftLeg.hip.rotation.x + leftLeg.knee.rotation.x))
    const reachR = 0.44 * (Math.cos(rightLeg.hip.rotation.x) + Math.cos(rightLeg.hip.rotation.x + rightLeg.knee.rotation.x))
    rig.position.z = mix(rig.position.z, pose === 'smoke' ? -.132 : 0, jointBlend)
    rig.position.y = rigY + (pose === 'walk' || pose === 'jog' ? Math.max(-0.095, Math.max(reachL, reachR) - hipHeight) : 0)
    const aiming = pose === 'read' || pose === 'sit' || pose === 'film'
    if (gestureArms) {
      // The gesture targets below do the actual pointing/punching/guarding. Clear
      // old side offsets first so switching from wave or film cannot twist an arm.
      for (const arm of [leftArm, rightArm]) {
        arm.hand.rotation.y = mix(arm.hand.rotation.y, 0, jointBlend)
        arm.hand.rotation.z = mix(arm.hand.rotation.z, 0, jointBlend)
        arm.shoulder.rotation.z = mix(arm.shoulder.rotation.z, 0, jointBlend)
        arm.shoulder.rotation.y = mix(arm.shoulder.rotation.y, 0, jointBlend)
      }
    } else {
      for (const arm of [leftArm, rightArm]) {
        const w = arm === rightArm && pose === 'wave'
        arm.hand.rotation.y = mix(arm.hand.rotation.y, w ? 0 : aiming ? 0 : (arm === leftArm ? -1 : 1) * 1.1, jointBlend)
        if (aiming || (role === 'filmer' && pose !== 'phone' && (!w || arm === leftArm)) || (pose === 'phone' && arm === rightArm))
          continue
        arm.elbow.rotation.z = mix(arm.elbow.rotation.z, w ? 0.35 + Math.sin(time * 7 + phaseOffset) * 0.29 : 0, jointBlend)
        arm.shoulder.rotation.z *= 1 - jointBlend
        arm.shoulder.rotation.y *= 1 - jointBlend
        arm.elbow.rotation.y *= 1 - jointBlend
      }
      if (!aiming && (role !== 'filmer' || pose === 'phone'))
        leftArm.shoulder.rotation.x = mix(leftArm.shoulder.rotation.x, shoulderLTarget, jointBlend)
      if (!aiming && pose !== 'phone' && (role !== 'filmer' || pose === 'wave'))
        rightArm.shoulder.rotation.x = mix(rightArm.shoulder.rotation.x, shoulderRTarget, jointBlend)
      if (!aiming && (role !== 'filmer' || pose === 'phone'))
        leftArm.elbow.rotation.x = mix(leftArm.elbow.rotation.x, elbowLTarget, jointBlend)
      if (!aiming && pose !== 'phone' && (role !== 'filmer' || pose === 'wave'))
        rightArm.elbow.rotation.x = mix(rightArm.elbow.rotation.x, elbowRTarget, jointBlend)
    }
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
    cameraProp.visible = pose === 'film' || (role === 'filmer' && !book.visible && !phone.visible && pose !== 'recoil' && !gestureArms)
    if (drink?.visible) {
      const p = drink.position
      gripL(p.x - 0.029, p.y - 0.012, p.z + 0.009, 1)
    }
    if (book.visible) {
      gripL(-0.137, bookY - 0.019, bookZ, jointBlend)
      gripR(0.137, bookY - 0.019, bookZ, jointBlend)
    } else if (phone.visible) gripR(phoneX + 0.02, phoneY - 0.024, phoneZ, jointBlend)
    else if (cameraProp.visible) {
      gripL(-0.079, cameraY - 0.016, cameraZ, jointBlend)
      if (pose !== 'wave') gripR(0.077, cameraY - 0.016, cameraZ, jointBlend)
    }
    if (pose === 'angry') {
      // +Z is forward for every actor; do not negate this target for the right side.
      gripR(0.16, 0.48, 0.46, jointBlend)
      gripL(-0.27, 0.17, 0.13, jointBlend)
    } else if (pose === 'punch') {
      // The fist reaches its furthest +Z point exactly at progress 0.48, then returns.
      const extension =
        gestureProgress <= 0.48
          ? smoothstep(gestureProgress / 0.48)
          : 1 - smoothstep((gestureProgress - 0.48) / 0.52)
      gripR(0.16 - extension * 0.11, 0.52 + extension * 0.07, 0.18 + extension * 0.45, jointBlend)
      gripL(-0.18, 0.5, 0.21, jointBlend)
    } else if (pose === 'guard') {
      gripL(-0.18, 0.53, 0.23, jointBlend)
      gripR(0.18, 0.53, 0.23, jointBlend)
    } else if (pose === 'smoke') {
      // 濾嘴與握點使用同一套上身座標，避免前臂旋轉把菸頭帶離嘴角。
      const prop = ensureSmokeProp()
      const x = mix(.25, .025, smokeLift), y = mix(.237, .621, smokeLift), z = mix(.23, .133, smokeLift)
      prop.position.set(x, y, z)
      prop.rotation.set(.23, .78 - .3 * smokeLift, 0, 'YXZ')
      gripR(x + .052, y - .058, z + .012, 1)
    }
    if (clipboard) clipboard.visible = pose !== 'read' && pose !== 'sit' && pose !== 'film' && pose !== 'recoil' && !gestureArms
    if (pose === 'smoke') {
      setSmokeVisible(true)
    } else setSmokeVisible(false)
    if (pose === 'walk' || pose === 'jog' || pose === 'stretch' || pose === 'recoil' || gestureArms) {
      // 重用包圍盒，只測雙腿，避免每人每幀重算上衣、五官與手持物。
      rig.updateWorldMatrix(true, false)
      bounds.setFromObject(leftLeg.hip).expandByObject(rightLeg.hip)
      const groundDelta = (root.position.y - groundOffset - bounds.min.y) / root.scale.y
      if (Math.abs(groundDelta) > 1e-6) rig.position.y += groundDelta
    }
  }

  return { root, animate, hands: { rig, legs: [leftLeg, rightLeg], right: rightArm.hand, grip: gripR, upper, head, book, cameraProp, clipboard, drink } }
}
