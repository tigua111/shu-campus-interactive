import * as THREE from 'three'
import type { MobileCullStats } from './mobilePerf'

/**
 * 手機步行模式的保守靜態裁切器。
 *
 * 只切 scene 靜態根節點及測繪包的靜態子件，不改材質、幾何、frustumCulled、castShadow、
 * receiveShadow 或碰撞資料。原本 visible=false 的根節點永遠不會被打開；
 * walking=false 時只恢復本函式自己切掉的根節點。
 *
 * 手機 renderer 已關閉 shadowMap，因此不為「可能投影陰影」的遠距細件保留繪製；
 * 遠距候選則先按 64m sector 索引縮小，再做精確 AABB／視錐判斷。
 */

const SECTOR_SIZE = 64
const TREE_DISTANCE = 190
const STRUCTURE_DISTANCE = 145
const DETAIL_DISTANCE = 92
const MAX_INDEX_GAP = 4

const DYNAMIC_ROOTS = new Set([
  'campus-pedestrians',
  'obj:gate-guard',
  'obj:tunnel-projector',
  'obj:yanlun-protest',
  'obj:yanlun-poster',
  'obj:se-lift',
  'obj:adm-audi',
])

// These roots are controlled by access/interaction code. In particular,
// library-six starts hidden and the lift cabin is toggled during a transfer;
// the culler must never register or reopen either one.
const ACCESS_ROOTS = new Set([
  'library-six',
  'lift-cabin',
  'elevator-cabin',
  'obj:lift-cabin',
  'obj:elevator-cabin',
  'campus-lifts/shared-cabin',
])

// Survey pieces use names such as FIELD/p_track/0; treat punctuation and
// digits as token boundaries without matching ordinary names like streetlamp.
const GROUND_NAME = /(?:^|[^a-z])(?:terrain|ridges|path|road|street|walk|floor|ground|track|court|plaza|paving|landing|ramp|steps?)(?:$|[^a-z])/i
const STRUCTURE_NAME = /(?:gate|tunnel|stair|step|ramp|bridge|arcade|canopy|deck|wall|fence|rail|tower|hall|porch|portal|platform|stage|planter|hedge)/i
const TREE_SIGNAL = /(?:tree|palm|foliage|leaf|crown|trunk|frond|bark)/i
const SKY_NAME = /(?:sky|daylight|ridge)/i
const ACCESS_CABIN = /(?:^|[-_:])(?:lift|elevator)(?:[-_:])(?:cabin|cab)(?:$|[-_:])/i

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
  candidateStamp: number
}

export interface MobileCuller {
  (camera: THREE.PerspectiveCamera, walking: boolean): void
  stats(): MobileCullStats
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
  if (ACCESS_ROOTS.has(name) || ACCESS_CABIN.test(name) || root.userData.mobileCull === 'manual') return true
  if (root.userData.mobileCull === 'dynamic' || root.userData.dynamic === true) return true
  // 互動錘子掛在相機下，相機子樹通常不會遇到；明確排除以免未來改成 scene 根節點。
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

function sectorGapAt(bounds: Bounds, sx: number, sz: number): number {
  return Math.max(Math.abs(bounds.sectorX - sx), Math.abs(bounds.sectorZ - sz))
}

function allowedSectorGap(kind: CullKind): number {
  switch (kind) {
    case 'tree': return 4
    case 'structure': return 3
    case 'detail': return 2
    default: return 0
  }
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
    case 'detail':
      // 手機 renderer 已關閉 shadowMap；遠距細件不需為陰影保留，
      // 避免大量 castShadow 物件在 92m 以外仍增加繪製量。
      return sectorGap(entry.bounds, x, z) <= 2 && horizontalDistance(entry.bounds, x, z) <= DETAIL_DISTANCE
  }
}

/**
 * 建立手機步行模式裁切器。回傳函式應在每次繪製前呼叫：
 * `cull(camera, explorer.mode === 'walk')`。
 */
export function mobileCuller(scene: THREE.Scene): MobileCuller {
  const frustum = new THREE.Frustum()
  const clip = new THREE.Matrix4()
  const records = new Map<THREE.Object3D, RecordEntry>()
  const bySector = new Map<string, RecordEntry[]>()
  const permanent: RecordEntry[] = []
  let activeEntries: RecordEntry[] = []
  let scratchEntries: RecordEntry[] = []
  let knownRootCount = -1
  let queryStamp = 0
  let needsFullSweep = true
  const stats: MobileCullStats = {
    frames: 0,
    registered: 0,
    indexed: 0,
    permanent: 0,
    candidateTests: 0,
    activeCandidates: 0,
    visibilityChanges: 0,
    hiddenByCuller: 0,
  }

  const sectorKey = (x: number, z: number): string => `${x},${z}`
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
        const entry: RecordEntry = {
          root: candidate,
          survey,
          room: survey && /\/i_(library|admin)\d*\//.test(candidate.name),
          originalVisible: true,
          bounds,
          kind: classify(candidate, bounds, signal, survey),
          hiddenByCuller: false,
          candidateStamp: 0,
        }
        records.set(candidate, entry)
        needsFullSweep = true
        if (entry.kind === 'always' || entry.kind === 'ground' || entry.kind === 'high') {
          permanent.push(entry)
          stats.permanent++
        } else {
          const key = sectorKey(bounds.sectorX, bounds.sectorZ)
          const bucket = bySector.get(key)
          if (bucket) bucket.push(entry)
          else bySector.set(key, [entry])
          stats.indexed++
        }
      }
    }
    stats.registered = records.size
  }

  const applyVisibility = (entry: RecordEntry, keep: boolean): void => {
    const root = entry.root
    if (!entry.originalVisible) return
    if (keep) {
      if (entry.hiddenByCuller) {
        if (root.visible === false) root.visible = true
        entry.hiddenByCuller = false
        stats.hiddenByCuller = Math.max(0, stats.hiddenByCuller - 1)
      }
    } else if (!entry.hiddenByCuller && root.visible) {
      root.visible = false
      entry.hiddenByCuller = true
      stats.hiddenByCuller++
      stats.visibilityChanges++
    }
  }

  registerNewRoots()

  const cull = ((camera: THREE.PerspectiveCamera, walking: boolean): void => {
    // 支援 daylight sky 或延後建立的靜態根節點；不會重新納入已排除的動態根節點。
    registerNewRoots()
    stats.frames++
    if (!walking) {
      if (!stats.hiddenByCuller && !activeEntries.length) return
      needsFullSweep=true
      for (const entry of records.values()) {
        if (entry.hiddenByCuller) {
          if (entry.root.visible === false) entry.root.visible = entry.originalVisible
          entry.hiddenByCuller = false
          stats.hiddenByCuller = Math.max(0, stats.hiddenByCuller - 1)
        }
      }
      activeEntries.length = 0
      scratchEntries.length = 0
      stats.activeCandidates = 0
      stats.candidateTests = 0
      return
    }

    camera.updateWorldMatrix(true, false)
    tmpCamera.setFromMatrixPosition(camera.matrixWorld)
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const x = tmpCamera.x
    const z = tmpCamera.z
    const sx = Math.floor(x / SECTOR_SIZE)
    const sz = Math.floor(z / SECTOR_SIZE)
    const stamp = ++queryStamp || (queryStamp = 1)
    stats.candidateTests = 0

    // Reuse the two arrays so the per-frame broad phase does not allocate.
    const previous = activeEntries
    activeEntries = scratchEntries
    scratchEntries = previous
    activeEntries.length = 0
    for (let ix = sx - MAX_INDEX_GAP; ix <= sx + MAX_INDEX_GAP; ix++) {
      for (let iz = sz - MAX_INDEX_GAP; iz <= sz + MAX_INDEX_GAP; iz++) {
        const bucket = bySector.get(sectorKey(ix, iz))
        if (!bucket) continue
        for (const entry of bucket) {
          if (entry.candidateStamp === stamp || sectorGapAt(entry.bounds, sx, sz) > allowedSectorGap(entry.kind)) continue
          entry.candidateStamp = stamp
          activeEntries.push(entry)
          stats.candidateTests++
          const boxed = entry.survey && entry.kind !== 'always' && entry.kind !== 'ground' && entry.kind !== 'high'
          const keep = (!boxed || frustum.intersectsBox(entry.bounds.box)) &&
            (!entry.room || horizontalDistance(entry.bounds, x, z) < 32) && keepForWalking(entry, x, z)
          applyVisibility(entry, keep)
        }
      }
    }

    // Anything in the previous broad-phase window but not in this window is
    // now definitely outside its conservative sector range and can be hidden.
    for (const entry of scratchEntries) {
      if (entry.candidateStamp !== stamp) applyVisibility(entry, false)
    }
    if (needsFullSweep) {
      // First update (or a late scene-root addition) has no previous active
      // list. Visit the indexed records once so a far object that never entered
      // the current sector window is hidden as well.
      for (const entry of records.values()) {
        if (entry.kind === 'always' || entry.kind === 'ground' || entry.kind === 'high' || entry.candidateStamp === stamp) continue
        stats.candidateTests++
        applyVisibility(entry, false)
      }
      needsFullSweep = false
    }
    scratchEntries.length = 0
    stats.activeCandidates = activeEntries.length
  }) as MobileCuller

  cull.stats = (): MobileCullStats => ({ ...stats })
  return cull
}
