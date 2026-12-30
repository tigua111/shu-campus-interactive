import * as THREE from 'three'
import { makeArm } from './crowdLimbs'

interface FistRig {
  shoulder: THREE.Group
  elbow: THREE.Group
  hand: THREE.Group
}

const SKIN = 0xe0ad96
const CAMPUS_SLEEVE = 0x8f2940
const DEFAULT_HIT_PROGRESS = 0.45

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

function smoothstep(value: number): number {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function makeFistArm(parent: THREE.Group, side: number): FistRig {
  // Reuse the campus arm shell so the first-person sleeve has the same layered
  // silhouette as the crowd. The crowd hand is hidden under one fixed clenched fist.
  const arm = makeArm(parent, side, SKIN, CAMPUS_SLEEVE, false)
  for (const child of arm.hand.children) child.visible = false

  const fist = new THREE.Mesh(
    new THREE.SphereGeometry(0.086, 12, 8),
    new THREE.MeshLambertMaterial({ color: SKIN, flatShading: true }),
  )
  fist.name = side < 0 ? 'player-left-fist' : 'player-right-fist'
  fist.scale.set(1.05, 0.82, 0.92)
  fist.position.set(0, -0.074, 0.017)
  fist.castShadow = false
  fist.receiveShadow = false
  fist.renderOrder = 2
  arm.hand.add(fist)
  const rounded = new THREE.SphereGeometry(0.024, 9, 6)
  for (let k = 0; k < 4; k++) {
    const knuckle = new THREE.Mesh(rounded, fist.material)
    knuckle.scale.set(1.04, 1.28, 1.35)
    knuckle.position.set((k - 1.5) * 0.036, -0.112, -0.018 + Math.abs(k - 1.5) * 0.007)
    arm.hand.add(knuckle)
  }
  const thumb = new THREE.Mesh(rounded, fist.material)
  thumb.position.set(-side * 0.064, -0.069, 0.052)
  thumb.scale.set(1.35, 2, 1.25)
  arm.hand.add(thumb)
  arm.shoulder.traverse(o => { o.castShadow = false })
  return arm
}

/**
 * A short-lived first-person punch overlay. It is a normal scene child rather than a
 * camera child: update copies the camera's current world matrix without changing the
 * camera, controls, collision/navigation state, or any world object transform.
 */
export class FistView {
  private readonly root = new THREE.Group()
  private readonly leftArm: FistRig
  private readonly rightArm: FistRig

  constructor(scene: THREE.Scene) {
    this.root.name = 'player-fist-view'
    this.root.matrixAutoUpdate = false
    this.root.frustumCulled = false
    this.root.renderOrder = 2
    this.root.userData.ignoreNavigation = true
    this.leftArm = makeFistArm(this.root, -1)
    this.rightArm = makeFistArm(this.root, 1)
    this.leftArm.shoulder.visible = false
    this.rightArm.shoulder.visible = false
    this.root.visible = false
    scene.add(this.root)
  }

  update(
    camera: THREE.PerspectiveCamera,
    progress: number,
    left: boolean,
    charge = 0,
    hitProgress = DEFAULT_HIT_PROGRESS,
    recoil = 0,
  ): void {
    const chargeAmount = clamp01(charge)
    if (progress < 0 && chargeAmount <= 0) {
      this.root.visible = false
      this.leftArm.shoulder.visible = false
      this.rightArm.shoulder.visible = false
      return
    }

    const p = clamp01(progress)
    const hit = Math.max(0.1, Math.min(0.9, hitProgress))
    const rebound = clamp01(recoil)
    // During a held press the fist stays tucked in and rises slightly. Once
    // released, the normal forward punch takes over. Recoil pulls it back
    // briefly at the hit frame without touching the camera transform.
    const swing = p <= hit ? smoothstep(p / hit) : 1 - smoothstep((p - hit) / (1 - hit))
    const ready = p < hit ? chargeAmount * (1 - swing) : 0
    const visibleExtension = (swing + ready * 0.2) * (1 - rebound * 0.14)
    const side = left ? -1 : 1
    const active = left ? this.leftArm : this.rightArm
    const inactive = left ? this.rightArm : this.leftArm

    // Keep the shoulder safely beyond the near plane. The hand moves farther forward
    // (negative camera-local Z) on extension, never toward the camera.
    const depth = Math.max(0.18, camera.near + 0.08)
    active.shoulder.visible = true
    inactive.shoulder.visible = false
    active.shoulder.position.set(
      side * (0.36 - visibleExtension * 0.045),
      -0.54 + visibleExtension * 0.27 + ready * 0.16,
      -depth - visibleExtension * 0.1,
    )
    active.shoulder.rotation.set(
      1.28 + visibleExtension * 0.68 - rebound * 0.08,
      0,
      -side * (0.15 + visibleExtension * 0.28) + side * rebound * 0.18,
    )
    active.elbow.rotation.x = 0.18 * (1 - visibleExtension)

    // camera.matrixWorld is the only source of the overlay transform. Updating the
    // matrix cache does not alter position, rotation, projection, or navigation state.
    camera.updateMatrixWorld(true)
    this.root.matrix.copy(camera.matrixWorld)
    this.root.matrixWorldNeedsUpdate = true
    this.root.visible = true
    this.root.updateMatrixWorld(true)
  }
}
