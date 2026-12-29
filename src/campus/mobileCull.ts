import * as THREE from 'three'

/**
 * 手機步行模式的保守靜態裁切器。
 *
 * 只切 scene 靜態根節點及測繪包的靜態子件，不改材質、幾何、frustumCulled、castShadow、
 * receiveShadow 或碰撞資料。原本 visible=false 的根節點永遠不會被打開；
 * walking=false 時只恢復本函式自己切掉的根節點。
 */

const SECTOR_SIZE = 64
const TREE_DISTANCE = 190
const STRUCTURE_DISTANCE = 145
const DETAIL_DISTANCE = 92
const SHADOW_DISTANCE = 150

const DYNAMIC_ROOTS = new Set([
  'campus-pedestrians',
  'obj:gate-guard',
  'obj:tunnel-projector',
  'obj:yanlun-protest',
  'obj:yanlun-poster',
  'obj:se-lift',
  'obj:adm-audi',
])

// Survey pieces use names such as FIELD/p_track/0; treat punctuation and
// digits as token boundaries without matching ordinary names like streetlamp.
const GROUND_NAME = /(?:^|[^a-z])(?:terrain|ridges|path|road|street|walk|floor|ground|track|court|plaza|paving|landing|ramp|steps?)(?:$|[^a-z])/i
const STRUCTURE_NAME = /(?:gate|tunnel|stair|step|ramp|bridge|arcade|canopy|deck|wall|fence|rail|tower|hall|porch|portal|platform|stage|planter|hedge)/i
const TREE_SIGNAL = /(?:tree|palm|foliage|leaf|crown|trunk|frond|bark)/i
const SKY_NAME = /(?:sky|daylight|ridge)/i

const tmpCamera = new THREE.Vector3()

interface Bounds {
  box: THREE.Box3
  center: THREE.Vector3
  width: number
  height: number
  depth: number
  sectorX: number
  sectorZ: number
}

type CullKind = 'always' | 'ground' | 'high' | 'tree' | 'structure' | 'detail'

interface RecordEntry {
  root: THREE.Object3D
  survey: boolean
  room: boolean
  originalVisible: boolean
  bounds: Bounds
  kind: CullKind
  hiddenByCuller: boolean
  lastAppliedVisibility: boolean
}

function hasRenderable(object: THREE.Object3D): boolean {
  return object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Sprite
}

function hasVisibleRenderable(root: THREE.Object3D): boolean {
  let found = false
  const visit = (object: THREE.Object3D, parentVisible: boolean): void => {
    if (found || !parentVisible || !object.visible) return
    if (hasRenderable(object)) {
      found = true
      return
    }
    for (const child of object.children) visit(child, true)
  }
  visit(root, true)
  return found
}

function materialSignal(object: THREE.Object3D): string {
  if (!(object instanceof THREE.Mesh)) return ''
  const material = object.material
  const materials = Array.isArray(material) ? material : [material]
  return materials.map(item => item?.name ?? '').join(' ')
}

function signals(root: THREE.Object3D): string {
  const parts: string[] = []
  root.traverse(object => {
    if (object.name) parts.push(object.name)
    const material = materialSignal(object)
    if (material) parts.push(material)
  })
  return parts.join(' ').toLowerCase()
}

function isSky(root: THREE.Object3D, signal: string): boolean {
  if (SKY_NAME.test(root.name) || SKY_NAME.test(signal)) return true
  let found = false
  root.traverse(object => {
    if (found || !(object instanceof THREE.Mesh)) return
    const geometry = object.geometry
    if (geometry?.type !== 'SphereGeometry') return
    const radius = Number((geometry as THREE.SphereGeometry).parameters?.radius)
    if (Number.isFinite(radius) && radius >= 1000) found = true
  })
  return found
}

function hasTreeSignal(root: THREE.Object3D, signal: string): boolean {
  return TREE_SIGNAL.test(root.name) || TREE_SIGNAL.test(signal)
}

function hasShadowCaster(root: THREE.Object3D): boolean {
  let found = false
  // root 可能已被本 culler 暫時關掉；仍需讀取其原本的靜態 castShadow 設定，
  // 否則移近後會把「曾被隱藏」誤判成沒有陰影而卡在較遠的裁切距離。
  root.traverse(object => {
    if (object.castShadow) found = true
  })
  return found
}

function isLowLargeSurface(root: THREE.Object3D, bounds: Bounds, rootName: string): boolean {
  if (GROUND_NAME.test(rootName)) return true
  // addPaths/addGround 的未命名路面是大型、薄、接收陰影的 Mesh；
  // 小物件不符合這個條件，因此不會被誤當成永久保留地面。
  return root instanceof THREE.Mesh && root.receiveShadow && bounds.height <= 1.35 && Math.max(bounds.width, bounds.depth) >= 10
}

function classify(root: THREE.Object3D, bounds: Bounds, signal: string, surveyPiece = false): CullKind {
  const rootName = root.name.toLowerCase()
  if (isSky(root, signal)) return 'always'
  if (rootName === 'terrain' || rootName === 'ridges') return 'always'
  if (root.userData.mobileCull === 'always') return 'always'
  // survey pieces carry bid/num for labels and collision proxies, not as a
  // visibility guarantee. Treating every piece as high kept the whole survey
  // pack alive even when its child mesh was hundreds of metres away.
  if (root.userData.mobileCull === 'high' || (!surveyPiece && root.userData.bid)) return 'high'
  if (hasTreeSignal(root, signal)) return 'tree'
  if (isLowLargeSurface(root, bounds, rootName)) return 'ground'

  // 鄰房沒有 bid，但其高量體仍須一直存在，否則遠望校園會突然露出天空。
  // survey 子件已有自己的精準 bounds，則讓大型靜態表面走 structure
  // 距離裁切；明確標記 mobileCull:high 仍在上面保留。
  if (!surveyPiece && bounds.height >= 12 && Math.max(bounds.width, bounds.depth) >= 5) return 'high'
  if (root.userData.mobileCull === 'structure' || STRUCTURE_NAME.test(rootName)) return 'structure'
  if (Math.max(bounds.width, bounds.depth) >= 8 || bounds.height >= 4) return 'structure'
  return 'detail'
}

function makeBounds(root: THREE.Object3D, preciseInstances = false): Bounds | null {
  // Box3's generic path intentionally does not account for InstancedMesh
  // instance matrices. Survey packs use those for many repeated facades and
  // props, so compute the object-level AABB once before distance culling.
  // This is startup-only; no instance matrices are touched per frame.
  if (preciseInstances && root instanceof THREE.InstancedMesh && root.boundingBox === null) root.computeBoundingBox()
  const box = new THREE.Box3().setFromObject(root)
  if (box.isEmpty() || !Number.isFinite(box.min.x) || !Number.isFinite(box.max.z)) return null
  const center = box.getCenter(new THREE.Vector3())
  const width = box.max.x - box.min.x
  const height = box.max.y - box.min.y
  const depth = box.max.z - box.min.z
  return {
    box,
    center,
    width,
    height,
    depth,
    sectorX: Math.floor(center.x / SECTOR_SIZE),
    sectorZ: Math.floor(center.z / SECTOR_SIZE),
  }
}

function isExcludedRoot(root: THREE.Object3D): boolean {
  const name = root.name.toLowerCase()
  if (DYNAMIC_ROOTS.has(name) || name.startsWith('story-') || name.startsWith('crowd-')) return true
  if (root.userData.mobileCull === 'dynamic' || root.userData.dynamic === true) return true
  // 互動錘子掛在相機下，這裡通常不會遇到；明確排除以免未來改成 scene 根節點。
  if (name === 'hammer' || name === 'hammer-pivot') return true
  // world.update() 每幀會縮放這支終點光柱；它不是靜態場景，不應被距離裁切器接管。
  let animatedBeacon = false
  root.traverse(object => {
    if (animatedBeacon || !(object instanceof THREE.Mesh)) return
    const material = Array.isArray(object.material) ? object.material[0] : object.material
    const parameters = (object.geometry as THREE.CylinderGeometry | undefined)?.parameters
    if (
      material?.blending === THREE.AdditiveBlending &&
      material.depthWrite === false &&
      object.geometry?.type === 'CylinderGeometry' &&
      parameters?.height === 34 &&
      parameters?.radiusTop === 1.6
    ) animatedBeacon = true
  })
  if (animatedBeacon) return true
  return false
}

function isSurveyRoot(root: THREE.Object3D): boolean {
  return root.name.toLowerCase().startsWith('survey:')
}

function horizontalDistance(bounds: Bounds, x: number, z: number): number {
  const dx = x < bounds.box.min.x ? bounds.box.min.x - x : x > bounds.box.max.x ? x - bounds.box.max.x : 0
  const dz = z < bounds.box.min.z ? bounds.box.min.z - z : z > bounds.box.max.z ? z - bounds.box.max.z : 0
  return Math.hypot(dx, dz)
}

function sectorGap(bounds: Bounds, x: number, z: number): number {
  const sx = Math.floor(x / SECTOR_SIZE)
  const sz = Math.floor(z / SECTOR_SIZE)
  return Math.max(Math.abs(bounds.sectorX - sx), Math.abs(bounds.sectorZ - sz))
}

function keepForWalking(entry: RecordEntry, x: number, z: number): boolean {
  switch (entry.kind) {
    case 'always':
    case 'ground':
    case 'high':
      return true
    case 'tree':
      // 樹木已在 world.ts 依 84m 格分成 InstancedMesh；這個距離裁切的是整格，
      // 不拆 instance，避免增加 draw call，也保留玩家身旁的樹冠與樹幹。
      return sectorGap(entry.bounds, x, z) <= 4 && horizontalDistance(entry.bounds, x, z) <= TREE_DISTANCE
    case 'structure':
      return sectorGap(entry.bounds, x, z) <= 3 && horizontalDistance(entry.bounds, x, z) <= STRUCTURE_DISTANCE
    case 'detail': {
      const distance = horizontalDistance(entry.bounds, x, z)
      // 近處會投影陰影的靜態物件仍保留，避免裁切造成步行時光影突然跳變。
      if (distance <= SHADOW_DISTANCE && hasShadowCaster(entry.root)) return true
      return sectorGap(entry.bounds, x, z) <= 2 && distance <= DETAIL_DISTANCE
    }
  }
}

/**
 * 建立手機步行模式裁切器。回傳函式應在每次繪製前呼叫：
 * `cull(camera, explorer.mode === 'walk')`。
 */
export function mobileCuller(scene: THREE.Scene): (camera: THREE.PerspectiveCamera, walking: boolean) => void {
  const frustum = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  const records = new Map<THREE.Object3D, RecordEntry>()
  let knownRootCount = -1

  const registerNewRoots = (): void => {
    if (knownRootCount === scene.children.length) return
    scene.updateMatrixWorld(true)
    knownRootCount = scene.children.length
    for (const root of scene.children) {
      const survey = isSurveyRoot(root)
      // Survey packs are intentionally one group for loading and collision
      // bookkeeping, but each child is an independent renderable. Register
      // those children separately so a distant shop/library/court piece does
      // not retain the entire section's triangle count.
      const candidates = survey ? root.children : [root]
      for (const candidate of candidates) {
        if (records.has(candidate) || isExcludedRoot(candidate) || !candidate.visible || !hasVisibleRenderable(candidate)) continue
        const bounds = makeBounds(candidate, survey)
        if (!bounds) continue
        const signal = signals(candidate)
        records.set(candidate, {
          root: candidate,
          survey,
          room: survey && /\/i_(library|admin)\d*\//.test(candidate.name),
          originalVisible: true,
          bounds,
          kind: classify(candidate, bounds, signal, survey),
          hiddenByCuller: false,
          lastAppliedVisibility: candidate.visible,
        })
      }
    }
  }

  registerNewRoots()

  return (camera: THREE.PerspectiveCamera, walking: boolean): void => {
    // 支援 daylight sky 或延後建立的靜態根節點；不會重新納入已排除的動態根節點。
    registerNewRoots()
    if (!walking) {
      for (const entry of records.values()) {
        if (entry.hiddenByCuller && entry.root.visible === false) entry.root.visible = entry.originalVisible
        entry.hiddenByCuller = false
        entry.lastAppliedVisibility = entry.root.visible
      }
      return
    }

    camera.updateWorldMatrix(true, false)
    tmpCamera.setFromMatrixPosition(camera.matrixWorld)
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const x = tmpCamera.x
    const z = tmpCamera.z
    for (const entry of records.values()) {
      const root = entry.root
      if (!entry.originalVisible) continue
      // The bounding sphere of a long facade often straddles the camera even
      // when its entire box is behind it. Keep pavement and dynamic roots out.
      const boxed = entry.survey && entry.kind !== 'always' && entry.kind !== 'ground' && entry.kind !== 'high'
      const keep = (!boxed || frustum.intersectsBox(entry.bounds.box)) &&
        (!entry.room || horizontalDistance(entry.bounds, x, z) < 32) && keepForWalking(entry, x, z)
      if (keep) {
        // walking 期間只打開「本函式先前關掉」的節點；原本 hidden 的節點未被 register。
        if (entry.hiddenByCuller && root.visible === false) root.visible = true
        entry.hiddenByCuller = false
      } else if (!entry.hiddenByCuller && root.visible) {
        root.visible = false
        entry.hiddenByCuller = true
      }
      entry.lastAppliedVisibility = root.visible
    }
  }
}
