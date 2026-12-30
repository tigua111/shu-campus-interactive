import * as THREE from 'three'

/** The small, leaf-only shader extension is intentionally installed after applyPBR. */
export interface ThinScatterStats extends Record<string, number> {
  objectsVisited: number
  meshesVisited: number
  materialSlots: number
  candidateMaterials: number
  installedMaterials: number
  installedMeshes: number
  installedInstances: number
  skippedMaterials: number
  skippedSkin: number
  skippedMetalOrBuilding: number
  skippedNonPbr: number
  skippedMixedUsage: number
  alreadyInstalled: number
  preservedShaderHooks: number
  shaderHookMisses: number
}

type PbrMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial

type MaterialUsage = {
  object: THREE.Mesh
  material: THREE.Material
  context: string
  leaf: boolean
  skin: boolean
  metalOrBuilding: boolean
}

const INSTALL_MARKER = '__campusThinScatterR186'
const SHADER_MARKER = 'CAMPUS_THIN_SCATTER_LEAF_R186'
const LEAF_CONTEXT = /leaf|leaves|frond|foliage|crown|palm|plant|vegetation|shrub|hedge|bush|植栽|樹葉|葉片|灌木|棕櫚/i
const WOODY_CONTEXT = /bark|trunk|stem|wood|branch|樹幹|樹皮|枝幹/i
const SKIN_CONTEXT = /skin|face|head|body|npc|crowd|actor|pedestrian|campus-pedestrians|人物|皮膚|臉|頭/i
const METAL_BUILDING_CONTEXT =
  /metal|steel|chrome|stainless|iron|building|facade|wall|roof|sign|poster|board|label|placard|screen|告示|看板|建築|金屬|鋼|鐵|屋頂|牆/i

const SCATTER_FRAGMENT_HEADER = /* glsl */ `
// ${SHADER_MARKER}
uniform vec3 thinScatterSunDirection;
uniform vec3 thinScatterSunColor;
uniform float thinScatterSunIntensity;
uniform vec3 thinScatterColor;
uniform float thinScatterStrength;
`

const SCATTER_FRAGMENT_BODY = /* glsl */ `
// ${SHADER_MARKER}: directional, albedo-tinted transmission approximation.
// It is added to direct diffuse rather than emissive light, so it remains
// coloured by the leaf atlas/instance colour and does not make a flat glow.
vec3 thinScatterNormal = normalize( geometryNormal );
vec3 thinScatterView = normalize( geometryViewDir );
vec3 thinScatterSunDirectionView = normalize( ( viewMatrix * vec4( thinScatterSunDirection, 0.0 ) ).xyz );
float thinScatterBack = pow( max( 0.0, 1.0 - max( dot( thinScatterNormal, thinScatterSunDirectionView ), 0.0 ) ), 1.55 );
float thinScatterEdge = pow( max( 0.0, 1.0 - abs( dot( thinScatterNormal, thinScatterView ) ) ), 0.70 );
float thinScatterShape = thinScatterBack * mix( 0.30, 1.0, thinScatterEdge );
float thinScatterAlbedo = max( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.08 );
float thinScatterDirect = dot( max( reflectedLight.directDiffuse, vec3( 0.0 ) ), vec3( 0.2126, 0.7152, 0.0722 ) ) / thinScatterAlbedo;
float thinScatterExposure = mix( 0.24, 1.0, smoothstep( 0.02, 0.85, thinScatterDirect ) );
vec3 thinScatterTint = diffuseColor.rgb * thinScatterColor * thinScatterSunColor;
reflectedLight.directDiffuse += thinScatterTint * ( thinScatterStrength * thinScatterSunIntensity * thinScatterShape * thinScatterExposure );
`

function bump(stats: ThinScatterStats, key: keyof ThinScatterStats, amount = 1): void {
  stats[key] += amount
}

function isPbrMaterial(material: THREE.Material): material is PbrMaterial {
  const flags = material as THREE.Material & { isMeshStandardMaterial?: boolean; isMeshPhysicalMaterial?: boolean }
  return (
    material instanceof THREE.MeshStandardMaterial ||
    material instanceof THREE.MeshPhysicalMaterial ||
    flags.isMeshStandardMaterial === true ||
    flags.isMeshPhysicalMaterial === true
  )
}

function textureContext(texture: THREE.Texture | null): string {
  if (!texture) return ''
  const image = texture.image as { currentSrc?: string; src?: string; name?: string } | undefined
  return [texture.name, image?.currentSrc, image?.src, image?.name].filter(Boolean).join(' ').toLowerCase()
}

function explicitLeafMaterial(material: THREE.Material): boolean {
  const name = material.name.trim().toLowerCase()
  return name === 'campus-leaf' || name === 'campus-frond'
}

function explicitWoodyMaterial(material: THREE.Material): boolean {
  const name = material.name.trim().toLowerCase()
  return name === 'campus-bark' || name === 'campus-palm'
}

function materialContext(object: THREE.Mesh, material: THREE.Material): string {
  const values: string[] = [material.name]
  let node: THREE.Object3D | null = object
  while (node) {
    if (node.name) values.push(node.name)
    for (const [key, value] of Object.entries(node.userData)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') values.push(`${key}:${String(value)}`)
    }
    node = node.parent
  }
  const map = 'map' in material && material.map instanceof THREE.Texture ? material.map : null
  values.push(textureContext(map))
  return values.join(' ').toLowerCase()
}

function isSkinContext(context: string, material: THREE.Material): boolean {
  return !explicitLeafMaterial(material) && (material.userData.thinScatterSkin === true || SKIN_CONTEXT.test(context))
}

function isMetalOrBuildingContext(context: string, material: THREE.Material): boolean {
  if (explicitLeafMaterial(material)) return false
  const pbr = material as PbrMaterial
  return (
    material.userData.thinScatterExcluded === true ||
    METAL_BUILDING_CONTEXT.test(context) ||
    (isPbrMaterial(material) && pbr.metalness > 0.02)
  )
}

function hasLeafContext(context: string, material: THREE.Material): boolean {
  if (explicitWoodyMaterial(material)) return false
  if (explicitLeafMaterial(material)) return true
  if (material.userData.thinScatterLeaf === true) return true
  if (WOODY_CONTEXT.test(context)) return false
  return LEAF_CONTEXT.test(context)
}

/**
 * The survey packs keep foliage names in the source asset, not in Object3D names.
 * At runtime their stable signature is: a double-sided, alpha-tested, UV-mapped,
 * vertex-coloured instanced PBR material with leaves' roughness band.
 */
function looksLikeSurveyLeaf(object: THREE.Mesh, material: THREE.Material): boolean {
  if (!(object instanceof THREE.InstancedMesh) || material.userData.thinScatterLeaf === false) return false
  if (!isPbrMaterial(material) || !material.map || material.transparent || material.side !== THREE.DoubleSide) return false
  if (material.metalness > 0.02 || material.alphaTest < 0.38 || material.alphaTest > 0.45) return false
  if (material.roughness < 0.54 || material.roughness > 0.66) return false
  return object.geometry.getAttribute('uv') !== undefined &&
    object.geometry.getAttribute('color') !== undefined &&
    (material.vertexColors || object.instanceColor !== null)
}

function isLeafUsage(object: THREE.Mesh, material: THREE.Material, context: string): boolean {
  if (explicitWoodyMaterial(material)) return false
  if (material.userData.thinScatterLeaf === false) return false
  if (hasLeafContext(context, material)) return true
  const mapContext = textureContext('map' in material && material.map instanceof THREE.Texture ? material.map : null)
  if (/(?:leaf|leaves|foliage)/i.test(mapContext)) return true
  return looksLikeSurveyLeaf(object, material)
}

function worldSunDirection(sun: THREE.DirectionalLight): THREE.Vector3 {
  const lightPosition = new THREE.Vector3()
  const targetPosition = new THREE.Vector3()
  sun.getWorldPosition(lightPosition)
  sun.target.getWorldPosition(targetPosition)
  const direction = lightPosition.sub(targetPosition)
  if (direction.lengthSq() < 1e-8) direction.copy(sun.position)
  if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0)
  return direction.normalize()
}

function installMaterial(
  material: PbrMaterial,
  direction: THREE.Vector3,
  sunColor: THREE.Color,
  sunIntensity: number,
  stats: ThinScatterStats,
): void {
  const state = material.userData as Record<string, unknown>
  if (state[INSTALL_MARKER] === true) {
    bump(stats, 'alreadyInstalled')
    return
  }

  const previousHook = material.onBeforeCompile
  const previousCacheKey = material.customProgramCacheKey
  const previousCacheKeyValue = previousCacheKey.call(material)
  material.onBeforeCompile = function thinScatterHook(shader, renderer): void {
    previousHook.call(this, shader, renderer)
    if (shader.fragmentShader.includes(SHADER_MARKER)) return

    const lightChunk = '#include <lights_fragment_begin>'
    if (!shader.fragmentShader.includes(lightChunk)) {
      bump(stats, 'shaderHookMisses')
      return
    }

    shader.uniforms.thinScatterSunDirection = { value: direction.clone() }
    shader.uniforms.thinScatterSunColor = { value: sunColor.clone() }
    shader.uniforms.thinScatterSunIntensity = { value: sunIntensity }
    shader.uniforms.thinScatterColor = { value: new THREE.Color(0x9acb77) }
    shader.uniforms.thinScatterStrength = { value: 0.12 }
    shader.fragmentShader = SCATTER_FRAGMENT_HEADER + shader.fragmentShader
    shader.fragmentShader = shader.fragmentShader.replace(lightChunk, `${lightChunk}\n${SCATTER_FRAGMENT_BODY}`)
  }
  material.customProgramCacheKey = function thinScatterCacheKey(): string {
    return `${previousCacheKeyValue}|${SHADER_MARKER}`
  }
  material.needsUpdate = true
  state[INSTALL_MARKER] = true
  bump(stats, 'installedMaterials')
  if (previousHook !== THREE.Material.prototype.onBeforeCompile) bump(stats, 'preservedShaderHooks')
}

export function installThinScatter(scene: THREE.Scene, sun: THREE.DirectionalLight): ThinScatterStats {
  const stats: ThinScatterStats = {
    objectsVisited: 0,
    meshesVisited: 0,
    materialSlots: 0,
    candidateMaterials: 0,
    installedMaterials: 0,
    installedMeshes: 0,
    installedInstances: 0,
    skippedMaterials: 0,
    skippedSkin: 0,
    skippedMetalOrBuilding: 0,
    skippedNonPbr: 0,
    skippedMixedUsage: 0,
    alreadyInstalled: 0,
    preservedShaderHooks: 0,
    shaderHookMisses: 0,
  }
  const usages = new Map<THREE.Material, MaterialUsage[]>()

  scene.traverse((object) => {
    bump(stats, 'objectsVisited')
    if (!(object instanceof THREE.Mesh)) return
    bump(stats, 'meshesVisited')
    const raw = object.material
    const materials = Array.isArray(raw) ? raw : [raw]
    for (const material of materials) {
      bump(stats, 'materialSlots')
      if (!material) continue
      const context = materialContext(object, material)
      const usage: MaterialUsage = {
        object,
        material,
        context,
        leaf: isLeafUsage(object, material, context),
        skin: isSkinContext(context, material),
        metalOrBuilding: isMetalOrBuildingContext(context, material),
      }
      const list = usages.get(material) ?? []
      list.push(usage)
      usages.set(material, list)
    }
  })

  const direction = worldSunDirection(sun)
  const sunColor = sun.color.clone()
  const sunIntensity = Number.isFinite(sun.intensity) ? Math.max(0, sun.intensity) : 0

  for (const [material, list] of usages) {
    if (list.some((usage) => usage.skin)) {
      bump(stats, 'skippedMaterials')
      bump(stats, 'skippedSkin')
      continue
    }
    if (list.some((usage) => usage.metalOrBuilding)) {
      bump(stats, 'skippedMaterials')
      bump(stats, 'skippedMetalOrBuilding')
      continue
    }
    if (!isPbrMaterial(material)) {
      if (list.some((usage) => usage.leaf)) {
        bump(stats, 'skippedMaterials')
        bump(stats, 'skippedNonPbr')
      }
      continue
    }
    if (!list.every((usage) => usage.leaf)) {
      if (list.some((usage) => usage.leaf)) {
        bump(stats, 'skippedMaterials')
        bump(stats, 'skippedMixedUsage')
      }
      continue
    }
    bump(stats, 'candidateMaterials')
    installMaterial(material, direction, sunColor, sunIntensity, stats)
    const objects = new Set(list.map((usage) => usage.object))
    bump(stats, 'installedMeshes', objects.size)
    for (const object of objects) bump(stats, 'installedInstances', object instanceof THREE.InstancedMesh ? object.count : 1)
  }

  return stats
}
