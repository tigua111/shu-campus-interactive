import * as THREE from 'three'

export type TreeSeason = 'spring' | 'summer' | 'autumn' | 'winter'

const LEAF_MATERIAL = /(?:leaf|leaves|frond|foliage|crown|植栽|樹葉|葉片)/i
const WOODY_MATERIAL = /(?:bark|trunk|stem|wood|branch|樹幹|樹皮|枝幹)/i
const TREE_CONTEXT = /(?:tree|trees|palm|crown|forest|woodland|west[-_: ]?slope|樹|棕櫚|林)/i
const EVERGREEN_CONTEXT = /(?:evergreen|conifer|pine|fir|cedar|palm|frond|常綠|針葉|松|杉|棕櫚)/i
const SPRING_GREEN = [0xa8d39d, 0xb9dca8, 0x9fc994]
const AUTUMN = [0xf2bd54, 0xe89a3f, 0xd86743, 0xc9503f]
const WINTER = [0xa8bdc4, 0x91aab8, 0xb7c8cc]
interface MeshColorControl {
  material: THREE.Material & { color?: THREE.Color }
  base: THREE.Color
  current: THREE.Color
  target: THREE.Color
  evergreen: boolean
  variant: number
}

interface InstanceColorControl {
  mesh: THREE.InstancedMesh
  materialColor: THREE.Color
  base: Float32Array
  current: Float32Array
  target: Float32Array
  evergreen: boolean
  variants: Uint8Array
}

interface TreeSample {
  center: THREE.Vector3
  top: THREE.Vector3
  radius: number
  evergreen: boolean
}

interface FallField {
  points: THREE.Points
  positions: THREE.BufferAttribute
  base: Float32Array
  phases: Float32Array
  speeds: Float32Array
  colors: Float32Array
  target: Float32Array
  current: Float32Array
}

const colorOf = (material: THREE.Material): THREE.Color => {
  const color = (material as THREE.Material & { color?: THREE.Color }).color
  return color?.clone() ?? new THREE.Color(0xffffff)
}

function materialList(mesh: THREE.Mesh): THREE.Material[] {
  const material = mesh.material
  return (Array.isArray(material) ? material : [material]).filter(Boolean)
}

function contextOf(object: THREE.Object3D): string {
  const values: string[] = []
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

function isVisibleInTree(object: THREE.Object3D): boolean {
  let node: THREE.Object3D | null = object
  while (node) {
    if (!node.visible) return false
    node = node.parent
  }
  return true
}

function isEvergreen(object: THREE.Object3D, material: THREE.Material, context: string): boolean {
  const data = object.userData as Record<string, unknown>
  const role = `${String(data.seasonRole ?? '')} ${String(data.treeType ?? '')} ${String(data.foliageType ?? '')}`
  return data.evergreen === true || data.seasonEvergreen === true || EVERGREEN_CONTEXT.test(`${role} ${material.name} ${context}`)
}

function isTreeLeafMaterial(object: THREE.Object3D, material: THREE.Material, context: string): boolean {
  const data = object.userData as Record<string, unknown>
  if (data.seasonTree === true || data.seasonFoliage === true) {
    return !WOODY_MATERIAL.test(material.name)
  }
  if (WOODY_MATERIAL.test(material.name)) return false
  const materialName = material.name || ''
  const leafSignal = LEAF_MATERIAL.test(materialName) || LEAF_MATERIAL.test(object.name)
  return leafSignal && TREE_CONTEXT.test(context)
}

function cloneSeasonMaterial(source: THREE.Material, fade: {value:number}, evergreen: boolean): THREE.Material & { color?: THREE.Color } {
  const clone = source.clone() as THREE.Material & { color?: THREE.Color }
  // Material.clone() has historically not copied every custom hook field in every
  // three.js release. Preserve both hooks before modifying the leaf atlas.
  clone.onBeforeCompile = source.onBeforeCompile
  clone.customProgramCacheKey = source.customProgramCacheKey
  if (!evergreen && source.name === 'campus-leaf' && (source as THREE.MeshStandardMaterial).map) {
    // Reuse the green atlas for leaf detail, not as a green filter over red leaves.
    const key = source.customProgramCacheKey()
    clone.customProgramCacheKey = () => key + '|leaf-season-1'
    clone.onBeforeCompile = (shader, renderer) => {
      source.onBeforeCompile.call(clone, shader, renderer)
      shader.uniforms.seasonFade = fade
      const layer = THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', `
        float leafLight = dot(sampledDiffuseColor.rgb, vec3(.20,.72,.08));
        sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, vec3(min(1., .032+leafLight*2.48)), seasonFade);
        diffuseColor *= sampledDiffuseColor;`)
      shader.fragmentShader = 'uniform float seasonFade;\n' + shader.fragmentShader.replace('#include <map_fragment>', layer)
    }
  }
  clone.name = source.name
  return clone
}

function hashText(text: string): number {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0) / 4294967296
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function paletteColor(hex: number, brightness: number, out = new THREE.Color()): THREE.Color {
  out.setHex(hex)
  const factor = Math.max(0.68, Math.min(1.2, brightness))
  out.multiplyScalar(factor)
  return out
}

function effectiveBrightness(color: THREE.Color): number {
  return Math.max(0.72, Math.min(1.2, color.r * 0.2126 + color.g * 0.7152 + color.b * 0.0722 + 0.35))
}

function seasonalColor(base: THREE.Color, season: TreeSeason, evergreen: boolean, variant: number): THREE.Color {
  if (season === 'summer') return base.clone()
  const brightness = effectiveBrightness(base)
  const out = new THREE.Color()
  if (evergreen) {
    if (season === 'spring') out.copy(base).multiply(new THREE.Color(0.92, 1.02, 0.92))
    else if (season === 'autumn') out.copy(base).multiply(new THREE.Color(0.86, 0.98, 0.9))
    else out.copy(base).multiply(new THREE.Color(0.72, 0.84, 1.04))
    return out
  }
  if (season === 'spring') {
    // One pale-pink variant among several light-green layers; pink is also
    // carried by the single batched petal field, never by new flower meshes.
    const hex = variant % 5 === 0 ? 0xffb7cd : SPRING_GREEN[variant % SPRING_GREEN.length]
    return paletteColor(hex, brightness, out)
  }
  if (season === 'autumn') return paletteColor(AUTUMN[variant % AUTUMN.length], brightness, out)
  return paletteColor(WINTER[variant % WINTER.length], brightness, out)
}

function transitionAmount(dt: number, reduced: boolean): number {
  if (dt <= 0 || reduced) return 1
  return Math.min(1, Math.max(0.04, dt / 0.42))
}

function chooseSamples(samples: TreeSample[], limit: number): TreeSample[] {
  if (samples.length <= limit) return samples
  const result: TreeSample[] = []
  const stride = samples.length / limit
  for (let i = 0; i < limit; i++) result.push(samples[Math.min(samples.length - 1, Math.floor(i * stride))])
  return result
}

export class SeasonTrees {
  private readonly coarse: boolean
  private readonly reduced: boolean
  private readonly meshControls: MeshColorControl[] = []
  private readonly instanceControls: InstanceColorControl[] = []
  private readonly root = new THREE.Group()
  private fall: FallField | undefined
  private snow: THREE.InstancedMesh | undefined
  private snowMaterial: THREE.MeshStandardMaterial | undefined
  private readonly effectCenter = new THREE.Vector3()
  private readonly scratchColor = new THREE.Color()
  private currentSeason: TreeSeason = 'summer'
  private elapsed = 0
  private readonly fade = {value:0}
  private blending = 0
  private currentSnow = 0
  private targetSnow = 0

  constructor(scene: THREE.Scene, coarse: boolean, reduced: boolean) {
    this.coarse = coarse
    this.reduced = reduced

    // The map is complete and mobile batching has already happened at this point;
    // one startup traversal is intentional. update() never walks the scene.
    scene.updateMatrixWorld(true)
    const samples: TreeSample[] = []
    const seen = new Set<THREE.Mesh>()
    scene.traverse(object => {
      if (!(object instanceof THREE.Mesh) || seen.has(object) || !isVisibleInTree(object)) return
      const materials = materialList(object)
      const leafMaterials = materials.filter(material => isTreeLeafMaterial(object, material, contextOf(object)))
      if (!leafMaterials.length) return
      seen.add(object)
      const context = contextOf(object)
      const evergreen = leafMaterials.some(material => isEvergreen(object, material, context))

      if (object instanceof THREE.InstancedMesh) {
        // A multi-material instanced mesh may contain bark and leaves in different
        // groups; do not recolour it, because instanceColor would affect bark too.
        if (materials.length !== 1 || leafMaterials.length !== 1) return
        const source = materials[0]
        const materialColor = colorOf(source)
        const base = new Float32Array(object.count * 3)
        const current = new Float32Array(object.count * 3)
        const target = new Float32Array(object.count * 3)
        const variants = new Uint8Array(object.count)
        const instanceColor = object.instanceColor
        for (let i = 0; i < object.count; i++) {
          const k = i * 3
          const r = instanceColor?.getX(i) ?? 1
          const g = instanceColor?.getY(i) ?? 1
          const b = instanceColor?.getZ(i) ?? 1
          base[k] = current[k] = target[k] = r
          base[k + 1] = current[k + 1] = target[k + 1] = g
          base[k + 2] = current[k + 2] = target[k + 2] = b
          variants[i] = (i + Math.floor(hashText(object.name) * 17)) % 16
        }
        const material = cloneSeasonMaterial(source, this.fade, evergreen)
        object.material = material
        // Copy the original values into our dynamic attribute rather than
        // mutating the caller's attribute object; summer can then restore the
        // exact source array while seasonal values blend in place.
        object.instanceColor = new THREE.InstancedBufferAttribute(current, 3)
        object.instanceColor.setUsage(THREE.DynamicDrawUsage)
        this.instanceControls.push({ mesh: object, materialColor, base, current, target, evergreen, variants })
        this.addSamples(object, evergreen, samples)
        return
      }

      const raw = Array.isArray(object.material) ? object.material : [object.material]
      const replacement = raw.slice()
      raw.forEach((source, index) => {
        if (!isTreeLeafMaterial(object, source, context)) return
        const material = cloneSeasonMaterial(source, this.fade, evergreen)
        replacement[index] = material
        this.meshControls.push({
          material,
          base: colorOf(source),
          current: colorOf(source),
          target: colorOf(source),
          evergreen: isEvergreen(object, source, context),
          variant: Math.floor(hashText(`${object.name}:${index}`) * 16),
        })
      })
      object.material = Array.isArray(object.material) ? replacement : replacement[0]
      this.addSamples(object, evergreen, samples)
    })

    if (!samples.length) return
    const fallLimit = coarse ? (reduced ? 44 : 72) : reduced ? 96 : 180
    const snowLimit = coarse ? (reduced ? 64 : 112) : reduced ? 180 : 360
    const fallSamples = chooseSamples(samples, fallLimit)
    const snowSamples = chooseSamples(samples, snowLimit)
    for (const sample of samples) this.effectCenter.add(sample.center)
    this.effectCenter.multiplyScalar(1 / samples.length)

    this.root.name = 'season:tree-effects'
    this.root.userData.seasonTreeEffect = true
    const fall = this.makeFallField(fallSamples)
    if (fall) {
      fall.points.visible = false
      this.root.add(fall.points)
      this.fall = fall
    }

    const capGeometry = new THREE.SphereGeometry(0.5, coarse ? 5 : 6, 3)
    this.snowMaterial = new THREE.MeshStandardMaterial({
      color: 0xdceaf2,
      roughness: 0.94,
      metalness: 0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    this.snowMaterial.name = 'season-tree-snow'
    this.snowMaterial.userData.seasonTreeEffect = true
    this.snow = new THREE.InstancedMesh(capGeometry, this.snowMaterial, snowSamples.length)
    this.snow.name = 'season-tree-snow'
    this.snow.userData.seasonTreeEffect = true
    this.snow.visible = false
    this.snow.castShadow = false
    this.snow.receiveShadow = false
    const snowMatrix = new THREE.Matrix4()
    const snowScale = new THREE.Vector3()
    const snowRotation = new THREE.Quaternion()
    for (let i = 0; i < snowSamples.length; i++) {
      const sample = snowSamples[i]
      const size = Math.max(0.13, Math.min(0.9, sample.radius * 0.12))
      snowMatrix.compose(
        sample.top.clone().addScaledVector(new THREE.Vector3(0, 1, 0), -size * 0.12),
        snowRotation,
        snowScale.set(size, size * 0.38, size),
      )
      this.snow.setMatrixAt(i, snowMatrix)
    }
    this.snow.instanceMatrix.needsUpdate = true
    this.snow.computeBoundingSphere()
    this.root.add(this.snow)
    this.root.visible = false
    scene.add(this.root)
  }

  private addSamples(object: THREE.Mesh, evergreen: boolean, samples: TreeSample[]): void {
    const geometry = object.geometry
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const bounds = geometry.boundingBox
    if (!bounds) return
    const localCenter = bounds.getCenter(new THREE.Vector3())
    const localTop = new THREE.Vector3(localCenter.x, bounds.max.y, localCenter.z)
    const matrix = new THREE.Matrix4()
    const world = new THREE.Matrix4()
    const center = new THREE.Vector3()
    const top = new THREE.Vector3()
    const axisX = new THREE.Vector3()
    const axisZ = new THREE.Vector3()
    const count = object instanceof THREE.InstancedMesh ? object.count : 1
    for (let i = 0; i < count; i++) {
      if (object instanceof THREE.InstancedMesh) object.getMatrixAt(i, matrix)
      else matrix.identity()
      world.multiplyMatrices(object.matrixWorld, matrix)
      center.copy(localCenter).applyMatrix4(world)
      top.copy(localTop).applyMatrix4(world)
      axisX.setFromMatrixColumn(world, 0)
      axisZ.setFromMatrixColumn(world, 2)
      const radius = Math.max(0.25, Math.min(8, Math.max(axisX.length(), axisZ.length()) * Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z) * 0.5))
      samples.push({ center: center.clone(), top: top.clone(), radius, evergreen })
    }
  }

  private makeFallField(samples: TreeSample[]): FallField | undefined {
    if (!samples.length) return undefined
    const count = samples.length
    const positions = new Float32Array(count * 3)
    const base = new Float32Array(count * 3)
    const phases = new Float32Array(count)
    const speeds = new Float32Array(count)
    const colors = new Float32Array(count * 3)
    const target = new Float32Array(count * 3)
    const current = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const sample = samples[i]
      const phase = hashText(`fall:${i}:${sample.center.x.toFixed(2)}:${sample.center.z.toFixed(2)}`) * Math.PI * 2
      const angle = phase * 1.7
      const spread = Math.min(0.95, 0.18 + sample.radius * 0.06)
      const x = sample.center.x + Math.cos(angle) * spread
      const y = sample.center.y + 0.16 * sample.radius + (hashText(`y:${i}`) - 0.5) * Math.min(1.4, sample.radius * 0.22)
      const z = sample.center.z + Math.sin(angle) * spread
      const k = i * 3
      positions[k] = base[k] = x
      positions[k + 1] = base[k + 1] = y
      positions[k + 2] = base[k + 2] = z
      phases[i] = phase
      speeds[i] = 0.11 + hashText(`speed:${i}`) * 0.09
      const c = i % 5 === 0 ? new THREE.Color(0xf0bbc5) : new THREE.Color(0xe7a9b4)
      colors[k] = current[k] = target[k] = c.r
      colors[k + 1] = current[k + 1] = target[k + 1] = c.g
      colors[k + 2] = current[k + 2] = target[k + 2] = c.b
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    geometry.computeBoundingSphere()
    const material = new THREE.PointsMaterial({
      color: 0xffffff,
      size: this.coarse ? 0.075 : 0.1,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      vertexColors: true,
    })
    material.name = 'season-tree-petals-leaves'
    material.userData.seasonTreeEffect = true
    const points = new THREE.Points(geometry, material)
    points.name = 'season-tree-fall'
    points.userData.seasonTreeEffect = true
    points.frustumCulled = true
    return { points, positions: geometry.getAttribute('position') as THREE.BufferAttribute, base, phases, speeds, colors, target, current }
  }

  private updateMeshTargets(season: TreeSeason): void {
    for (const control of this.meshControls) control.target.copy(seasonalColor(control.base, season, control.evergreen, control.variant))
    for (const control of this.instanceControls) {
      const normalizedBase = new THREE.Color()
      // Instance colors remain ratios over the cloned material's original
      // albedo. This preserves the exact summer values and avoids touching the
      // shared source material or its shader hooks.
      for (let i = 0; i < control.variants.length; i++) {
        const k = i * 3
        if (season === 'summer') {
          control.target[k] = control.base[k]
          control.target[k + 1] = control.base[k + 1]
          control.target[k + 2] = control.base[k + 2]
          continue
        }
        normalizedBase.setRGB(
          control.base[k] * control.materialColor.r,
          control.base[k + 1] * control.materialColor.g,
          control.base[k + 2] * control.materialColor.b,
        )
        const color = seasonalColor(normalizedBase, season, control.evergreen, control.variants[i])
        control.target[k] = control.materialColor.r > 1e-4 ? color.r / control.materialColor.r : control.base[k]
        control.target[k + 1] = control.materialColor.g > 1e-4 ? color.g / control.materialColor.g : control.base[k + 1]
        control.target[k + 2] = control.materialColor.b > 1e-4 ? color.b / control.materialColor.b : control.base[k + 2]
      }
    }
    this.updateFallTargets(season)
  }

  private updateFallTargets(season: TreeSeason): void {
    if (!this.fall) return
    const target = this.fall.target
    for (let i = 0; i < this.fall.phases.length; i++) {
      const k = i * 3
      let color: THREE.Color
      if (season === 'autumn') {
        color = this.scratchColor.setHex(AUTUMN[i % AUTUMN.length])
      } else if (season === 'spring') {
        color = this.scratchColor.setHex(i % 4 === 0 ? 0xf3c1ca : 0xe8aeb9)
      } else if (season === 'winter') {
        color = this.scratchColor.setHex(0xc4d2d7)
      } else {
        color = this.scratchColor.setHex(0xb8d79f)
      }
      target[k] = color.r
      target[k + 1] = color.g
      target[k + 2] = color.b
    }
  }

  private applyColors(alpha: number): void {
    const target = this.currentSeason === 'summer' ? 0 : this.currentSeason === 'spring' ? .8 : 1
    this.fade.value += (target - this.fade.value) * alpha
    for (const control of this.meshControls) {
      control.current.lerp(control.target, alpha)
      control.material.color?.copy(control.current)
    }
    for (const control of this.instanceControls) {
      for (let i = 0; i < control.variants.length; i++) {
        const k = i * 3
        control.current[k] += (control.target[k] - control.current[k]) * alpha
        control.current[k + 1] += (control.target[k + 1] - control.current[k + 1]) * alpha
        control.current[k + 2] += (control.target[k + 2] - control.current[k + 2]) * alpha
      }
      control.mesh.instanceColor!.needsUpdate = true
    }
    if (this.fall) {
      for (let i = 0; i < this.fall.phases.length * 3; i++) this.fall.current[i] += (this.fall.target[i] - this.fall.current[i]) * alpha
      this.fall.colors.set(this.fall.current)
      ;(this.fall.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true
    }
  }

  update(dt: number, camera: THREE.PerspectiveCamera, season: TreeSeason, snow: number, inside: boolean): void {
    const safeDt = Math.max(0, Math.min(0.05, Number.isFinite(dt) ? dt : 0))
    if (season !== this.currentSeason) {
      this.currentSeason = season
      this.blending = 1
      this.updateMeshTargets(season)
    }
    // The constructor's summer targets are already the original colors. A zero
    // dt call is treated as an explicit immediate state request for deterministic
    // mode changes and tests; normal frames blend over roughly 0.42 seconds.
    if (this.blending > 0) {
      const alpha = transitionAmount(dt, this.reduced)
      this.blending *= 1 - alpha
      if (this.blending < .002) this.blending = 0
      this.applyColors(this.blending ? alpha : 1)
    }

    this.targetSnow = clamp01(Number.isFinite(snow) ? snow : 0)
    if (this.targetSnow <= 0) this.currentSnow = 0
    else this.currentSnow += (this.targetSnow - this.currentSnow) * transitionAmount(dt, this.reduced)
    const cameraDistanceSq = camera.position.distanceToSquared(this.effectCenter)
    const effectNear = !this.coarse || cameraDistanceSq <= 260 * 260
    const outdoor = !inside && effectNear
    const fallActive = outdoor && (season === 'spring' || season === 'autumn')
    if (this.fall) {
      this.fall.points.visible = fallActive
      const material = this.fall.points.material as THREE.PointsMaterial
      material.opacity = fallActive ? (season === 'spring' ? 0.72 : 0.62) : 0
      if (fallActive && !this.reduced) {
        this.elapsed += safeDt
        for (let i = 0; i < this.fall.phases.length; i++) {
          const k = i * 3
          const t = this.elapsed * this.fall.speeds[i] + this.fall.phases[i]
          this.fall.positions.setXYZ(
            i,
            this.fall.base[k] + Math.sin(t * 5.7) * 0.55,
            this.fall.base[k + 1] + 0.5 - (t % 1) * 3.8,
            this.fall.base[k + 2] + Math.cos(t * 4.3) * 0.35,
          )
        }
        this.fall.positions.needsUpdate = true
      }
    }
    if (this.snow) {
      this.snow.visible = outdoor && this.targetSnow > 0.001
      if (this.snowMaterial) {
        this.snowMaterial.opacity = this.snow.visible ? this.currentSnow * 0.9 : 0
        this.snowMaterial.needsUpdate = false
      }
    }
    this.root.visible = outdoor && (!!this.fall || !!this.snow)
  }
}
