import * as THREE from 'three'

export type MasonryKind = 'concrete' | 'brick' | 'paving'

type PbrMaterial = THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial

type MasonryMaps = {
  normal: THREE.DataTexture
  roughness: THREE.DataTexture
}

type MasonryProfile = {
  worldScale: number
  uvRepeat: number
  normalScale: number
  roughness: number
  roughnessVariance: number
  gridX: number
  gridY: number
  mortar: number
}

const MAP_SIZE = 64
const MASONRY_PROFILES: Record<MasonryKind, MasonryProfile> = {
  concrete: {
    worldScale: 0.72,
    uvRepeat: 3.2,
    normalScale: 0.1,
    roughness: 0.8,
    roughnessVariance: 0.1,
    gridX: 1,
    gridY: 1,
    mortar: 0,
  },
  brick: {
    worldScale: 1.08,
    uvRepeat: 2.25,
    normalScale: 0.13,
    roughness: 0.84,
    roughnessVariance: 0.08,
    gridX: 4,
    gridY: 3,
    mortar: 0.028,
  },
  paving: {
    worldScale: 0.82,
    uvRepeat: 2.5,
    normalScale: 0.11,
    roughness: 0.76,
    roughnessVariance: 0.1,
    gridX: 5,
    gridY: 5,
    mortar: 0.022,
  },
}

const MASONRY_MAPS = new Map<MasonryKind, MasonryMaps>()

function bump(stats: Record<string, number> | undefined, key: string, amount = 1): void {
  if (!stats) return
  stats[key] = (stats[key] ?? 0) + amount
}

function fract(value: number): number {
  return value - Math.floor(value)
}

function hash(x: number, y: number): number {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123)
}

function valueNoise(x: number, y: number): number {
  const x0 = Math.floor(x)
  const y0 = Math.floor(y)
  const fx = fract(x)
  const fy = fract(y)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = hash(x0, y0)
  const b = hash(x0 + 1, y0)
  const c = hash(x0, y0 + 1)
  const d = hash(x0 + 1, y0 + 1)
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy
}

function noise(x: number, y: number): number {
  return valueNoise(x * 1.0, y * 1.0) * 0.58 + valueNoise(x * 2.07, y * 2.07) * 0.27 + valueNoise(x * 5.13, y * 5.13) * 0.15
}

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

function detailHeight(kind: MasonryKind, u: number, v: number): { height: number; joint: number } {
  const profile = MASONRY_PROFILES[kind]
  const grain = noise(u * 18 + 7.3, v * 18 - 2.1) - 0.5
  if (profile.mortar === 0) return { height: 0.035 * grain, joint: 0 }

  const row = Math.floor(v * profile.gridY)
  const cellX = fract(u * profile.gridX + (row % 2) * 0.5)
  const cellY = fract(v * profile.gridY)
  const edge = Math.min(cellX, 1 - cellX, cellY, 1 - cellY)
  const joint = 1 - smoothstep(profile.mortar, profile.mortar * 2.2, edge)
  const blockVariation = (noise(u * profile.gridX * 1.9 + 3, v * profile.gridY * 1.9 + 11) - 0.5) * 0.045
  return {
    // Joints are recessed, but their shallow contrast keeps the original albedo intact.
    height: blockVariation + (1 - joint) * 0.018 - joint * 0.012 + grain * 0.018,
    joint,
  }
}

function makeMaps(kind: MasonryKind): MasonryMaps {
  const profile = MASONRY_PROFILES[kind]
  const heights = new Float32Array(MAP_SIZE * MAP_SIZE)
  const joints = new Float32Array(MAP_SIZE * MAP_SIZE)

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const u = (x + 0.5) / MAP_SIZE
      const v = (y + 0.5) / MAP_SIZE
      const detail = detailHeight(kind, u, v)
      const index = y * MAP_SIZE + x
      heights[index] = detail.height
      joints[index] = detail.joint
    }
  }

  const normalData = new Uint8Array(MAP_SIZE * MAP_SIZE * 4)
  const roughnessData = new Uint8Array(MAP_SIZE * MAP_SIZE * 4)
  const heightAt = (x: number, y: number): number => heights[((y + MAP_SIZE) % MAP_SIZE) * MAP_SIZE + ((x + MAP_SIZE) % MAP_SIZE)]

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const index = y * MAP_SIZE + x
      const slopeX = heightAt(x + 1, y) - heightAt(x - 1, y)
      const slopeY = heightAt(x, y + 1) - heightAt(x, y - 1)
      // Three's tangent-space normal points along +Z on a level surface.
      // Store the two signed slopes in RG and the outward component in blue.
      const k = 0.5 / Math.hypot(slopeX * 10.8, slopeY * 10.8, 1)
      const normalX = 0.5 - k * slopeX * 10.8
      const normalY = 0.5 - k * slopeY * 10.8
      const normalZ = 0.5 + k
      const normalOffset = index * 4
      normalData[normalOffset] = Math.round(normalX * 255)
      normalData[normalOffset + 1] = Math.round(normalY * 255)
      normalData[normalOffset + 2] = Math.round(normalZ * 255)
      normalData[normalOffset + 3] = 255

      const grain = noise((x + 0.5) / MAP_SIZE * 22 + 19, (y + 0.5) / MAP_SIZE * 22 - 13) - 0.5
      const roughness = Math.max(
        0.04,
        Math.min(1, profile.roughness + grain * profile.roughnessVariance + joints[index] * (kind === 'brick' ? 0.08 : 0.035)),
      )
      const roughnessByte = Math.round(roughness * 255)
      roughnessData[normalOffset] = roughnessByte
      roughnessData[normalOffset + 1] = roughnessByte
      roughnessData[normalOffset + 2] = roughnessByte
      roughnessData[normalOffset + 3] = 255
    }
  }

  const normal = new THREE.DataTexture(normalData, MAP_SIZE, MAP_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  normal.name = `masonry-${kind}-normal`
  normal.colorSpace = THREE.NoColorSpace
  normal.wrapS = THREE.RepeatWrapping
  normal.wrapT = THREE.RepeatWrapping
  normal.repeat.set(profile.uvRepeat, profile.uvRepeat)
  normal.minFilter = THREE.LinearMipmapLinearFilter
  normal.magFilter = THREE.LinearFilter
  normal.generateMipmaps = true
  normal.needsUpdate = true

  const roughness = new THREE.DataTexture(roughnessData, MAP_SIZE, MAP_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  roughness.name = `masonry-${kind}-roughness`
  roughness.colorSpace = THREE.NoColorSpace
  roughness.wrapS = THREE.RepeatWrapping
  roughness.wrapT = THREE.RepeatWrapping
  roughness.repeat.set(profile.uvRepeat, profile.uvRepeat)
  roughness.minFilter = THREE.LinearMipmapLinearFilter
  roughness.magFilter = THREE.LinearFilter
  roughness.generateMipmaps = true
  roughness.needsUpdate = true

  return { normal, roughness }
}

export function masonryMaps(kind: MasonryKind): MasonryMaps {
  let maps = MASONRY_MAPS.get(kind)
  if (!maps) {
    maps = makeMaps(kind)
    MASONRY_MAPS.set(kind, maps)
  }
  return maps
}

function textureSource(texture: THREE.Texture | null): string {
  if (!texture?.image) return ''
  const image = texture.image as { currentSrc?: string; src?: string }
  return (image.currentSrc ?? image.src ?? '').toLowerCase()
}

function materialContext(object: THREE.Mesh, material: THREE.Material): string {
  const values: string[] = [material.name, object.name]
  let node: THREE.Object3D | null = object
  while (node) {
    if (node.name) values.push(node.name)
    for (const [key, value] of Object.entries(node.userData)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') values.push(`${key}:${String(value)}`)
    }
    node = node.parent
  }
  return values.join(' ').toLowerCase()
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

function isSurveyObject(object: THREE.Mesh): boolean {
  let node: THREE.Object3D | null = object
  while (node) {
    if (node.name.startsWith('survey:')) return true
    node = node.parent
  }
  return false
}

function mostlyHorizontal(object: THREE.Mesh): boolean {
  const normals = object.geometry.getAttribute('normal')
  if (!normals || normals.count === 0) return false
  object.updateWorldMatrix(true, false)
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(object.matrixWorld)
  const normal = new THREE.Vector3()
  const sampleCount = Math.min(normals.count, 256)
  const step = Math.max(1, Math.floor(normals.count / sampleCount))
  let horizontal = 0
  let sampled = 0
  for (let i = 0; i < normals.count && sampled < sampleCount; i += step, sampled++) {
    normal.set(normals.getX(i), normals.getY(i), normals.getZ(i)).applyNormalMatrix(normalMatrix).normalize()
    if (Math.abs(normal.y) >= 0.72) horizontal++
  }
  return sampled > 0 && horizontal / sampled >= 0.58
}

const PROTECTED_CONTEXT = /glass|glazing|window|pane|curtain|leaves?|tree|trunk|plant|foliage|grass|lawn|vegetation|crowd|actor|pedestrian|person|skin|fabric|shirt|sign|poster|screen|projector|beam|beacon|arrow|guide|label|placard|text|subtitle|lamp|light|glow|led|emissive|interactive|door|lift|elevator|rail|chain|fence|wire|pole|statue|sculpture|vehicle|car|wheel|metal|steel|chrome|stainless|wood|文字|招牌|玻璃|植栽|人物|衣|草|燈|發光|互動|門|電梯|欄杆|雕像|車/i
const PROTECTED_TEXTURE = /leaves?|grass|foliage|room|face|wear|sign|poster|screen|label|glass|window|alpha|mask/i

export function classifyMasonry(object: THREE.Mesh, material: THREE.Material): MasonryKind | null {
  if (!isSurveyObject(object) || !isPbrMaterial(material)) return null
  if (object.userData.masonry === false || material.userData.masonry === false) return null

  const context = materialContext(object, material)
  const pbr = material
  if (
    PROTECTED_CONTEXT.test(context) ||
    PROTECTED_TEXTURE.test(textureSource(pbr.map)) ||
    pbr.transparent ||
    pbr.opacity < 0.98 ||
    pbr.alphaTest > 0 ||
    pbr.depthWrite === false ||
    pbr.toneMapped === false ||
    pbr.metalness > 0.08 ||
    pbr.roughness < 0.64 ||
    material.userData.pbrGlass === true ||
    object instanceof THREE.InstancedMesh ||
    pbr.emissive.getHex() !== 0 ||
    pbr.emissiveMap !== null
  ) return null

  const explicit = object.userData.masonryKind
  if (explicit === 'concrete' || explicit === 'brick' || explicit === 'paving') return explicit

  const key = object.name.split('/')[1]?.toLowerCase() ?? ''
  if (key === 'p_shewo2' && !pbr.map) return 'brick'
  if (/^p_(?:walls|shops2)$|brick|brickwall/.test(key)) return 'brick'
  if (/^p_(?:plaza3|yard|track|comm|lvs)$|^ground0$/.test(key)) return mostlyHorizontal(object) ? 'paving' : 'concrete'
  if (/^zone_[bcde]$/.test(key)) return mostlyHorizontal(object) ? 'paving' : null
  if (/^p_(?:admin2|dorm|library|broadcast|tower|general2|det_admin|hall|n\d+|shewo2)$|concrete|facade|column|slab/.test(key)) return 'concrete'
  return null
}

function injectWorldShader(material: PbrMaterial, kind: MasonryKind): void {
  const profile = MASONRY_PROFILES[kind]
  const maps = masonryMaps(kind)
  const previousHook = material.onBeforeCompile
  // Evaluate while the original method still owns its material receiver. Some
  // authored materials use `this` in this hook, so retaining the function and
  // calling it after replacement would be unsafe.
  const previousKey = material.customProgramCacheKey()

  material.onBeforeCompile = (shader, renderer) => {
    previousHook(shader, renderer)
    shader.uniforms.masonryNormalMap = { value: maps.normal }
    shader.uniforms.masonryRoughnessMap = { value: maps.roughness }
    shader.uniforms.masonryWorldScale = { value: profile.worldScale }
    shader.uniforms.masonryNormalStrength = { value: profile.normalScale }
    shader.uniforms.masonryRoughnessStrength = { value: profile.roughnessVariance * 0.75 }

    const vertexDeclarations = `
      varying vec3 vMasonryWorldPosition;
      varying vec3 vMasonryWorldNormal;
      varying vec3 vMasonryTangent;
      varying vec3 vMasonryBitangent;
    `
    const vertexBasis = `
      vec4 masonryPosition = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        masonryPosition = batchingMatrix * masonryPosition;
      #endif
      #ifdef USE_INSTANCING
        masonryPosition = instanceMatrix * masonryPosition;
      #endif
      masonryPosition = modelMatrix * masonryPosition;
      vMasonryWorldPosition = masonryPosition.xyz;

      vec3 masonryNormal = objectNormal;
      #ifdef USE_BATCHING
        masonryNormal = mat3( batchingMatrix ) * masonryNormal;
      #endif
      #ifdef USE_INSTANCING
        masonryNormal = mat3( instanceMatrix ) * masonryNormal;
      #endif
      masonryNormal = normalize( mat3( modelMatrix ) * masonryNormal );
      vMasonryWorldNormal = masonryNormal;
      vec3 masonryTangent;
      vec3 masonryBitangent;
      vec3 masonryAbsNormal = abs( masonryNormal );
      if ( masonryAbsNormal.y >= max( masonryAbsNormal.x, masonryAbsNormal.z ) ) {
        masonryTangent = vec3( 1.0, 0.0, 0.0 );
        masonryBitangent = vec3( 0.0, 0.0, 1.0 );
      } else if ( masonryAbsNormal.x >= masonryAbsNormal.z ) {
        masonryTangent = vec3( 0.0, 0.0, 1.0 );
        masonryBitangent = vec3( 0.0, 1.0, 0.0 );
      } else {
        masonryTangent = vec3( 1.0, 0.0, 0.0 );
        masonryBitangent = vec3( 0.0, 1.0, 0.0 );
      }
      // masonryTangent/Bitangent are world axes; modelViewMatrix would apply
      // the object's transform a second time. viewMatrix is the correct
      // world-to-view conversion for the fragment-space normal basis.
      vMasonryTangent = normalize( mat3( viewMatrix ) * masonryTangent );
      vMasonryBitangent = normalize( mat3( viewMatrix ) * masonryBitangent );
    `
    if (shader.vertexShader.includes('#include <common>')) {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${vertexDeclarations}`)
    }
    if (shader.vertexShader.includes('#include <worldpos_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>\n${vertexBasis}`)
    } else if (shader.vertexShader.includes('#include <project_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${vertexBasis}`)
    }

    const fragmentDeclarations = `
      uniform sampler2D masonryNormalMap;
      uniform sampler2D masonryRoughnessMap;
      uniform float masonryWorldScale;
      uniform float masonryNormalStrength;
      uniform float masonryRoughnessStrength;
      varying vec3 vMasonryWorldPosition;
      varying vec3 vMasonryWorldNormal;
      varying vec3 vMasonryTangent;
      varying vec3 vMasonryBitangent;
      vec2 masonryDetailUv( vec3 p, vec3 n ) {
        vec3 a = abs( n );
        if ( a.y >= max( a.x, a.z ) ) return p.xz * masonryWorldScale;
        if ( a.x >= a.z ) return p.zy * masonryWorldScale;
        return p.xy * masonryWorldScale;
      }
    `
    if (shader.fragmentShader.includes('#include <common>')) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${fragmentDeclarations}`)
    }
    const normalLayer = `
      {
        vec2 masonryUv = masonryDetailUv( vMasonryWorldPosition, normalize( vMasonryWorldNormal ) );
        vec3 masonryMapN = texture2D( masonryNormalMap, masonryUv ).xyz * 2.0 - 1.0;
        masonryMapN.xy *= masonryNormalStrength;
        vec3 masonryT = normalize( vMasonryTangent );
        vec3 masonryB = normalize( vMasonryBitangent );
        normal = normalize( normal + masonryT * masonryMapN.x + masonryB * masonryMapN.y );
      }
    `
    if (shader.fragmentShader.includes('#include <normal_fragment_maps>')) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normalLayer}`)
    }
    const roughnessLayer = `
      {
        vec2 masonryUv = masonryDetailUv( vMasonryWorldPosition, normalize( vMasonryWorldNormal ) );
        float masonryRoughness = texture2D( masonryRoughnessMap, masonryUv ).g;
        roughnessFactor = clamp( roughnessFactor + ( masonryRoughness - 0.5 ) * masonryRoughnessStrength, 0.04, 1.0 );
      }
    `
    if (shader.fragmentShader.includes('#include <roughnessmap_fragment>')) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughnessLayer}`)
    }
  }
  material.customProgramCacheKey = () => `${previousKey}|masonry-world-v2-${kind}`
}

export function decorateMasonryMaterial(
  material: PbrMaterial,
  kind: MasonryKind,
  worldSpace: boolean,
  stats?: Record<string, number>,
): boolean {
  const key = `${kind}:${worldSpace ? 'world' : 'uv'}`
  if (material.userData.masonryDetailKey === key) return false

  const maps = masonryMaps(kind)
  if (worldSpace) {
    // A pre-existing normal map without UVs would compile through Three's UV path;
    // leave authored PBR state intact rather than introducing a broken sampler.
    if (material.normalMap) {
      bump(stats, 'masonryExistingNormalMaps')
      return false
    }
    injectWorldShader(material, kind)
    bump(stats, 'masonryWorldShaders')
  } else {
    if (!material.normalMap) {
      material.normalMap = maps.normal
      material.normalScale.setScalar(MASONRY_PROFILES[kind].normalScale)
      bump(stats, 'masonryNormalMaps')
    } else bump(stats, 'masonryExistingNormalMaps')
    if (!material.roughnessMap) {
      material.roughnessMap = maps.roughness
      bump(stats, 'masonryRoughnessMaps')
    } else bump(stats, 'masonryExistingRoughnessMaps')
    material.needsUpdate = true
  }
  material.userData.masonryDetailKey = key
  material.userData.masonryDetailKind = kind
  material.userData.masonryMaps = maps
  bump(stats, worldSpace ? 'masonryNoUv' : 'masonryUv')
  return true
}

interface MasonryCandidate {
  mesh: THREE.Mesh
  slot: number
  material: PbrMaterial
  kind: MasonryKind
  worldSpace: boolean
}

function assignMaterial(mesh: THREE.Mesh, slot: number, material: PbrMaterial): void {
  if (Array.isArray(mesh.material)) mesh.material[slot] = material
  else mesh.material = material
}

/**
 * Adds a restrained material-only detail pass to the desktop survey packs.
 * It never writes diffuse/albedo data, geometry, UVs, transforms, or scene behavior.
 */
export function applyMasonryDetail(scene: THREE.Scene, stats: Record<string, number>): void {
  const allUses = new Map<THREE.Material, number>()
  const candidates: MasonryCandidate[] = []

  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const raw = object.material
    const materials = Array.isArray(raw) ? raw : [raw]
    materials.forEach((material, slot) => {
      if (!material) return
      allUses.set(material, (allUses.get(material) ?? 0) + 1)
      const kind = classifyMasonry(object, material)
      if (!kind || !isPbrMaterial(material)) return
      candidates.push({
        mesh: object,
        slot,
        material,
        kind,
        worldSpace: object.geometry.getAttribute('uv') === undefined,
      })
      bump(stats, 'masonryCandidates')
      bump(stats, `masonryCandidate${kind[0].toUpperCase()}${kind.slice(1)}`)
    })
  })

  const byMaterial = new Map<THREE.Material, MasonryCandidate[]>()
  for (const candidate of candidates) {
    const list = byMaterial.get(candidate.material) ?? []
    list.push(candidate)
    byMaterial.set(candidate.material, list)
  }

  for (const [baseMaterial, list] of byMaterial) {
    const keys = new Set(list.map((candidate) => `${candidate.kind}:${candidate.worldSpace ? 'world' : 'uv'}`))
    const sharedWithProtectedOrOther = (allUses.get(baseMaterial) ?? 0) !== list.length || keys.size > 1
    const targets = new Map<string, PbrMaterial>()
    for (const candidate of list) {
      const key = `${candidate.kind}:${candidate.worldSpace ? 'world' : 'uv'}`
      let target: PbrMaterial = baseMaterial as PbrMaterial
      if (sharedWithProtectedOrOther) {
        target = targets.get(key) ?? (baseMaterial.clone() as PbrMaterial)
        // The plaza shares its radial brick finish with the restored footings.
        // Material.clone drops custom GLSL: preserve that finish before layering
        // world-space detail and rain/snow over the desktop copy.
        if (!targets.has(key) && baseMaterial.name === 'plaza:radial-brick') {
          target.onBeforeCompile = baseMaterial.onBeforeCompile
          target.customProgramCacheKey = baseMaterial.customProgramCacheKey
        }
        targets.set(key, target)
        assignMaterial(candidate.mesh, candidate.slot, target)
        if (target !== baseMaterial && target.userData.masonryDetailKey !== key) bump(stats, 'masonryClonedMaterials')
      }
      if (decorateMasonryMaterial(target, candidate.kind, candidate.worldSpace, stats)) {
        bump(stats, 'masonryDecorated')
        bump(stats, `masonry${candidate.kind[0].toUpperCase()}${candidate.kind.slice(1)}`)
      }
    }
  }

  stats.masonryTextureSets = MASONRY_MAPS.size
}
