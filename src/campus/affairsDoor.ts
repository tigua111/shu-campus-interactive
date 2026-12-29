import * as THREE from 'three'
import { plazaLocal, plazaPoint } from './plazaWalk'

const DOOR_WIDTH = 1.42
const DOOR_HEIGHT = 2.26
const FRAME = 0.065

// The old open glass leaf, its grille, and its four edge bars share instanced
// meshes with other buildings. Keep all instances except this one doorway.
function removeLeaf(scene: THREE.Scene) {
  const matrix = new THREE.Matrix4()
  const p = new THREE.Vector3()
  for (const id of [49,60,64]) {
    const mesh = scene.getObjectByName(`PLAZA/zone_c/${id}`) as THREE.InstancedMesh | undefined
    if (!mesh?.isInstancedMesh) continue
    let count = 0
    for (let i=0; i<mesh.count; i++) {
      mesh.getMatrixAt(i, matrix)
      p.setFromMatrixPosition(matrix).applyMatrix4(mesh.matrix)
      const {u,v} = plazaLocal(p.x,p.z)
      if (u > -0.54 && u < 0.52 && v > 3.62 && v < 4.1 && p.y > 23.08 && p.y < 25.39) continue
      if (i !== count) {
        mesh.setMatrixAt(count, matrix)
        mesh.instanceColor?.array.copyWithin(count*3, i*3, i*3+3)
      }
      count++
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }
}

function mark(mesh: THREE.Mesh, name: string): void {
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
}

/** 在門的局部框架中加一支方形金屬件；local z 負側是朝向老師的門面。 */
function addBox(
  parent: THREE.Group,
  material: THREE.Material,
  name: string,
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
): void {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material)
  mesh.position.set(x, y, z)
  mark(mesh, name)
  parent.add(mesh)
}

function addCylinder(
  parent: THREE.Group,
  material: THREE.Material,
  name: string,
  radius: number,
  length: number,
  x: number,
  y: number,
  z: number,
  rotateX = 0,
): void {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 12), material)
  mesh.position.set(x, y, z)
  mesh.rotation.x = rotateX
  mark(mesh, name)
  parent.add(mesh)
}

/** 安裝一扇與既有紅磚牆面貼合的閉合鐵門；碰撞體由呼叫端另行處理。 */
export function installAffairsDoor(scene: THREE.Scene): void {
  const door = new THREE.Group()
  door.name = 'affairs-door-closed-iron'
  removeLeaf(scene)
  // The brick facade is slightly skewed relative to the steps. Set the bottom
  // on the existing doorstep, with the hardware facing out towards the plaza.
  const center = plazaPoint(-0.535, 4.175)
  door.position.set(center.x, 15.215 + 7.85, center.z)
  door.rotation.y = -Math.atan2(0.885, 0.466)

  const steel = new THREE.MeshStandardMaterial({
    color: 0x30363b,
    metalness: 0.88,
    roughness: 0.31,
  })
  const steelEdge = new THREE.MeshStandardMaterial({
    color: 0x1e2428,
    metalness: 0.93,
    roughness: 0.25,
  })
  const panel = new THREE.MeshStandardMaterial({
    color: 0x738187,
    metalness: 0.64,
    roughness: 0.43,
  })
  const seam = new THREE.MeshStandardMaterial({
    color: 0x20262a,
    metalness: 0.8,
    roughness: 0.34,
  })
  const hardware = new THREE.MeshStandardMaterial({
    color: 0x9aa0a3,
    metalness: 0.96,
    roughness: 0.19,
  })
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x141719,
    metalness: 0.12,
    roughness: 0.72,
  })

  const innerWidth = DOOR_WIDTH - FRAME * 2
  const innerHeight = DOOR_HEIGHT - FRAME * 2

  // 單一閉合門扇；邊框和分縫都是同一門扇的表面細節，沒有第二片重疊門片。
  addBox(door, panel, 'affairs-door-closed-leaf', innerWidth, innerHeight, 0.062, 0, DOOR_HEIGHT / 2, 0)

  // 連續金屬外框：左右立框、上框、下檻，深度一致以貼住紅磚門洞。
  addBox(door, steelEdge, 'affairs-door-frame-left', FRAME, DOOR_HEIGHT, 0.132, -DOOR_WIDTH / 2 + FRAME / 2, DOOR_HEIGHT / 2, 0)
  addBox(door, steelEdge, 'affairs-door-frame-right', FRAME, DOOR_HEIGHT, 0.132, DOOR_WIDTH / 2 - FRAME / 2, DOOR_HEIGHT / 2, 0)
  addBox(door, steelEdge, 'affairs-door-frame-head', DOOR_WIDTH, FRAME, 0.132, 0, DOOR_HEIGHT - FRAME / 2, 0)
  addBox(door, steelEdge, 'affairs-door-threshold', DOOR_WIDTH, FRAME, 0.145, 0, FRAME / 2, 0.006)

  // 低調的四段水平分縫與中央加強肋，表現閉合折板而不是一塊平面色板。
  for (const [index, y] of ([0.58, 1.10, 1.62] as const).entries()) {
    addBox(door, seam, `affairs-door-horizontal-seam-${index + 1}`, innerWidth - 0.035, 0.018, 0.012, 0, y, -0.038)
  }
  addBox(door, seam, 'affairs-door-centre-stile', 0.026, innerHeight - 0.06, 0.012, 0, DOOR_HEIGHT / 2, -0.038)

  // 外露的壓條固定在門扇周邊，令鐵門有真實的焊接/鎖邊層次。
  addBox(door, steel, 'affairs-door-inner-left-pressing', 0.026, innerHeight, 0.018, -innerWidth / 2 + 0.013, DOOR_HEIGHT / 2, -0.044)
  addBox(door, steel, 'affairs-door-inner-right-pressing', 0.026, innerHeight, 0.018, innerWidth / 2 - 0.013, DOOR_HEIGHT / 2, -0.044)
  addBox(door, steel, 'affairs-door-inner-head-pressing', innerWidth, 0.026, 0.018, 0, DOOR_HEIGHT - FRAME - 0.013, -0.044)

  // 三枚鉸鏈在左側框內，軸向沿 y；鉸鏈桶與框體同深，避免懸浮在牆外。
  for (const [index, y] of ([0.42, 1.17, 1.92] as const).entries()) {
    addCylinder(door, hardware, `affairs-door-hinge-${index + 1}`, 0.026, 0.15, -DOOR_WIDTH / 2 + 0.018, y, -0.076)
  }

  // 右側垂直拉把、兩個底座、鎖舌面板與上方閉門器。
  const handleX = 0.115
  addCylinder(door, hardware, 'affairs-door-pull-handle', 0.024, 0.39, handleX, 1.18, -0.103)
  addBox(door, hardware, 'affairs-door-pull-mount-top', 0.072, 0.052, 0.052, handleX, 1.38, -0.083)
  addBox(door, hardware, 'affairs-door-pull-mount-bottom', 0.072, 0.052, 0.052, handleX, 0.98, -0.083)
  addBox(door, hardware, 'affairs-door-lock-plate', 0.082, 0.16, 0.018, handleX, 0.98, -0.091)
  addBox(door, steelEdge, 'affairs-door-closer-body', 0.38, 0.065, 0.075, -0.08, DOOR_HEIGHT - 0.15, -0.072)
  addBox(door, rubber, 'affairs-door-bottom-seal', innerWidth - 0.04, 0.028, 0.025, 0, FRAME + 0.04, -0.048)

  // 輕微退入的門縫黑膠條：只沿周邊一圈，不額外製造門片。
  addBox(door, rubber, 'affairs-door-jamb-seal-left', 0.012, innerHeight - 0.04, 0.022, -innerWidth / 2 + 0.018, DOOR_HEIGHT / 2, -0.052)
  addBox(door, rubber, 'affairs-door-jamb-seal-right', 0.012, innerHeight - 0.04, 0.022, innerWidth / 2 - 0.018, DOOR_HEIGHT / 2, -0.052)
  addBox(door, rubber, 'affairs-door-head-seal', innerWidth - 0.04, 0.012, 0.022, 0, DOOR_HEIGHT - FRAME - 0.018, -0.052)

  addCylinder(door, hardware, 'affairs-door-left-pull', 0.024, 0.39, -handleX, 1.18, -0.103)
  for (const y of [0.98, 1.38]) addBox(door, hardware, 'affairs-door-left-mount', 0.072, 0.052, 0.052, -handleX, y, -0.083)
  scene.add(door)
}
