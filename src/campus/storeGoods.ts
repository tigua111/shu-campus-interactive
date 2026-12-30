import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { SHOP_SHELF_FOOTPRINTS } from './shopDisplay'
import { GOODS } from './storeCart'

export interface StoreSlot {
  u: number
  v: number
  y: number
  side: number
  sku: number
  rack: number
}

export interface StoreGoods {
  root: THREE.Group
  slots: StoreSlot[]
  setVisible: (index: number, visible: boolean) => void
}

type Vec3 = { u: number; y: number; v: number }
type Size3 = { u: number; y: number; v: number }
type Rotation = { x?: number; y?: number; z?: number }

interface InstanceRef {
  batch: InstanceBatch
  index: number
}

interface BatchOptions {
  roughness?: number
  metalness?: number
  castShadow?: boolean
}

/**
 * A small instancing collector. Matrices are retained so a single slot can be
 * hidden and restored even though one product is assembled from several draws.
 */
class InstanceBatch {
  readonly entries: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = []
  mesh!: THREE.InstancedMesh
  private readonly dummy = new THREE.Object3D()

  constructor(
    readonly name: string,
    readonly geometry: THREE.BufferGeometry,
    readonly material: THREE.MeshStandardMaterial,
    readonly options: BatchOptions,
  ) {
  }

  add(position: Vec3, scale: Size3, color: number, rotation: Rotation = {}): InstanceRef {
    this.dummy.position.set(position.u, position.y, position.v)
    this.dummy.rotation.set(rotation.x ?? 0, rotation.y ?? 0, rotation.z ?? 0)
    this.dummy.scale.set(scale.u, scale.y, scale.v)
    this.dummy.updateMatrix()
    const index = this.entries.length
    this.entries.push({ matrix: this.dummy.matrix.clone(), color: new THREE.Color(color) })
    return { batch: this, index }
  }

  finalize(root: THREE.Group): void {
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.entries.length)
    mesh.name = `shop:store-goods/${this.name}`
    mesh.castShadow = this.options.castShadow ?? false
    mesh.receiveShadow = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let index = 0; index < this.entries.length; index++) {
      const entry = this.entries[index]
      mesh.setMatrixAt(index, entry.matrix)
      mesh.setColorAt(index, entry.color)
    }
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
    // Keep this reference available to the setVisible closure.
    this.mesh = mesh
    root.add(mesh)
  }

  setVisible(index: number, visible: boolean): void {
    if (index < 0 || index >= this.entries.length) return
    const matrix = visible ? this.entries[index].matrix : HIDDEN_MATRIX
    this.mesh.setMatrixAt(index, matrix)
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

const HIDDEN_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0)

const BOX = new THREE.BoxGeometry(1, 1, 1)
const BOTTLE_BODY = new THREE.CylinderGeometry(1, 1, 1, 10)
const BOTTLE_SHOULDER = new THREE.CylinderGeometry(.48, 1, 1, 10)
const BOTTLE_NECK = new THREE.CylinderGeometry(1, 1, 1, 10)
const BOTTLE_CAP = new THREE.CylinderGeometry(1, 1, 1, 10)
const CAN_BODY = new THREE.CylinderGeometry(1, 1, 1, 12)
const CAN_DISC = new THREE.CylinderGeometry(1, 1, 1, 12)
const CAN_RIM = new THREE.TorusGeometry(0.084, 0.009, 5, 12)
const CAN_PULL = new THREE.TorusGeometry(0.024, 0.006, 4, 8)
const MILK_GABLE = makeGablePrismGeometry()
const TRIANGLE = makeTriangularPrismGeometry()
const CUP_BODY = new THREE.CylinderGeometry(1, 1, 1, 12)
const CUP_LID = new THREE.CylinderGeometry(1, 1, 1, 12)
const CUP_RIM = new THREE.TorusGeometry(0.132, 0.008, 5, 12)
const CUP_PULL = new THREE.TorusGeometry(0.023, 0.006, 4, 8)
const SOFT_PACKAGE = new RoundedBoxGeometry(1, 1, 1, 2, 0.10)
const CHIP_BADGE = new THREE.CylinderGeometry(1, 1, 1, 12)
const CHIP_RING = new THREE.TorusGeometry(0.043, 0.006, 5, 12)
const CHOCOLATE = new RoundedBoxGeometry(1, 1, 1, 2, 0.10)
const CHOCOLATE_BLOCK = new THREE.BoxGeometry(1, 1, 1)

const SHELF_TOPS = [0.23, 0.60, 0.97, 1.34] as const
const RACK_ACCENTS = [0x75b9b1, 0xe5a25d, 0x83a9d5, 0xe18476, 0x9fbe75] as const

const PRODUCT_METRICS: readonly Size3[] = [
  { u: 0.20, y: 0.30, v: 0.20 }, // 0 water
  { u: 0.20, y: 0.30, v: 0.20 }, // 1 tea
  { u: 0.20, y: 0.30, v: 0.16 }, // 2 milk
  { u: 0.22, y: 0.22, v: 0.22 }, // 3 coffee can
  { u: 0.24, y: 0.25, v: 0.15 }, // 4 rice ball
  { u: 0.25, y: 0.25, v: 0.17 }, // 5 cup noodles
  { u: 0.25, y: 0.25, v: 0.12 }, // 6 chips
  { u: 0.23, y: 0.20, v: 0.13 }, // 7 chocolate
]

const SEGMENTS: Readonly<Record<string, readonly string[]>> = {
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'd', 'e', 'g'],
  '3': ['a', 'b', 'c', 'd', 'g'],
  '4': ['b', 'c', 'f', 'g'],
  '5': ['a', 'c', 'd', 'f', 'g'],
  '6': ['a', 'c', 'd', 'e', 'f', 'g'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
}

const SEGMENT_RECT: Readonly<Record<string, Size3 & { x: number }>> = {
  a: { x: 0, u: 0.072, y: 0.014, v: 0.018 },
  b: { x: 0.045, u: 0.014, y: 0.048, v: 0.018 },
  c: { x: 0.045, u: 0.014, y: 0.048, v: 0.018 },
  d: { x: 0, u: 0.072, y: 0.014, v: 0.018 },
  e: { x: -0.045, u: 0.014, y: 0.048, v: 0.018 },
  f: { x: -0.045, u: 0.014, y: 0.048, v: 0.018 },
  g: { x: 0, u: 0.072, y: 0.014, v: 0.018 },
}

function makeGablePrismGeometry(): THREE.BufferGeometry {
  // A folded carton roof: a pentagonal cross-section extruded through depth.
  const points = [
    [-0.5, -0.5], [0.5, -0.5], [0.5, 0.10], [0, 0.5], [-0.5, 0.10],
  ]
  const vertices: number[] = []
  for (const z of [-0.5, 0.5]) {
    for (const [x, y] of points) vertices.push(x, y, z)
  }
  const indices: number[] = [
    0, 1, 2, 0, 2, 3, 0, 3, 4,
    9, 8, 7, 9, 7, 6, 9, 6, 5,
    0, 5, 6, 0, 6, 1,
    1, 6, 7, 1, 7, 2,
    2, 7, 8, 2, 8, 3,
    3, 8, 9, 3, 9, 4,
    4, 9, 5, 4, 5, 0,
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices.reverse())
  geometry.computeVertexNormals()
  return geometry
}

function makeTriangularPrismGeometry(): THREE.BufferGeometry {
  const vertices = [
    -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0, 0.5, -0.5,
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0, 0.5, 0.5,
  ]
  const indices = [
    0, 1, 2, 5, 4, 3,
    0, 3, 4, 0, 4, 1,
    1, 4, 5, 1, 5, 2,
    2, 5, 3, 2, 3, 0,
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geometry.setIndex(indices.reverse())
  geometry.computeVertexNormals()
  return geometry
}

function makeMaterial(roughness: number, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness,
    metalness,
    // InstancedMesh has instanceColor only. Multiplying it by an absent vertex color makes the stock black.
    vertexColors: false,
  })
}

function bottleParts(
  add: (name: string, geometry: THREE.BufferGeometry, position: Vec3, scale: Size3, color: number, rotation?: Rotation) => InstanceRef,
  center: Vec3,
  side: number,
  tea: boolean,
  refs: InstanceRef[],
): void {
  const body = tea ? 0xa5bd63 : 0xbadfe8
  const shoulder = tea ? 0x82a64b : 0xa7d5e1
  const cap = tea ? 0x2f6547 : 0x2f84a0
  const label = tea ? 0xe5e9b9 : 0xf8f4df
  refs.push(add('bottle-cylinder', BOTTLE_BODY, { ...center, y: center.y - 0.055 }, { u: 0.10, y: 0.17, v: 0.10 }, body))
  refs.push(add('bottle-shoulder', BOTTLE_SHOULDER, { ...center, y: center.y + 0.055 }, { u: 0.10, y: 0.06, v: 0.10 }, shoulder))
  refs.push(add('bottle-cylinder', BOTTLE_NECK, { ...center, y: center.y + 0.102 }, { u: 0.043, y: 0.035, v: 0.043 }, cap))
  refs.push(add('bottle-cylinder', BOTTLE_CAP, { ...center, y: center.y + 0.133 }, { u: 0.052, y: 0.025, v: 0.052 }, cap))
  refs.push(add('bottle-cylinder', BOTTLE_BODY, { u: center.u, y: center.y - 0.045, v: center.v }, { u: 0.103, y: 0.052, v: 0.103 }, label))
  // A narrow colored band makes the label read as a wrapped sleeve rather than a flat block.
  refs.push(add('bottle-cylinder', BOTTLE_BODY, { u: center.u, y: center.y - 0.045, v: center.v + side * 0.104 }, { u: 0.056, y: 0.032, v: 0.010 }, tea ? 0x638e55 : 0x4f9ca8))
}

function addSevenSegmentPrice(
  add: (name: string, geometry: THREE.BufferGeometry, position: Vec3, scale: Size3, color: number, rotation?: Rotation) => InstanceRef,
  u: number,
  y: number,
  v: number,
  side: number,
  price: number,
  refs: InstanceRef[],
): void {
  const digits = String(Math.max(0, Math.round(price)))
  const digitWidth = 0.11
  const gap = 0.025
  const totalWidth = digits.length * digitWidth + (digits.length - 1) * gap
  const digitColor = 0x28525a
  for (let digitIndex = 0; digitIndex < digits.length; digitIndex++) {
    const digitX = u + side * (-totalWidth / 2 + digitWidth / 2 + digitIndex * (digitWidth + gap)) * .72
    for (const segment of SEGMENTS[digits[digitIndex]] ?? SEGMENTS['0']) {
      const rect = SEGMENT_RECT[segment]
      const segmentY = segment === 'a' ? y + 0.052 : segment === 'g' ? y : segment === 'd' ? y - 0.052 : y + (segment === 'b' || segment === 'f' ? 0.026 : -0.026)
      refs.push(add(
        'price-box',
        BOX,
        { u: digitX + side * rect.x * .72, y: y + (segmentY - y) * .72, v: v + side * 0.019 },
        { u: rect.u * .72, y: rect.y * .72, v: .012 },
        digitColor,
      ))
    }
  }
}

/**
 * Build the convenience-store racks in the imported shop-local frame.
 * No child applies a world transform: the caller owns the shop-local parent.
 */
export function createStoreGoods(): StoreGoods {
  const root = new THREE.Group()
  root.name = 'shop:store-goods'
  root.userData.noTextures = true
  root.userData.coordinateFrame = 'shop-local-u-y-v'

  const batches = new Map<string, InstanceBatch>()
  const batch = (name: string, geometry: THREE.BufferGeometry, options: BatchOptions = {}): InstanceBatch => {
    const existing = batches.get(name)
    if (existing) return existing
    const created = new InstanceBatch(name, geometry, makeMaterial(options.roughness ?? 0.52, options.metalness ?? 0), options)
    batches.set(name, created)
    return created
  }

  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    position: Vec3,
    scale: Size3,
    color: number,
    rotation: Rotation = {},
    options: BatchOptions = {},
  ): InstanceRef => batch(name, geometry, options).add(position, scale, color, rotation)

  const addBox = (name: string, position: Vec3, scale: Size3, color: number, options: BatchOptions = {}): InstanceRef => add(name, BOX, position, scale, color, {}, options)

  // Warm-white perforated metal shelves, subtle colored rails, four feet and
  // four corner posts per footprint. Every transform stays strictly inside
  // the supplied collision rectangle.
  for (let rack = 0; rack < SHOP_SHELF_FOOTPRINTS.length; rack++) {
    const footprint = SHOP_SHELF_FOOTPRINTS[rack]
    const centerU = (footprint.u0 + footprint.u1) / 2
    const centerV = (footprint.v0 + footprint.v1) / 2
    const width = footprint.u1 - footprint.u0 - 0.18
    const shelfDepth = Math.min(0.72, footprint.v1 - footprint.v0 - 0.16)
    const accent = RACK_ACCENTS[rack]
    for (const top of SHELF_TOPS) {
      addBox('shelf-metal', { u: centerU, y: top - 0.025, v: centerV }, { u: width, y: 0.05, v: shelfDepth }, 0xf3eee3, { roughness: 0.40, metalness: 0.40, castShadow: true })
      for (const side of [-1, 1]) {
        addBox('shelf-metal', { u: centerU, y: top + 0.012, v: centerV + side * (shelfDepth / 2 - 0.018) }, { u: width - 0.06, y: 0.045, v: 0.035 }, accent, { roughness: 0.40, metalness: 0.40, castShadow: true })
      }
    }
    addBox('shelf-metal', { u: centerU, y: .092, v: centerV }, { u: width, y: .184, v: shelfDepth - .058 }, 0x315753)
    for (const u of [footprint.u0 + 0.09, footprint.u1 - 0.09]) {
      for (const side of [-1, 1]) {
        addBox('shelf-metal', { u, y: 0.79, v: centerV + side * (shelfDepth / 2 - 0.035) }, { u: 0.07, y: 1.57, v: 0.07 }, 0xe7e3da, { roughness: 0.40, metalness: 0.40, castShadow: true })
        addBox('shelf-metal', { u, y: 0.05, v: centerV + side * 0.30 }, { u: 0.16, y: 0.10, v: 0.18 }, 0xd6d1c7, { roughness: 0.40, metalness: 0.40, castShadow: true })
      }
    }
    addBox('shelf-metal', { u: centerU, y: .906, v: centerV }, { u: width - 0.06, y: 1.44, v: .04 }, 0xe8e4da, { roughness: 0.40, metalness: 0.40, castShadow: true })
  }

  const slots: StoreSlot[] = []
  const slotParts: InstanceRef[][] = []

  const addPriceTag = (sku: number, top: number, side: number, centerU: number, centerV: number, shelfDepth: number): void => {
    const tagV = centerV + side * (shelfDepth / 2 + 0.018)
    addBox('price-box', { u: centerU, y: top - 0.038, v: tagV }, { u: 0.275, y: 0.104, v: 0.03 }, 0xf7efd9, { roughness: 0.44, metalness: 0.08 })
    const refs: InstanceRef[] = []
    addSevenSegmentPrice(add, centerU, top - 0.038, tagV, side, GOODS[sku].price, refs)
  }

  const addProduct = (sku: number, center: Vec3, side: number, refs: InstanceRef[]): void => {
    const front = center.v + side * (sku === 6 ? .053 : .059)
    switch (sku) {
      case 0:
        bottleParts(add, center, side, false, refs)
        break
      case 1:
        bottleParts(add, center, side, true, refs)
        break
      case 2:
        refs.push(add('product-box', BOX, { u: center.u, y: center.y - 0.04, v: center.v }, { u: 0.19, y: 0.20, v: 0.15 }, 0xfff8e8))
        refs.push(add('milk-gable', MILK_GABLE, { u: center.u, y: center.y + 0.10, v: center.v }, { u: 0.19, y: 0.08, v: 0.15 }, 0xd9e3e4))
        refs.push(add('bottle-cylinder', BOTTLE_CAP, { u: center.u, y: center.y + 0.15, v: center.v }, { u: 0.026, y: 0.018, v: 0.026 }, 0x438b8a))
        refs.push(add('product-box', BOX, { u: center.u, y: center.y + 0.118, v: center.v + side * 0.074 }, { u: 0.018, y: 0.035, v: 0.012 }, 0xc0d1d0))
        refs.push(add('product-box', BOX, { ...center, y: center.y - .092 }, { u: .192, y: .078, v: .152 }, 0x357ca2))
        refs.push(add('product-box', BOX, { ...center, y: center.y + .039 }, { u: .192, y: .016, v: .152 }, 0x76bec3))
        refs.push(add('chips-badge', CHIP_BADGE, { ...center, y: center.y - .019, v: center.v + side * .076 }, { u: .031, y: .006, v: .031 }, 0x468eaa, { x: Math.PI / 2 }))
        break
      case 3:
        refs.push(add('can-cylinder', CAN_BODY, center, { u: 0.105, y: 0.18, v: 0.105 }, 0x56382e, { y: side < 0 ? Math.PI : 0 }, { roughness: 0.30, metalness: 0.32 }))
        refs.push(add('can-cylinder', CAN_BODY, { ...center, y: center.y - 0.005 }, { u: 0.108, y: 0.092, v: 0.108 }, 0xc18a46))
        refs.push(add('can-cylinder', CAN_DISC, { ...center, y: center.y + 0.094 }, { u: 0.096, y: 0.014, v: 0.096 }, 0xc8c9c2))
        refs.push(add('can-cylinder', CAN_DISC, { ...center, y: center.y - 0.094 }, { u: 0.096, y: 0.012, v: 0.096 }, 0xa7aaa5))
        refs.push(add('chips-badge', CHIP_BADGE, { ...center, v: center.v + side * .107 }, { u: .034, y: .007, v: .037 }, 0xffe8b2, { x: Math.PI / 2 }))
        for(const k of [-1, 1]) refs.push(add('chips-badge', CHIP_BADGE, { ...center, u: center.u + k * .008, v: center.v + side * .112 }, { u: .006, y: .006, v: .021 }, 0x633927, { x: Math.PI / 2, y: -.45 }))
        refs.push(add('can-rim', CAN_RIM, { ...center, y: center.y + 0.102 }, { u: 1, y: 1, v: 1 }, 0xe0e1da, { x: Math.PI / 2 }, { roughness: 0.22, metalness: 0.78 }))
        refs.push(add('pull-tab', CAN_PULL, { u: center.u + 0.018, y: center.y + 0.108, v: center.v }, { u: 1, y: 1, v: 1 }, 0x8e938d, { x: Math.PI / 2 }, { roughness: 0.20, metalness: 0.82 }))
        break
      case 4:
        refs.push(add('rice-ball', TRIANGLE, center, { u: 0.24, y: 0.25, v: 0.15 }, 0xffe8bc))
        refs.push(add('rice-nori', TRIANGLE, { u: center.u, y: center.y - 0.018, v: center.v + side * 0.081 }, { u: 0.19, y: 0.16, v: 0.012 }, 0x193f37, { y: side < 0 ? Math.PI : 0 }))
        refs.push(add('product-box', BOX, { u: center.u, y: center.y - 0.058, v: center.v + side * 0.089 }, { u: 0.15, y: 0.026, v: 0.012 }, 0x356c54))
        break
      case 5:
        refs.push(add('cup-cylinder', CUP_BODY, { ...center, y: center.y - 0.025 }, { u: 0.14, y: 0.19, v: 0.14 }, 0xf0dfb8))
        refs.push(add('cup-cylinder', CUP_BODY, { ...center, y: center.y - 0.028 }, { u: 0.144, y: 0.052, v: 0.144 }, 0x8d4736))
        refs.push(add('cup-cylinder', CUP_LID, { ...center, y: center.y + 0.090 }, { u: 0.145, y: 0.025, v: 0.145 }, 0xd56a45))
        refs.push(add('noodle-rim', CUP_RIM, { ...center, y: center.y + 0.103 }, { u: 1, y: 1, v: 1 }, 0xf5e1ad, { x: Math.PI / 2 }))
        refs.push(add('pull-tab', CUP_PULL, { u: center.u + 0.018, y: center.y + 0.110, v: center.v }, { u: 1, y: 1, v: 1 }, 0xb8b6a0, { x: Math.PI / 2 }, { roughness: 0.20, metalness: 0.62 }))
        break
      case 6:
        refs.push(add('soft-package', SOFT_PACKAGE, center, { u: 0.25, y: 0.21, v: 0.10 }, 0xf2b84b))
        refs.push(add('product-box', BOX, { u: center.u, y: center.y + 0.116, v: center.v }, { u: 0.24, y: 0.025, v: 0.105 }, 0xd88935))
        refs.push(add('product-box', BOX, { u: center.u, y: center.y - 0.116, v: center.v }, { u: 0.24, y: 0.018, v: 0.105 }, 0xe39d37))
        refs.push(add('chips-badge', CHIP_BADGE, { u: center.u, y: center.y + 0.005, v: front }, { u: 0.046, y: 0.010, v: 0.046 }, 0x4e9a68, { x: Math.PI / 2 }))
        refs.push(add('chips-ring', CHIP_RING, { u: center.u, y: center.y + 0.005, v: front + side * 0.007 }, { u: 1, y: 1, v: 1 }, 0xffe4a2, { x: Math.PI / 2 }))
        break
      case 7:
        refs.push(add('soft-package', CHOCOLATE, center, { u: 0.23, y: 0.18, v: 0.11 }, 0x513028))
        for (const uOffset of [-0.062, 0, 0.062]) {
          refs.push(add('product-box', CHOCOLATE_BLOCK, { u: center.u + uOffset, y: center.y + 0.032, v: front }, { u: 0.050, y: 0.043, v: 0.018 }, 0xd69b54))
        }
        refs.push(add('product-box', BOX, { u: center.u, y: center.y - 0.045, v: front }, { u: 0.17, y: 0.018, v: 0.018 }, 0xa66a3d))
        break
      default:
        break
    }
  }

  for (let rack = 0; rack < SHOP_SHELF_FOOTPRINTS.length; rack++) {
    const footprint = SHOP_SHELF_FOOTPRINTS[rack]
    const centerU = (footprint.u0 + footprint.u1) / 2
    const centerV = (footprint.v0 + footprint.v1) / 2
    const width = footprint.u1 - footprint.u0
    const shelfDepth = Math.min(0.72, footprint.v1 - footprint.v0 - 0.16)
    const left = footprint.u0 + 0.255
    const right = footprint.u1 - 0.255
    const count = Math.max(1, Math.floor((width - 0.28) / 0.31))
    for (let level = 0; level < SHELF_TOPS.length; level++) {
      const sku = (rack * SHELF_TOPS.length + level) % PRODUCT_METRICS.length
      const metric = PRODUCT_METRICS[sku]
      const top = SHELF_TOPS[level]
      for (const side of [1, -1]) {
        addPriceTag(sku, top, side, centerU, centerV, shelfDepth)
        for (let item = 0; item < count; item++) {
          const u = count === 1 ? centerU : left + (right - left) * (item / (count - 1))
          const y = top + 0.006 + metric.y / 2
          const v = centerV + side * (sku === 5 ? .21 : .24)
          const refs: InstanceRef[] = []
          slots.push({ u, v, y, side, sku, rack })
          slotParts.push(refs)
          addProduct(sku, { u, y, v }, side, refs)
        }
      }
    }
  }

  for (const current of batches.values()) current.finalize(root)

  return {
    root,
    slots,
    setVisible(index: number, visible: boolean): void {
      const refs = slotParts[index]
      if (!refs) return
      for (const ref of refs) ref.batch.setVisible(ref.index, visible)
    },
  }
}
