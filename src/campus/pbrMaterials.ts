import * as THREE from 'three'
import { surface } from './campusFinishes'
import { applyMasonryDetail } from './masonryDetail'
import clayNormalUrl from './surfaces/clay-normal.webp?url'
import clayRoughnessUrl from './surfaces/clay-roughness.webp?url'
import stoneNormalUrl from './surfaces/stone-normal.webp?url'
import stoneRoughnessUrl from './surfaces/stone-roughness.webp?url'
import paversNormalUrl from './surfaces/pavers-normal.webp?url'
import paversRoughnessUrl from './surfaces/pavers-roughness.webp?url'
import microNormalUrl from './surfaces/micro-normal.webp?url'
import microRoughnessUrl from './surfaces/micro-roughness.webp?url'

type LegacyMaterial = THREE.MeshLambertMaterial | THREE.MeshPhongMaterial
type SurfaceKind = 'clay' | 'stone' | 'pavers' | null
type PbrKind = 'surface' | 'glass' | 'paint' | 'metal' | 'organic' | 'fabric' | 'generic'
type SkipReason = 'toneMapped' | 'emissive' | 'text' | 'transparent'

type MutablePbrMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial

interface MaterialUsage {
  material: LegacyMaterial
  object: THREE.Mesh
  context: string
  map: THREE.Texture | null
  surface: SurfaceKind
  hasUv: boolean
  textLike: boolean
  glassLike: boolean
  skip: SkipReason | null
}

interface MaterialProfile {
  kind: PbrKind
  physical: boolean
  surface: SurfaceKind
  roughness: number
  metalness: number
  normalScale: number
  transparentGlass: boolean
  detail: boolean
}

interface DetailUrls {
  normal: string
  roughness: string
}

const DETAIL_URLS: Record<Exclude<SurfaceKind, null> | 'micro', DetailUrls> = {
  clay: { normal: clayNormalUrl, roughness: clayRoughnessUrl },
  stone: { normal: stoneNormalUrl, roughness: stoneRoughnessUrl },
  pavers: { normal: paversNormalUrl, roughness: paversRoughnessUrl },
  micro: { normal: microNormalUrl, roughness: microRoughnessUrl },
}

const DETAIL_TEXTURES = new Map<string, THREE.Texture>()

function bump(stats: Record<string, number>, key: string, amount = 1): void {
  stats[key] = (stats[key] ?? 0) + amount
}

function isLegacyMaterial(material: THREE.Material): material is LegacyMaterial {
  const flags = material as THREE.Material & { isMeshLambertMaterial?: boolean; isMeshPhongMaterial?: boolean }
  return (
    material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshPhongMaterial ||
    flags.isMeshLambertMaterial === true ||
    flags.isMeshPhongMaterial === true
  )
}

function textureSource(texture: THREE.Texture | null): string {
  if (!texture?.image) return ''
  const image = texture.image as { currentSrc?: string; src?: string }
  return image.currentSrc ?? image.src ?? ''
}

function sourceSurface(
  texture: THREE.Texture | null,
  campusTextures: Record<Exclude<SurfaceKind, null>, THREE.Texture>,
): SurfaceKind {
  if (!texture) return null
  if (texture === campusTextures.clay) return 'clay'
  if (texture === campusTextures.stone) return 'stone'
  if (texture === campusTextures.pavers) return 'pavers'
  const source = textureSource(texture).toLowerCase()
  if (source.includes('clay.webp')) return 'clay'
  if (source.includes('stone.webp')) return 'stone'
  if (source.includes('pavers.webp')) return 'pavers'
  return null
}

function materialContext(object: THREE.Mesh, material: THREE.Material): string {
  const values: string[] = [material.name]
  let node: THREE.Object3D | null = object
  while (node) {
    if (node.name) values.push(node.name)
    for (const [key, value] of Object.entries(node.userData)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
        values.push(`${key}:${String(value)}`)
    }
    node = node.parent
  }
  return values.join(' ').toLowerCase()
}

function matches(context: string, expression: RegExp): boolean {
  return expression.test(context)
}

function isGlassContext(context: string): boolean {
  return matches(context, /glass|glazing|window|pane|curtain|玻璃|窗|擋風|水池|water|fountain/)
}

function isTextContext(context: string): boolean {
  return matches(
    context,
    /sign|poster|screen|projector|beam|arrow|beacon|guide|label|placard|plate|board|crosshair|text|subtitle|(?:^|[\s:_-])ui(?:$|[\s:_-])|文字|招牌|看板|海報|投影|引導|車牌/,
  )
}

function isPlanarText(object: THREE.Mesh, context: string, map: THREE.Texture | null, mappedSurface: SurfaceKind): boolean {
  if (!map || mappedSurface || isGlassContext(context)) return false
  if (isTextContext(context)) return true
  return object.geometry.type === 'PlaneGeometry' || object.geometry.type === 'ShapeGeometry'
}

function materialEmits(material: LegacyMaterial): boolean {
  return material.emissive.getHex() !== 0 || material.emissiveMap !== null
}

function skipReason(material: LegacyMaterial, usage: Omit<MaterialUsage, 'skip'>): SkipReason | null {
  if (material.toneMapped === false && !usage.context.includes('campus-pedestrians')) return 'toneMapped'
  if (materialEmits(material) && !usage.glassLike && material.emissive.getHex() > 0x505050) return 'emissive'
  if (usage.textLike) return 'text'
  if (material.transparent && !usage.glassLike) return 'transparent'
  return null
}

function shininessRoughness(material: LegacyMaterial): number {
  const shininess = 'shininess' in material && typeof material.shininess === 'number' ? material.shininess : 0
  if (shininess <= 0) return 0.86
  return THREE.MathUtils.clamp(Math.sqrt(2 / (shininess + 2)), 0.08, 0.94)
}

function specularStrength(material: LegacyMaterial): number {
  if (!('specular' in material) || !material.specular) return 0
  return Math.max(material.specular.r, material.specular.g, material.specular.b)
}

function profileFor(usages: MaterialUsage[]): MaterialProfile {
  const contexts = usages.map((u) => u.context).join(' ')
  const surfaceKinds = new Set(usages.map((u) => u.surface).filter((v): v is Exclude<SurfaceKind, null> => v !== null))
  const mappedSurface: SurfaceKind = surfaceKinds.size === 1 ? [...surfaceKinds][0] : null
  const hasGlass = usages.some((u) => u.glassLike)
  const hasPaint = matches(contexts, /part:body|part:cabin|part:panel|paint|車身|車艙|車漆/)
  const hasMetal =
    matches(contexts, /metal|steel|chrome|stainless|rim|wheel|chain|grille|trim|金屬|鋼|鐵|鍍鉻|不鏽鋼|水箱護罩/) ||
    usages.some((u) => specularStrength(u.material) > 0.62 && shininessRoughness(u.material) < 0.35)
  const organic = matches(contexts, /tree|trunk|leaf|hedge|grass|lawn|bush|plant|vegetation|樹|樹幹|葉|草|灌木|植栽|林/)
  const fabric = matches(contexts, /crowd|actor|face|wear|fabric|cloth|shirt|skin|人物|衣|皮膚|衣料/)
  const transparentGlass = usages.some((u) => u.material.transparent)
  const detail = usages.every((u) => u.hasUv && !u.textLike && !materialEmits(u.material))

  if (hasGlass) {
    return {
      kind: 'glass',
      physical: true,
      surface: mappedSurface,
      roughness: transparentGlass ? 0.16 : 0.12,
      metalness: 0,
      normalScale: 0.18,
      transparentGlass,
      detail: false,
    }
  }
  if (hasPaint) {
    return {
      kind: 'paint',
      physical: true,
      surface: mappedSurface,
      roughness: 0.24,
      metalness: 0.08,
      normalScale: 0.16,
      transparentGlass: false,
      detail,
    }
  }
  if (mappedSurface) {
    const roughness = mappedSurface === 'pavers' ? 0.72 : mappedSurface === 'stone' ? 0.78 : 0.86
    return {
      kind: 'surface',
      physical: false,
      surface: mappedSurface,
      roughness,
      metalness: 0,
      normalScale: 0.34,
      transparentGlass: false,
      detail,
    }
  }
  if (hasMetal) {
    return {
      kind: 'metal',
      physical: false,
      surface: null,
      roughness: Math.min(...usages.map((u) => shininessRoughness(u.material))),
      metalness: 0.82,
      normalScale: 0.16,
      transparentGlass: false,
      detail,
    }
  }
  if (organic) {
    return {
      kind: 'organic',
      physical: false,
      surface: null,
      roughness: 0.9,
      metalness: 0,
      normalScale: 0.16,
      transparentGlass: false,
      detail,
    }
  }
  if (fabric) {
    return {
      kind: 'fabric',
      physical: false,
      surface: null,
      roughness: 0.82,
      metalness: 0,
      normalScale: 0.12,
      transparentGlass: false,
      detail,
    }
  }
  return {
    kind: 'generic',
    physical: false,
    surface: null,
    roughness: THREE.MathUtils.clamp(Math.max(...usages.map((u) => shininessRoughness(u.material))), 0.38, 0.92),
    metalness: specularStrength(usages[0].material) > 0.45 ? 0.18 : 0,
    normalScale: 0.1,
    transparentGlass: false,
    detail,
  }
}

function ensureDetailTexture(url: string): THREE.Texture {
  const hit = DETAIL_TEXTURES.get(url)
  if (hit) return hit
  const texture = new THREE.TextureLoader().load(url)
  texture.colorSpace = THREE.NoColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = 4
  DETAIL_TEXTURES.set(url, texture)
  return texture
}

function syncDetailTransform(detail: THREE.Texture, reference: THREE.Texture | null, repeat = 1): void {
  if (reference) {
    detail.channel = reference.channel
    detail.repeat.copy(reference.repeat)
    detail.offset.copy(reference.offset)
    detail.center.copy(reference.center)
    detail.rotation = reference.rotation
  } else {
    detail.repeat.set(repeat, repeat)
    detail.offset.set(0, 0)
    detail.center.set(0, 0)
    detail.rotation = 0
  }
  detail.needsUpdate = true
}

function upgradeInPlace(
  material: LegacyMaterial,
  profile: MaterialProfile,
  stats: Record<string, number>,
): MutablePbrMaterial | null {
  const originalHook = material.onBeforeCompile
  // The car, projection and actor controllers retain references to the original material.
  // Preserve all authored state, while supplying every constructor field Three r186 expects.
  const defaults = profile.physical ? new THREE.MeshPhysicalMaterial() : new THREE.MeshStandardMaterial()
  Object.setPrototypeOf(material, Object.getPrototypeOf(defaults))
  for (const [name, desc] of Object.entries(Object.getOwnPropertyDescriptors(defaults))) {
    if (!Object.hasOwn(material, name)) Object.defineProperty(material, name, desc)
  }
  Reflect.deleteProperty(material, 'isMeshLambertMaterial')
  Reflect.deleteProperty(material, 'isMeshPhongMaterial')
  const pbr = material as unknown as MutablePbrMaterial
  pbr.type = defaults.type
  pbr.defines = defaults.defines
  pbr.roughness = profile.roughness
  pbr.metalness = profile.metalness
  pbr.needsUpdate = true
  if (pbr instanceof THREE.MeshPhysicalMaterial) {
    // Use the original window transparency + IOR/Fresnel reflection, not a
    // second full-world refraction pass through opaque facade backings.
    pbr.ior = profile.kind === 'glass' ? 1.52 : 1.5
    pbr.clearcoat = profile.kind === 'paint' ? 0.65 : 0
    pbr.clearcoatRoughness = 0.18
    Reflect.deleteProperty(pbr, 'reflectivity')
  }

  if (originalHook !== THREE.Material.prototype.onBeforeCompile) bump(stats, 'preservedShaderHooks')
  return pbr
}

function attachDetailMaps(
  pbr: MutablePbrMaterial,
  profile: MaterialProfile,
  usage: MaterialUsage,
  stats: Record<string, number>,
): void {
  if (!profile.detail || !usage.hasUv) return
  const detailKey = profile.surface ?? 'micro'
  const urls = DETAIL_URLS[detailKey]
  const normal = ensureDetailTexture(urls.normal)
  const roughness = ensureDetailTexture(urls.roughness)
  if (!normal.userData.initialised) {
    syncDetailTransform(normal, profile.surface ? usage.map : null, 6)
    syncDetailTransform(roughness, profile.surface ? usage.map : null, 6)
    normal.userData.initialised = true
  }
  pbr.normalMap = normal
  pbr.normalScale.setScalar(profile.normalScale)
  pbr.roughnessMap = roughness
  if (profile.surface && pbr.bumpMap === usage.map) pbr.bumpMap = null
  bump(stats, profile.surface ? `${profile.surface}NormalMaps` : 'sharedNormalMaps')
  bump(stats, profile.surface ? `${profile.surface}RoughnessMaps` : 'sharedRoughnessMaps')
}

function recordSkip(stats: Record<string, number>, reason: SkipReason | null): void {
  bump(stats, 'skippedMaterials')
  if (reason) bump(stats, `skipped${reason[0].toUpperCase()}${reason.slice(1)}`)
}

function usageFor(
  object: THREE.Mesh,
  material: LegacyMaterial,
  campusTextures: Record<Exclude<SurfaceKind, null>, THREE.Texture>,
): MaterialUsage {
  const context = materialContext(object, material)
  const map = material.map
  const mappedSurface = sourceSurface(map, campusTextures)
  const glassLike =
    material.userData.pbrGlass === true ||
    [0x476675, 0x3e6f6d, 0x6fc3a8, 0x5bb8a5, 0x2b4457].includes(material.color.getHex()) ||
    isGlassContext(context) ||
    object.userData.part === 'glass'
  const textLike =
    !glassLike &&
    (material.userData.pbrText === true ||
      (map !== null && isTextContext(context)) ||
      isPlanarText(object, context, map, mappedSurface))
  const base = {
    material,
    object,
    context,
    map,
    surface: mappedSurface,
    hasUv: object.geometry.getAttribute('uv') !== undefined,
    textLike,
    glassLike,
  }
  return { ...base, skip: skipReason(material, base) }
}

function countBasicSkip(material: THREE.Material, stats: Record<string, number>): void {
  const flags = material as THREE.Material & { isMeshBasicMaterial?: boolean; isShaderMaterial?: boolean }
  if (flags.isMeshBasicMaterial === true || material instanceof THREE.MeshBasicMaterial) bump(stats, 'skippedBasicMaterials')
  else if (flags.isShaderMaterial === true || material instanceof THREE.ShaderMaterial) bump(stats, 'skippedShaderMaterials')
  else bump(stats, 'skippedOtherMaterials')
}

export function applyPBR(scene: THREE.Scene): { update: () => void; stats: Record<string, number> } {
  const stats: Record<string, number> = {
    objectsVisited: 0,
    meshesVisited: 0,
    materialSlots: 0,
    materialsConsidered: 0,
    convertedMaterials: 0,
    convertedStandard: 0,
    convertedPhysical: 0,
    preservedPbrMaterials: 0,
    skippedMaterials: 0,
    skippedBasicMaterials: 0,
    skippedShaderMaterials: 0,
    skippedOtherMaterials: 0,
    skippedToneMapped: 0,
    skippedEmissive: 0,
    skippedText: 0,
    skippedTransparent: 0,
    conversionFailed: 0,
    preservedShaderHooks: 0,
    clayNormalMaps: 0,
    clayRoughnessMaps: 0,
    stoneNormalMaps: 0,
    stoneRoughnessMaps: 0,
    paversNormalMaps: 0,
    paversRoughnessMaps: 0,
    sharedNormalMaps: 0,
    sharedRoughnessMaps: 0,
    masonryCandidates: 0,
    masonryCandidateConcrete: 0,
    masonryCandidateBrick: 0,
    masonryCandidatePaving: 0,
    masonryDecorated: 0,
    masonryConcrete: 0,
    masonryBrick: 0,
    masonryPaving: 0,
    masonryUv: 0,
    masonryNoUv: 0,
    masonryWorldShaders: 0,
    masonryNormalMaps: 0,
    masonryRoughnessMaps: 0,
    masonryExistingNormalMaps: 0,
    masonryExistingRoughnessMaps: 0,
    masonryClonedMaterials: 0,
    masonryTextureSets: 0,
    dynamicScans: 0,
    dynamicMaterials: 0,
    updateCalls: 0,
  }

  // surface() returns the exact cached albedo texture used by campusFinishes. The
  // URL fallback also handles cloned facade textures and async image loading.
  const campusTextures = {
    clay: surface('clay'),
    stone: surface('stone'),
    pavers: surface('pavers'),
  }

  const usages = new Map<LegacyMaterial, MaterialUsage[]>()
  const processed = new WeakSet<THREE.Material>()
  const dynamicRoots = new Set<THREE.Object3D>()
  let dynamicDirty = false
  let updateFrame = 0

  const topLevelChild = (object: THREE.Object3D): THREE.Object3D | null => {
    let child = object
    while (child.parent && child.parent !== scene) child = child.parent
    return child.parent === scene ? child : null
  }

  scene.traverse((object) => {
    bump(stats, 'objectsVisited')
    if (!(object instanceof THREE.Mesh)) return
    bump(stats, 'meshesVisited')
    const raw = object.material
    const materials = Array.isArray(raw) ? raw : [raw]
    const firstMaterial = materials[0]
    const objectContext = firstMaterial ? materialContext(object, firstMaterial) : ''
    if (objectContext.includes('campus-pedestrians')) {
      const root = topLevelChild(object)
      if (root) dynamicRoots.add(root)
    }
    for (const material of materials) {
      bump(stats, 'materialSlots')
      if (!material) continue
      if (!isLegacyMaterial(material)) {
        if (material.isMeshStandardMaterial === true || material.isMeshPhysicalMaterial === true)
          bump(stats, 'preservedPbrMaterials')
        else countBasicSkip(material, stats)
        continue
      }
      bump(stats, 'materialsConsidered')
      const usage = usageFor(object, material, campusTextures)
      const list = usages.get(material) ?? []
      list.push(usage)
      usages.set(material, list)
      if (usage.context.includes('part:') || usage.context.includes('obj:adm-audi')) {
        const root = topLevelChild(object)
        if (root) dynamicRoots.add(root)
      }
    }
  })

  const processMaterial = (material: LegacyMaterial, list: MaterialUsage[]): void => {
    if (processed.has(material)) return
    processed.add(material)
    const eligible = list.filter((usage) => usage.skip === null)
    if (!eligible.length) {
      recordSkip(stats, list[0]?.skip ?? null)
      return
    }
    const profile = profileFor(eligible)
    const pbr = upgradeInPlace(material, profile, stats)
    if (!pbr) return
    bump(stats, 'convertedMaterials')
    bump(stats, profile.physical ? 'convertedPhysical' : 'convertedStandard')
    const crowdUsages = eligible.filter(
      (usage) => usage.context.includes('campus-pedestrians') || usage.context.includes('crowd-actor'),
    )
    if (crowdUsages.length) {
      // wardrobeMaterials() intentionally starts with toneMapped:false for its
      // Lambert scattering hook; after the PBR upgrade it must enter the normal
      // renderer/tone-mapping path. New InstancedMesh children use this same path.
      pbr.toneMapped = true
      pbr.needsUpdate = true
      bump(stats, 'crowdToneMappedMaterials')
      for (const usage of crowdUsages) {
        usage.object.castShadow = true
        usage.object.receiveShadow = true
      }
      bump(stats, 'crowdShadowMeshes', crowdUsages.length)
    }
    // A shared material can be used by several meshes. Only attach detail maps when
    // every usage has UVs, so no-UV vertex-colour meshes never receive an invalid sampler.
    if (profile.detail && eligible.every((usage) => usage.hasUv)) {
      attachDetailMaps(pbr, profile, eligible[0], stats)
    }
  }

  for (const [material, list] of usages) processMaterial(material, list)
  // The survey .bin packs arrive as MeshStandardMaterial and frequently omit UVs.
  // Apply this after legacy conversion so both authored PBR and upgraded materials
  // receive the same conservative masonry pass without touching albedo or behavior.
  applyMasonryDetail(scene, stats)

  for (const root of dynamicRoots) {
    root.addEventListener('childadded', () => {
      dynamicDirty = true
    })
  }
  bump(stats, 'dynamicRoots', dynamicRoots.size)

  const scanDynamicRoots = (): void => {
    bump(stats, 'dynamicScans')
    for (const root of dynamicRoots) {
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return
        const raw = object.material
        const materials = Array.isArray(raw) ? raw : [raw]
        for (const material of materials) {
          if (!material || processed.has(material)) continue
          if (!isLegacyMaterial(material)) {
            processed.add(material)
            continue
          }
          bump(stats, 'dynamicMaterials')
          processMaterial(material, [usageFor(object, material, campusTextures)])
        }
      })
    }
  }

  const update = (): void => {
    bump(stats, 'updateCalls')
    updateFrame++
    // New car debris/light materials are added or replaced after the initial pass.
    // Only watched dynamic roots are checked, and a clean scene is sampled sparsely;
    // the full campus is never traversed per frame.
    if (dynamicDirty || updateFrame % 30 === 0) {
      dynamicDirty = false
      scanDynamicRoots()
    }
  }

  return { update, stats }
}
