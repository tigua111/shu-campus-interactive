import * as THREE from 'three'
import { makeHeldModel } from './heldModels'

type HeldAction = 'eat' | 'drink' | 'throw'

type ActionState = {
  kind: HeldAction
  elapsed: number
  duration: number
}

interface ArmRig {
  arm: THREE.Group
  wrist: THREE.Group
  objectAnchor: THREE.Group
  fingers: THREE.Group[]
  thumb: THREE.Group
}

const SKIN = 0xe0ad96
const SKIN_HIGHLIGHT = 0xf0b59d
const SLEEVE = 0x8f2940
const SLEEVE_EDGE = 0xe8d7c2

const armGeometry = new THREE.CapsuleGeometry(0.5, 1, 6, 10)
const fingerGeometry = new THREE.CapsuleGeometry(0.5, 1, 4, 8)
const palmGeometry = new THREE.SphereGeometry(1, 14, 10)
const cuffGeometry = new THREE.CylinderGeometry(1, 1, 1, 12)
const nailGeometry = new THREE.SphereGeometry(1, 8, 6)

const skinMaterial = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.74 })
const skinHighlightMaterial = new THREE.MeshStandardMaterial({ color: SKIN_HIGHLIGHT, roughness: 0.70 })
const sleeveMaterial = new THREE.MeshStandardMaterial({ color: SLEEVE, roughness: 0.86 })
const sleeveEdgeMaterial = new THREE.MeshStandardMaterial({ color: SLEEVE_EDGE, roughness: 0.76 })

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
}

function finiteStep(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(1.2, value)) : 0
}

function smoothstep(value: number): number {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

function addHandMesh(
  parent: THREE.Group,
  name: string,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const node = new THREE.Mesh(geometry, material)
  node.name = name
  node.position.set(position[0], position[1], position[2])
  node.scale.set(scale[0], scale[1], scale[2])
  node.rotation.set(rotation[0], rotation[1], rotation[2])
  node.castShadow = false
  node.receiveShadow = false
  parent.add(node)
  return node
}

function makeArmRig(parent: THREE.Group): ArmRig {
  const arm = new THREE.Group(), wrist = new THREE.Group(), objectAnchor = new THREE.Group()
  arm.name = 'player-right-arm'; wrist.name = 'right-hand'; objectAnchor.name = 'held-object-anchor'
  parent.add(arm); arm.add(wrist); wrist.add(objectAnchor)
  const sleeve = new THREE.Group()
  sleeve.position.set(.086,-.05,.027); sleeve.rotation.set(-.52,.08,.53); wrist.add(sleeve)
  addHandMesh(sleeve,'right-sleeve',armGeometry,sleeveMaterial,[0,-.14,0],[.117,.155,.114])
  addHandMesh(sleeve,'right-sleeve-cuff',cuffGeometry,sleeveEdgeMaterial,[0,-.038,0],[.05,.032,.049])
  addHandMesh(sleeve,'right-cuff-seam',cuffGeometry,sleeveMaterial,[0,-.034,0],[.051,.007,.05])
  addHandMesh(wrist,'right-palm',palmGeometry,skinMaterial,[.065,-.018,.009],[.035,.064,.048],[.04,0,.38])
  const fingers: THREE.Group[] = []
  for (let i=0;i<4;i++) {
    const finger = new THREE.Group(); finger.name = `right-hand-finger-${i}`
    finger.position.set(.048,.015-i*.023,-.026)
    addHandMesh(finger,'finger-proximal',fingerGeometry,skinMaterial,[-.031,0,-.016],[.023,.043,.024],[0,-.49,1.57])
    addHandMesh(finger,'finger-distal',fingerGeometry,skinHighlightMaterial,[-.073,0,-.012],[.022,.027,.023],[0,.68,1.57])
    addHandMesh(finger,'finger-tip',fingerGeometry,skinHighlightMaterial,[-.092,0,.009],[.021,.021,.022],[1.54,0,0])
    wrist.add(finger); fingers.push(finger)
  }
  const thumb = new THREE.Group(); thumb.name='right-hand-thumb'; thumb.position.set(.076,-.027,.039)
  addHandMesh(thumb,'thumb-base',fingerGeometry,skinMaterial,[-.021,.005,.013],[.039,.035,.035],[0,.49,1.24])
  addHandMesh(thumb,'thumb-tip',fingerGeometry,skinHighlightMaterial,[-.057,.02,.024],[.032,.029,.029],[0,-.05,1.08])
  addHandMesh(thumb,'thumb-nail',nailGeometry,sleeveEdgeMaterial,[-.065,.025,.037],[.011,.008,.002],[0,0,-.49])
  wrist.add(thumb)
  return {arm,wrist,objectAnchor,fingers,thumb}
}

/**
 * First-person right-hand product overlay. It only owns presentation: callers retain
 * input, inventory, projectile and collision responsibilities.
 */
export class HeldView {
  private readonly root = new THREE.Group()
  private readonly camera: THREE.PerspectiveCamera
  private readonly rig: ArmRig
  private model: THREE.Group | null = null
  private shownSku: number | null = null
  private itemVisible = false
  private requestedSku: number | null = null
  private requestedVisible = false
  private action: ActionState | null = null
  private walkTime = 0
  private actionElapsed = 0

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.camera = camera
    this.root.name = 'player-held-view'
    this.root.matrixAutoUpdate = false
    this.root.frustumCulled = false
    this.root.renderOrder = 4
    this.root.userData.ignoreNavigation = true
    this.root.userData.nearPlaneSafe = true
    this.root.userData.coordinateFrame = 'camera-world-with-local-forward-negative-z'
    this.rig = makeArmRig(this.root)
    this.root.visible = false
    scene.add(this.root)
  }

  /** True while eat, drink or throw is retaining the previous visual item. */
  get busy(): boolean {
    return this.action !== null
  }

  /**
   * Updates the overlay from the caller's current inventory selection. During an
   * action, SKU/visibility changes are intentionally queued so the old item remains
   * visible until the hand animation has finished.
   */
  update(dt: number, sku: number | null, visible: boolean, walking: boolean): void {
    this.requestedSku = this.validSku(sku) ? sku : null
    this.requestedVisible = Boolean(visible && this.requestedSku !== null)
    const step = finiteStep(dt)
    if (walking) this.walkTime += step * 7.2

    if (this.action === null) {
      this.installRequestedModel()
    } else {
      this.actionElapsed += step
      if (this.actionElapsed >= this.action.duration) this.finishAction()
    }

    const active = this.itemVisible || this.action !== null
    this.root.visible = active
    this.rig.arm.visible = active
    if (!active) return
    this.applyPose(walking)
    this.followCamera()
  }

  /** Starts one presentation animation; a repeated call while busy is ignored. */
  play(action: HeldAction): void {
    if (this.action !== null || !this.itemVisible || this.model === null) return
    const duration = action === 'eat' ? 0.82 : action === 'drink' ? 1.05 : 0.66
    this.action = { kind: action, elapsed: 0, duration }
    this.actionElapsed = 0
  }

  private validSku(sku: number | null): sku is number {
    return sku !== null && Number.isInteger(sku) && sku >= 0 && sku <= 10
  }

  private installRequestedModel(): void {
    const nextSku = this.requestedVisible ? this.requestedSku : null
    if (nextSku === this.shownSku && this.itemVisible === (nextSku !== null)) return
    this.removeModel()
    if (nextSku === null) return
    this.model = makeHeldModel(nextSku)
    this.shownSku = nextSku
    this.itemVisible = true
    this.model.traverse(o => { o.castShadow=false; o.receiveShadow=false })
    this.rig.objectAnchor.add(this.model)
  }

  private removeModel(): void {
    if (this.model) {
      this.rig.objectAnchor.remove(this.model)
      this.model = null
    }
    this.shownSku = null
    this.itemVisible = false
  }

  private finishAction(): void {
    this.action = null
    this.actionElapsed = 0
    // The previous object was consumed or released. Always rebuild, even if the next
    // SKU has the same number, because it represents a distinct inventory item.
    this.removeModel()
    this.installRequestedModel()
  }

  private applyPose(walking: boolean): void {
    const action = this.action
    const progress = action ? clamp01(this.actionElapsed / action.duration) : 0
    const { arm, wrist, objectAnchor, fingers, thumb } = this.rig
    const sku = this.shownSku ?? 0
    const wide = sku === 5 || sku === 6 || sku === 4
    const spread = wide ? 1.15 : sku < 2 ? .86 : 1
    const depth = Math.max(this.camera.near+.24,.405)
    const halfH = depth * Math.tan(this.camera.fov*Math.PI/360)
    const scale = Math.min(1, this.camera.aspect*1.26)
    const bob = walking ? Math.sin(this.walkTime*1.95)*.006 : 0
    const sway = walking ? Math.sin(this.walkTime)*.008 : 0
    let x = Math.min(.30,halfH*this.camera.aspect*.415)+sway
    let y = -halfH*.57+bob, z = -depth
    let tilt = .055, roll = .11, curl = 0
    if (action?.kind==='throw') {
      const wind = smoothstep(progress/.24)
      const extend = smoothstep((progress-.24)/.22)
      const lower = smoothstep((progress-.46)/.54)
      x += .07*wind-.21*extend+.12*lower
      y += .09*wind-.028*extend-.34*lower
      z += .062*wind-.16*extend+.12*lower
      tilt += .56*wind-1.15*extend
      roll += -.3*wind+.36*extend
      curl = extend
    } else if (action) {
      const drinking = action.kind==='drink', straw = sku>=8
      const lift = smoothstep(progress/.37)*(1-smoothstep((progress-.68)/.32))
      const bite = Math.sin(clamp01((progress-.36)/.29)*Math.PI)
      x += ((drinking ? .022 : .012)-x)*lift
      y += ((straw ? -.176 : drinking ? -.065 : -.074)-y)*lift+.012*bite
      z += (straw ? .117 : .153)*lift+.013*bite
      tilt += (straw ? .43 : drinking ? 1.05 : .34)*lift+.08*bite
      roll -= .20*lift
      if (this.model && !drinking) this.model.scale.y = .49*(1-.38*smoothstep((progress-.44)/.12))
    }
    arm.scale.setScalar(scale)
    arm.position.set(x,y,z)
    wrist.rotation.set(tilt,-.15,roll,'YXZ')
    objectAnchor.position.set(0,-.056,0)
    objectAnchor.visible = action?.kind!=='throw' || this.actionElapsed<.29
    for (const [i,f] of fingers.entries()) {
      f.rotation.y = -curl*.88
      f.scale.x = spread*(1-i*.017)
      f.rotation.z = i*.035+.07
    }
    thumb.rotation.set(.04,.15*curl,.36*curl)
  }

  setHidden() { this.root.visible = false }

  private followCamera(): void {
    this.camera.updateMatrixWorld(true)
    this.root.matrix.copy(this.camera.matrixWorld)
    this.root.matrixWorldNeedsUpdate = true
    this.root.updateMatrixWorld(true)
  }
}
