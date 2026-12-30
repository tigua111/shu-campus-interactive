import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

type MaterialKey = `${number}:${number}:${number}:${number}:${number}`

const geometries = {
  box: new THREE.BoxGeometry(1, 1, 1),
  roundedBox: new RoundedBoxGeometry(1, 1, 1, 2, 0.08),
  sphere: new THREE.SphereGeometry(1, 12, 8),
  capsule: new THREE.CapsuleGeometry(1, 1, 6, 10),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 16),
  cylinder12: new THREE.CylinderGeometry(1, 1, 1, 12),
  cone: new THREE.ConeGeometry(1, 1, 12),
  torus: new THREE.TorusGeometry(1, 0.12, 6, 20),
  triangle: makeTriangularPrismGeometry(),
}

const materials = new Map<MaterialKey, THREE.MeshStandardMaterial>()

function material(
  color: number,
  roughness = 0.52,
  metalness = 0,
  transparent = false,
  opacity = 1,
): THREE.MeshStandardMaterial {
  const key: MaterialKey = `${color}:${roughness}:${metalness}:${transparent ? 1 : 0}:${opacity}`
  const cached = materials.get(key)
  if (cached) return cached
  const created = new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    transparent,
    opacity,
    depthWrite: !transparent,
  })
  materials.set(key, created)
  return created
}

function mesh(
  parent: THREE.Group,
  name: string,
  geometry: THREE.BufferGeometry,
  mat: THREE.MeshStandardMaterial,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const node = new THREE.Mesh(geometry, mat)
  node.name = name
  node.position.set(position[0], position[1], position[2])
  node.scale.set(scale[0], scale[1], scale[2])
  node.rotation.set(rotation[0], rotation[1], rotation[2])
  node.castShadow = true
  node.receiveShadow = true
  parent.add(node)
  return node
}

function box(
  parent: THREE.Group,
  name: string,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  color: number,
  rotation: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  return mesh(parent, name, geometries.box, material(color), position, scale, rotation)
}

function roundedBox(
  parent: THREE.Group,
  name: string,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  color: number,
  rotation: readonly [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  return mesh(parent, name, geometries.roundedBox, material(color, 0.62), position, scale, rotation)
}

function addBottle(parent: THREE.Group, tea: boolean): void {
  const body = tea ? 0x849f54 : 0xa8d6df
  const shoulder = tea ? 0x668443 : 0x8bc8d6
  const cap = tea ? 0x31594b : 0x277b9b
  const label = tea ? 0xe8ebbf : 0xf7f5df
  mesh(parent, 'bottle-body', geometries.cylinder, material(body, 0.34), [0, 0.15, 0], [0.084, 0.27, 0.084])
  mesh(parent, 'bottle-shoulder', geometries.cone, material(shoulder, 0.38), [0, 0.295, 0], [0.084, 0.075, 0.084])
  mesh(parent, 'bottle-label', geometries.cylinder, material(label, 0.66), [0, 0.145, 0], [0.087, 0.09, 0.087])
  mesh(parent, 'bottle-cap-neck', geometries.cylinder, material(cap, 0.34), [0, 0.35, 0], [0.037, 0.082, 0.037])
  mesh(parent, 'bottle-cap', geometries.cylinder12, material(cap, 0.30), [0, 0.399, 0], [0.045, 0.032, 0.045])
  box(parent, 'bottle-label-band', [0, 0.145, -0.088], [0.052, 0.032, 0.009], tea ? 0x557d4d : 0x438fa0)
}

function addCan(parent: THREE.Group): void {
  mesh(parent, 'coffee-can-body', geometries.cylinder12, material(0x5b382d, 0.28, 0.24), [0, 0.155, 0], [0.105, 0.29, 0.105])
  mesh(parent, 'coffee-can-label', geometries.cylinder12, material(0xc28a48, 0.38), [0, 0.155, 0], [0.108, 0.14, 0.108])
  mesh(parent, 'coffee-can-top', geometries.cylinder12, material(0xc9cbc3, 0.22, 0.68), [0, 0.31, 0], [0.096, 0.018, 0.096])
  mesh(parent, 'coffee-can-bottom', geometries.cylinder12, material(0x9ea39f, 0.28, 0.48), [0, 0.005, 0], [0.096, 0.012, 0.096])
  mesh(parent, 'coffee-can-rim', geometries.torus, material(0xe1e1d8, 0.20, 0.72), [0, 0.326, 0], [0.092, 0.092, 0.092], [Math.PI / 2, 0, 0])
  box(parent, 'coffee-label-mark', [0, 0.17, -0.111], [0.055, 0.048, 0.008], 0xffe4ac)
  mesh(parent, 'coffee-pull-tab', geometries.torus, material(0x858b84, 0.20, 0.78), [0.018, 0.326, 0], [0.024, 0.024, 0.024], [Math.PI / 2, 0, 0])
}

function addMilkCarton(parent: THREE.Group): void {
  roundedBox(parent, 'milk-carton-body', [0, 0.15, 0], [0.23, 0.29, 0.17], 0xf7f1df)
  mesh(parent, 'milk-carton-gable', geometries.cone, material(0xd7e2e0, 0.58), [0, 0.335, 0], [0.16, 0.08, 0.13], [0, Math.PI / 4, 0])
  mesh(parent, 'milk-carton-cap', geometries.cylinder12, material(0x438b8a, 0.36), [0, 0.407, 0], [0.027, 0.018, 0.027])
  box(parent, 'milk-carton-blue-band', [0, 0.12, -0.088], [0.21, 0.075, 0.008], 0x357ca2)
  box(parent, 'milk-carton-teal-band', [0, 0.235, -0.088], [0.21, 0.017, 0.009], 0x76bec3)
  mesh(parent, 'milk-carton-seal', geometries.torus, material(0x468eaa, 0.42), [0, 0.18, -0.098], [0.03, 0.03, 0.03], [Math.PI / 2, 0, 0])
}

function addRiceBall(parent: THREE.Group): void {
  mesh(parent, 'rice-ball', geometries.triangle, material(0xffe7bd, 0.72), [0, 0.17, 0], [0.28, 0.30, 0.18])
  box(parent, 'rice-ball-nori', [0, 0.145, -0.095], [0.205, 0.17, 0.012], 0x193f37)
  box(parent, 'rice-ball-label', [0, 0.115, -0.108], [0.16, 0.032, 0.009], 0x356c54)
  mesh(parent, 'rice-ball-filling', geometries.sphere, material(0xc96f43, 0.60), [0, 0.185, -0.11], [0.024, 0.018, 0.008])
}

function addNoodleCup(parent: THREE.Group): void {
  mesh(parent, 'noodle-cup-body', geometries.cylinder12, material(0xf0dfb8, 0.62), [0, 0.145, 0], [0.14, 0.28, 0.14])
  mesh(parent, 'noodle-cup-broth-band', geometries.cylinder12, material(0x8d4736, 0.46), [0, 0.145, 0], [0.143, 0.10, 0.143])
  mesh(parent, 'noodle-cup-lid', geometries.cylinder12, material(0xd56a45, 0.50), [0, 0.306, 0], [0.145, 0.035, 0.145])
  mesh(parent, 'noodle-cup-rim', geometries.torus, material(0xf5e1ad, 0.54), [0, 0.328, 0], [0.132, 0.132, 0.132], [Math.PI / 2, 0, 0])
  mesh(parent, 'noodle-pull-tab', geometries.torus, material(0xb8b6a0, 0.20, 0.60), [0.018, 0.336, 0], [0.023, 0.023, 0.023], [Math.PI / 2, 0, 0])
  box(parent, 'noodle-label', [0, 0.16, -0.145], [0.095, 0.052, 0.008], 0xa64435)
}

function addChips(parent: THREE.Group): void {
  roundedBox(parent, 'chips-packet', [0, 0.16, 0], [0.26, 0.32, 0.11], 0xf2b84b)
  box(parent, 'chips-top-fold', [0, 0.331, 0], [0.24, 0.025, 0.105], 0xd88935)
  box(parent, 'chips-bottom-fold', [0, 0, 0], [0.24, 0.018, 0.105], 0xe39d37)
  mesh(parent, 'chips-badge', geometries.cylinder12, material(0x4e9a68, 0.52), [0, 0.17, -0.057], [0.052, 0.012, 0.052], [Math.PI / 2, 0, 0])
  mesh(parent, 'chips-badge-ring', geometries.torus, material(0xffe4a2, 0.45), [0, 0.17, -0.062], [0.052, 0.052, 0.052], [Math.PI / 2, 0, 0])
}

function addChocolate(parent: THREE.Group): void {
  roundedBox(parent, 'chocolate-wrapper', [0, 0.15, 0], [0.24, 0.28, 0.12], 0x513028)
  box(parent, 'chocolate-gold-band', [0, 0.15, -0.062], [0.18, 0.025, 0.012], 0xa66a3d)
  for (const x of [-0.064, 0, 0.064]) {
    box(parent, 'chocolate-square', [x, 0.21, -0.065], [0.052, 0.052, 0.018], 0xd69b54)
  }
  box(parent, 'chocolate-lower-band', [0, 0.09, -0.062], [0.17, 0.018, 0.012], 0x8d5737)
}

function addStroke(
  parent: THREE.Group,
  name: string,
  position: readonly [number, number, number],
  scale: readonly [number, number, number],
  rotation: number,
): void {
  box(parent, name, position, scale, 0x8d2e4d, [0, 0, rotation])
}

function addTeaHouseMark(parent: THREE.Group, y: number, front: number): void {
  const mark = new THREE.Group()
  mark.name = 'brand-mark-十八茶屋'
  mark.userData.brand = '十八茶屋'
  mark.position.set(0, y, front)
  mark.rotation.y = Math.PI
  parent.add(mark)

  mesh(mark, 'brand-seal', geometries.torus, material(0x8d2e4d, 0.46), [0, 0, 0], [0.069, 0.069, 0.069], [0, 0, 0])
  // Four compact glyphs are deliberately geometric so the mark remains crisp on mobile.
  addStroke(mark, 'brand-shi-vertical', [-0.047, 0, 0.008], [0.008, 0.042, 0.008], 0)
  addStroke(mark, 'brand-shi-cross', [-0.047, 0, 0.009], [0.033, 0.007, 0.009], 0)
  addStroke(mark, 'brand-ha-left', [-0.020, 0.005, 0.008], [0.008, 0.044, 0.008], -0.34)
  addStroke(mark, 'brand-ha-right', [0.004, -0.002, 0.008], [0.008, 0.044, 0.008], 0.34)
  addStroke(mark, 'brand-cha-top', [0.031, 0.024, 0.008], [0.022, 0.006, 0.008], 0)
  addStroke(mark, 'brand-cha-bottom', [0.031, -0.022, 0.008], [0.022, 0.006, 0.008], 0)
  addStroke(mark, 'brand-ya', [0.056, 0, 0.008], [0.008, 0.042, 0.008], 0)
}

function addDrinkCup(parent: THREE.Group, sku: 8 | 9 | 10): void {
  const teaColor = sku === 8 ? 0x7b4b2e : sku === 9 ? 0x83aa54 : 0xc89864
  const sleeveColor = sku === 8 ? 0x4b2632 : sku === 9 ? 0x4b7650 : 0x7c4b3a
  const strawColor = sku === 8 ? 0x563844 : sku === 9 ? 0x2f7c62 : 0xc75a54
  const radius = 0.118

  mesh(parent, 'tea-cup-body', geometries.cylinder12, material(0xf8eee0, 0.62), [0, 0.15, 0], [radius, 0.30, radius])
  mesh(parent, 'tea-cup-sleeve', geometries.cylinder12, material(sleeveColor, 0.56), [0, 0.15, 0], [radius + 0.002, 0.13, radius + 0.002])
  mesh(parent, 'tea-liquid', geometries.cylinder12, material(teaColor, 0.40), [0, 0.316, 0], [radius * 0.88, 0.016, radius * 0.88])
  mesh(parent, 'tea-lid', geometries.cylinder12, material(0xf0e2c8, 0.48), [0, 0.337, 0], [radius * 1.05, 0.024, radius * 1.05])
  mesh(parent, 'tea-lid-rim', geometries.torus, material(0x8d6a50, 0.44), [0, 0.35, 0], [radius * 0.96, radius * 0.96, radius * 0.96], [Math.PI / 2, 0, 0])
  mesh(parent, 'tea-straw', geometries.cylinder, material(strawColor, 0.35), [0.018, 0.445, 0], [0.012, 0.236, 0.012], [0, 0, -0.095])
  box(parent, 'tea-sleeve-front', [0, 0.15, -radius - 0.004], [0.127, 0.120, 0.014], 0xf7e5c5)
  addTeaHouseMark(parent, 0.15, -radius - 0.012)

  if (sku === 8) {
    for (const [x, z] of [[-0.05, -0.036], [0.004, -0.055], [0.05, -0.018], [-0.02, 0.012], [0.034, 0.026], [0, 0.055]]) {
      mesh(parent, 'pearl', geometries.sphere, material(0x241b1c, 0.36), [x, 0.337, z], [0.017, 0.017, 0.017])
    }
  } else if (sku === 9) {
    mesh(parent, 'lemon-slice', geometries.cylinder12, material(0xf4d45d, 0.45), [-0.044, 0.347, -0.042], [0.040, 0.009, 0.040], [Math.PI / 2, 0, 0])
    box(parent, 'lemon-pith', [-0.044, 0.348, -0.051], [0.008, 0.005, 0.033], 0xfff4bb)
  } else {
    mesh(parent, 'winter-melon-foam', geometries.cylinder12, material(0xf9f1d7, 0.62), [0, 0.347, 0], [0.082, 0.008, 0.082])
    box(parent, 'winter-melon-stripe', [0, 0.21, -radius - 0.012], [0.094, 0.012, 0.009], 0xf2caa3)
  }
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

/**
 * Creates a fresh, independent product group in metre-scale local coordinates.
 * Mesh geometry and materials are shared by cache; transforms and nodes are not.
 */
export function makeHeldModel(sku: number): THREE.Group {
  const model = new THREE.Group()
  model.name = `held-model/${sku}`
  model.userData.sku = sku
  model.userData.independent = true
  model.userData.coordinateFrame = 'metres-y-up-forward-negative-z'
  model.userData.brand = sku >= 8 && sku <= 10 ? '十八茶屋' : undefined

  switch (sku) {
    case 0:
      addBottle(model, false)
      break
    case 1:
      addBottle(model, true)
      break
    case 2:
      addMilkCarton(model)
      break
    case 3:
      addCan(model)
      break
    case 4:
      addRiceBall(model)
      break
    case 5:
      addNoodleCup(model)
      break
    case 6:
      addChips(model)
      break
    case 7:
      addChocolate(model)
      break
    case 8:
    case 9:
    case 10:
      addDrinkCup(model, sku)
      break
    default:
      roundedBox(model, 'unknown-held-item', [0, 0.15, 0], [0.20, 0.30, 0.14], 0x9ca9ae)
      box(model, 'unknown-held-mark', [0, 0.15, -0.15], [0.075, 0.075, 0.012], 0x315753)
      break
  }

  model.scale.setScalar(sku < 2 ? .54 : sku >= 8 ? .46 : .49)
  model.rotation.y = Math.PI
  model.traverse((object) => {
    object.userData.heldVisual = true
  })
  return model
}
