import * as THREE from 'three'
import { shopLocal } from './shopWalk'

const REFLECTION_WIDTH = 192
const REFLECTION_HEIGHT = 128
const REFLECTION_INTERVAL = 1 / 15
const REFLECTION_FAR = 12
const MIN_PATCH_AREA = 0.35
const PLANAR_TOLERANCE = 0.045
const FACING_COS = 0.16
const CLIP_BIAS = 0.003
const REFLECTION_OPACITY = 0.135

type Vec3Tuple = [number, number, number]

type ReflectionStats = {
  enabled: boolean
  calls: number
  renders: number
  disabledCalls: number
  throttledCalls: number
  candidates: number
  visibleCandidates: number
  activeSurfaces: number
  reflectionWidth: number
  reflectionHeight: number
  maxDistance: number
  lastDt: number
  cameraPosition: Vec3Tuple
  cameraLookAt: Vec3Tuple
  reflectionCameraPosition: Vec3Tuple
  reflectionCameraLookAt: Vec3Tuple
  lastSurface: string
  logDepthSafe: boolean
}

type TriangleGroup = {
  indices: number[]
  normal: THREE.Vector3
  center: THREE.Vector3
  area: number
  radius: number
}

type GlassSurface = {
  id: string
  source: THREE.Mesh
  geometry: THREE.BufferGeometry
  localCenter: THREE.Vector3
  localNormal: THREE.Vector3
  localRadius: number
  center: THREE.Vector3
  normal: THREE.Vector3
  radius: number
  plane: THREE.Plane
  slot?: RenderSlot
}

type RenderSlot = {
  target?: THREE.WebGLRenderTarget
  material: THREE.ShaderMaterial
  overlay?: THREE.Mesh
  surface?: GlassSurface
  ready: boolean
}

type RendererState = {
  target: THREE.WebGLRenderTarget | null
  autoClear: boolean
  shadowAutoUpdate?: boolean
  xrEnabled?: boolean
  viewport?: THREE.Vector4
  scissor?: THREE.Vector4
  scissorTest?: boolean
}

const vertexShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform mat4 textureMatrix;
  varying vec4 reflectionUv;
  void main() {
    #include <begin_vertex>
    vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
    reflectionUv = textureMatrix * worldPosition;
    #include <project_vertex>
    #include <logdepthbuf_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform sampler2D tDiffuse;
  uniform float opacity;
  varying vec4 reflectionUv;
  void main() {
    if (reflectionUv.w <= 0.0) discard;
    vec2 uv = reflectionUv.xy / reflectionUv.w;
    if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) discard;
    vec4 reflected = texture2D(tDiffuse, uv);
    float edge = smoothstep(0.0, 0.12, min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y)));
    float amount = opacity * edge;
    // Additive, low-strength light preserves the authored pane/interior and
    // cannot turn transparent glass black when the reflected world is empty.
    gl_FragColor = vec4(reflected.rgb * amount, 1.0);
    #include <logdepthbuf_fragment>
  }
`

function tuple(v: THREE.Vector3): Vec3Tuple {
  return [v.x, v.y, v.z]
}

function materialLooksLikeGlass(material: THREE.Material, mesh: THREE.Mesh): boolean {
  if (material.userData.planarGlass === false || mesh.userData.planarGlass === false) return false
  return material.userData.planarGlass === true ||
    mesh.userData.planarGlass === true ||
    mesh.name === 'STUDIO/i_food/26'
}

function hasCurvedIdentity(mesh: THREE.Mesh): boolean {
  const context = `${mesh.name} ${mesh.userData.kind ?? ''} ${mesh.userData.part ?? ''}`.toLowerCase()
  return /cylinder|sphere|capsule|torus|roundtable|round-table|circular|圓桌|圓柱|曲面/.test(context)
}

function sourceMaterials(mesh: THREE.Mesh): THREE.Material[] {
  const raw = mesh.material
  return Array.isArray(raw) ? raw : [raw]
}

function localTriangleIndices(geometry: THREE.BufferGeometry): number[] {
  const position = geometry.getAttribute('position')
  const index = geometry.getIndex()
  const result: number[] = []
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) result.push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
  } else {
    for (let i = 0; i + 2 < position.count; i += 3) result.push(i, i + 1, i + 2)
  }
  return result
}

function collectPlanarGroups(mesh: THREE.Mesh): TriangleGroup[] {
  const geometry = mesh.geometry
  const position = geometry.getAttribute('position')
  if (!position || position.count < 3) return []
  const triangleIndices = localTriangleIndices(geometry)
  const p0 = new THREE.Vector3()
  const p1 = new THREE.Vector3()
  const p2 = new THREE.Vector3()
  const edgeA = new THREE.Vector3()
  const edgeB = new THREE.Vector3()
  const worldNormal = new THREE.Vector3()
  const worldCenter = new THREE.Vector3()
  const groups: TriangleGroup[] = []
  for (let i = 0; i < triangleIndices.length; i += 3) {
    p0.fromBufferAttribute(position, triangleIndices[i]).applyMatrix4(mesh.matrixWorld)
    p1.fromBufferAttribute(position, triangleIndices[i + 1]).applyMatrix4(mesh.matrixWorld)
    p2.fromBufferAttribute(position, triangleIndices[i + 2]).applyMatrix4(mesh.matrixWorld)
    edgeA.subVectors(p1, p0)
    edgeB.subVectors(p2, p0)
    worldNormal.crossVectors(edgeA, edgeB)
    const doubleArea = worldNormal.length()
    if (doubleArea < 1e-5) continue
    worldNormal.multiplyScalar(1 / doubleArea)
    worldCenter.copy(p0).add(p1).add(p2).multiplyScalar(1 / 3)
    const area = doubleArea * 0.5
    let group: TriangleGroup | undefined
    for (const candidate of groups) {
      if (candidate.normal.dot(worldNormal) < 0.9995) continue
      const distance = Math.abs(candidate.normal.dot(worldCenter.clone().sub(candidate.center)))
      if (distance <= PLANAR_TOLERANCE) {
        group = candidate
        break
      }
    }
    if (!group) {
      group = { indices: [], normal: worldNormal.clone(), center: worldCenter.clone(), area: 0, radius: 0 }
      groups.push(group)
    }
    group.indices.push(triangleIndices[i], triangleIndices[i + 1], triangleIndices[i + 2])
    const oldArea = group.area
    group.area += area
    if (oldArea > 0) group.center.lerp(worldCenter, area / group.area)
    else group.center.copy(worldCenter)
    group.radius = Math.max(group.radius, group.center.distanceTo(p0), group.center.distanceTo(p1), group.center.distanceTo(p2))
  }
  return groups
    .filter(group => group.area >= MIN_PATCH_AREA)
    .sort((a, b) => b.area - a.area)
}

function geometryForGroup(source: THREE.BufferGeometry, group: TriangleGroup): THREE.BufferGeometry {
  const geometry = source.clone()
  geometry.setIndex(group.indices)
  geometry.clearGroups()
  return geometry
}

function makeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'PlanarGlassReflection',
    uniforms: {
      tDiffuse: { value: null as THREE.Texture | null },
      textureMatrix: { value: new THREE.Matrix4() },
      opacity: { value: REFLECTION_OPACITY },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  })
}

function makeSurfaceId(mesh: THREE.Mesh, index: number): string {
  return `${mesh.name || mesh.uuid}:plane-${index}`
}

export class PlanarGlass {
  private readonly reflectionCamera = new THREE.PerspectiveCamera()
  private readonly reflectionPlane = new THREE.Plane()
  private readonly clipPlane = new THREE.Vector4()
  private readonly clipQ = new THREE.Vector4()
  private readonly textureMatrix = new THREE.Matrix4()
  private readonly worldPosition = new THREE.Vector3()
  private readonly worldLookAt = new THREE.Vector3()
  private readonly worldDirection = new THREE.Vector3()
  private readonly cameraUp = new THREE.Vector3()
  private readonly reflectedPosition = new THREE.Vector3()
  private readonly reflectedLookAt = new THREE.Vector3()
  private readonly reflectedUp = new THREE.Vector3()
  private readonly frustum = new THREE.Frustum()
  private readonly frustumMatrix = new THREE.Matrix4()
  private readonly cameraQuaternion = new THREE.Quaternion()
  private readonly surfaces: GlassSurface[] = []
  private readonly slots: RenderSlot[] = [{ material: makeMaterial(), ready: false }]
  private scanPending = true
  private timeSinceReflection = REFLECTION_INTERVAL
  private lastReflectionPosition = new THREE.Vector3()
  private lastReflectionLookAt = new THREE.Vector3()
  private state: ReflectionStats = {
    enabled: false,
    calls: 0,
    renders: 0,
    disabledCalls: 0,
    throttledCalls: 0,
    candidates: 0,
    visibleCandidates: 0,
    activeSurfaces: 0,
    reflectionWidth: REFLECTION_WIDTH,
    reflectionHeight: REFLECTION_HEIGHT,
    maxDistance: REFLECTION_FAR,
    lastDt: 0,
    cameraPosition: [0, 0, 0],
    cameraLookAt: [0, 0, -1],
    reflectionCameraPosition: [0, 0, 0],
    reflectionCameraLookAt: [0, 0, -1],
    lastSurface: '',
    logDepthSafe: true,
  }

  constructor(private readonly scene: THREE.Scene) {}

  get stats(): Readonly<ReflectionStats> {
    return {
      ...this.state,
      cameraPosition: [...this.state.cameraPosition] as Vec3Tuple,
      cameraLookAt: [...this.state.cameraLookAt] as Vec3Tuple,
      reflectionCameraPosition: [...this.state.reflectionCameraPosition] as Vec3Tuple,
      reflectionCameraLookAt: [...this.state.reflectionCameraLookAt] as Vec3Tuple,
    }
  }

  update(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, dt: number, enabled: boolean): void {
    this.state.calls++
    this.state.lastDt = Number.isFinite(dt) ? Math.max(0, dt) : 0
    this.state.enabled = enabled
    if (!enabled) {
      this.state.disabledCalls++
      this.state.activeSurfaces = this.state.visibleCandidates = 0
      this.hideOverlays()
      return
    }

    this.timeSinceReflection += this.state.lastDt
    camera.updateMatrixWorld()
    this.worldPosition.setFromMatrixPosition(camera.matrixWorld)
    camera.getWorldDirection(this.worldDirection)
    this.worldLookAt.copy(this.worldPosition).addScaledVector(this.worldDirection, Math.min(camera.far, 100))
    this.state.cameraPosition = tuple(this.worldPosition)
    this.state.cameraLookAt = tuple(this.worldLookAt)
    if (this.scanPending) this.scan()

    this.frustum.setFromProjectionMatrix(this.frustumMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const visible = this.surfaces
      .map(surface => this.updateSurfaceTransform(surface))
      .filter(surface => this.isVisible(surface, camera))
      .sort((a, b) => this.surfaceScore(a) - this.surfaceScore(b))
    this.state.visibleCandidates = visible.length
    this.attachVisibleSurfaces(visible.slice(0, 1))
    this.state.activeSurfaces = this.slots.filter(slot => slot.surface && visible.includes(slot.surface)).length

    const renderable = this.slots.filter(slot => slot.surface && visible.includes(slot.surface))
    if (!renderable.length) {
      this.hideOverlays()
      return
    }
    const slot = renderable[0]
    if (slot.ready && this.timeSinceReflection < REFLECTION_INTERVAL) {
      this.state.throttledCalls++
      return
    }
    if (!slot.surface) return
    this.renderReflection(renderer, camera, slot, slot.surface)
    this.state.renders++
    this.timeSinceReflection = 0
    this.state.lastSurface = slot.surface.id
    this.state.reflectionCameraPosition = tuple(this.lastReflectionPosition)
    this.state.reflectionCameraLookAt = tuple(this.lastReflectionLookAt)
  }

  private scan(): void {
    this.scanPending = false
    this.surfaces.length = 0
    for (const slot of this.slots) {
      slot.surface = undefined
      slot.ready = false
      if (slot.overlay) slot.overlay.visible = false
    }
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh) || object.userData.planarGlassProxy === true) return
      if (object instanceof THREE.InstancedMesh || hasCurvedIdentity(object)) return
      const materials = sourceMaterials(object)
      if (!materials.length || !materials.some(material => materialLooksLikeGlass(material, object))) return
      object.updateWorldMatrix(true, false)
      const groups = collectPlanarGroups(object)
      for (let i = 0; i < groups.length; i++) {
        const group = groups[i]
        if (object.name === 'STUDIO/i_food/26') {
          // This source also carries the refrigerated case and small shelf covers.
          const {v} = shopLocal(group.center.x, group.center.z)
          if (Math.abs(group.normal.y) > .08 || v < -2 || group.area < 4) continue
        }
        const localGeometry = geometryForGroup(object.geometry, group)
        const localCenter = object.worldToLocal(group.center.clone())
        const localNormal = group.normal.clone().transformDirection(object.matrixWorld.clone().invert()).normalize()
        const surface: GlassSurface = {
          id: makeSurfaceId(object, i),
          source: object,
          geometry: localGeometry,
          localCenter,
          localNormal,
          localRadius: group.radius,
          center: group.center.clone(),
          normal: group.normal.clone(),
          radius: group.radius,
          plane: new THREE.Plane().setFromNormalAndCoplanarPoint(group.normal, group.center),
        }
        this.surfaces.push(surface)
      }
    })
    this.state.candidates = this.surfaces.length
  }

  private updateSurfaceTransform(surface: GlassSurface): GlassSurface {
    surface.source.updateMatrixWorld(true)
    surface.center.copy(surface.localCenter).applyMatrix4(surface.source.matrixWorld)
    surface.normal.copy(surface.localNormal).transformDirection(surface.source.matrixWorld).normalize()
    const scale = new THREE.Vector3().setFromMatrixScale(surface.source.matrixWorld)
    surface.radius = surface.localRadius * Math.max(scale.x, scale.y, scale.z)
    surface.plane.setFromNormalAndCoplanarPoint(surface.normal, surface.center)
    if (surface.slot?.overlay) {
      surface.slot.overlay.matrix.copy(surface.source.matrixWorld)
      surface.slot.overlay.matrixWorld.copy(surface.source.matrixWorld)
      surface.slot.overlay.matrixWorldNeedsUpdate = false
    }
    return surface
  }

  private isVisible(surface: GlassSurface, camera: THREE.PerspectiveCamera): boolean {
    if (!surface.source.visible || !this.isVisibleInParentChain(surface.source)) return false
    if (surface.source.name === 'STUDIO/i_food/26') {
      // Reject the upper deck, the wall behind the shop and distant passers-by.
      if (Math.abs(this.worldPosition.y - surface.center.y) > 3.1) return false
      const {u,v} = shopLocal(this.worldPosition.x, this.worldPosition.z)
      if (u < -1 || u > 23 || v < -1.6 || v > 10.5) return false
    }
    const toCamera = this.worldPosition.clone().sub(surface.center)
    const distance = toCamera.length()
    if (distance > REFLECTION_FAR || distance < camera.near) return false
    if (Math.abs(surface.normal.dot(toCamera.normalize())) < FACING_COS) return false
    return this.frustum.intersectsSphere(new THREE.Sphere(surface.center, Math.max(surface.radius, 0.25)))
  }

  private isVisibleInParentChain(object: THREE.Object3D): boolean {
    let node: THREE.Object3D | null = object.parent
    while (node && node !== this.scene) {
      if (!node.visible) return false
      node = node.parent
    }
    return true
  }

  private surfaceScore(surface: GlassSurface): number {
    return this.worldPosition.distanceTo(surface.center) - Math.min(surface.radius, 20) * 0.08
  }

  private attachVisibleSurfaces(visible: GlassSurface[]): void {
    const selected = new Set(visible)
    for (const slot of this.slots) {
      if (slot.surface && !selected.has(slot.surface)) {
        slot.surface.slot = undefined
        slot.surface = undefined
        slot.ready = false
        if (slot.overlay) slot.overlay.visible = false
      }
    }
    for (const surface of visible) {
      if (surface.slot) {
        surface.slot.overlay!.visible = surface.slot.ready
        continue
      }
      const slot = this.slots.find(candidate => !candidate.surface) ?? this.slots.find(candidate => candidate.surface && !selected.has(candidate.surface))
      if (!slot) continue
      if (slot.surface) {
        slot.surface.slot = undefined
        slot.surface = undefined
      }
      this.attachSlot(slot, surface)
    }
  }

  private attachSlot(slot: RenderSlot, surface: GlassSurface): void {
    this.ensureTarget(slot)
    if (slot.overlay) {
      slot.overlay.geometry.dispose()
      slot.overlay.geometry = surface.geometry
      slot.overlay.visible = false
      slot.overlay.matrix.copy(surface.source.matrixWorld)
      slot.overlay.matrixWorld.copy(surface.source.matrixWorld)
    } else {
      const overlay = new THREE.Mesh(surface.geometry, slot.material)
      overlay.name = `planar-glass-reflection:${surface.id}`
      overlay.userData.planarGlassProxy = true
      overlay.frustumCulled = false
      overlay.raycast = () => {}
      slot.material.forceSinglePass = true
      overlay.matrixAutoUpdate = false
      overlay.matrix.copy(surface.source.matrixWorld)
      overlay.matrixWorld.copy(surface.source.matrixWorld)
      overlay.renderOrder = surface.source.renderOrder + 0.1
      overlay.visible = false
      this.scene.add(overlay)
      slot.overlay = overlay
    }
    slot.surface = surface
    surface.slot = slot
    slot.ready = false
  }

  private ensureTarget(slot: RenderSlot): void {
    if (slot.target) return
    slot.target = new THREE.WebGLRenderTarget(REFLECTION_WIDTH, REFLECTION_HEIGHT, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    })
    slot.target.texture.name = 'PlanarGlassReflection'
    slot.material.uniforms.tDiffuse.value = slot.target.texture
  }

  private hideOverlays(): void {
    for (const slot of this.slots) if (slot.overlay) slot.overlay.visible = false
  }

  private renderReflection(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    slot: RenderSlot,
    surface: GlassSurface,
  ): void {
    if (!slot.target || !slot.overlay) return
    this.setupReflectionCamera(camera, surface)
    const angle = Math.abs(this.reflectionPlane.normal.dot(this.worldDirection))
    // A clear shop window is mostly transmissive head-on; its reflection
    // strengthens at a grazing angle. The original pane remains untouched.
    slot.material.uniforms.opacity.value = .043 + (REFLECTION_OPACITY - .043) * (1 - Math.min(1, angle)) ** 3
    slot.material.uniforms.textureMatrix.value.copy(this.textureMatrix)
    const state = this.captureRendererState(renderer)
    slot.overlay.visible = false
    try {
      if (renderer.xr) renderer.xr.enabled = false
      if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false
      renderer.setRenderTarget(slot.target)
      if (!state.autoClear) renderer.clear()
      renderer.render(this.scene, this.reflectionCamera)
      slot.ready = true
    } finally {
      this.restoreRendererState(renderer, state)
      slot.overlay.visible = true
    }
  }

  private setupReflectionCamera(camera: THREE.PerspectiveCamera, surface: GlassSurface): void {
    this.reflectionPlane.copy(surface.plane)
    const cameraDistance = this.reflectionPlane.distanceToPoint(this.worldPosition)
    if (cameraDistance < 0) this.reflectionPlane.negate()
    this.reflectedPosition.copy(this.worldPosition).addScaledVector(this.reflectionPlane.normal, -2 * this.reflectionPlane.distanceToPoint(this.worldPosition))
    this.reflectedLookAt.copy(this.worldLookAt).addScaledVector(this.reflectionPlane.normal, -2 * this.reflectionPlane.distanceToPoint(this.worldLookAt))
    camera.getWorldQuaternion(this.cameraQuaternion)
    this.cameraUp.set(0, 1, 0).applyQuaternion(this.cameraQuaternion).normalize()
    this.reflectedUp.copy(this.cameraUp).reflect(this.reflectionPlane.normal).normalize()

    this.reflectionCamera.copy(camera, false)
    this.reflectionCamera.position.copy(this.reflectedPosition)
    this.reflectionCamera.up.copy(this.reflectedUp)
    this.reflectionCamera.far = Math.min(camera.far, REFLECTION_FAR)
    this.reflectionCamera.lookAt(this.reflectedLookAt)
    this.reflectionCamera.updateMatrixWorld(true)
    this.reflectionCamera.updateProjectionMatrix()
    this.reflectionCamera.projectionMatrixInverse.copy(this.reflectionCamera.projectionMatrix).invert()

    const cameraPlane = this.reflectionPlane.clone().applyMatrix4(this.reflectionCamera.matrixWorldInverse)
    this.clipPlane.set(cameraPlane.normal.x, cameraPlane.normal.y, cameraPlane.normal.z, cameraPlane.constant)
    const projection = this.reflectionCamera.projectionMatrix
    const elements = projection.elements
    this.clipQ.set(
      (Math.sign(this.clipPlane.x) + elements[8]) / elements[0],
      (Math.sign(this.clipPlane.y) + elements[9]) / elements[5],
      -1,
      (1 + elements[10]) / elements[14],
    )
    const denominator = this.clipPlane.dot(this.clipQ)
    if (Math.abs(denominator) > 1e-6 && Number.isFinite(denominator)) {
      this.clipPlane.multiplyScalar(2 / denominator)
      elements[2] = this.clipPlane.x
      elements[6] = this.clipPlane.y
      elements[10] = this.clipPlane.z + 1 - CLIP_BIAS
      elements[14] = this.clipPlane.w
      this.reflectionCamera.projectionMatrixInverse.copy(projection).invert()
    }

    this.textureMatrix.set(
      0.5, 0, 0, 0.5,
      0, 0.5, 0, 0.5,
      0, 0, 0.5, 0.5,
      0, 0, 0, 1,
    )
    this.textureMatrix.multiply(this.reflectionCamera.projectionMatrix)
    this.textureMatrix.multiply(this.reflectionCamera.matrixWorldInverse)
    this.lastReflectionPosition.copy(this.reflectionCamera.position)
    this.lastReflectionLookAt.copy(this.reflectedLookAt)
  }

  private captureRendererState(renderer: THREE.WebGLRenderer): RendererState {
    const state: RendererState = {
      target: typeof renderer.getRenderTarget === 'function' ? renderer.getRenderTarget() : null,
      autoClear: renderer.autoClear,
    }
    if (renderer.shadowMap) state.shadowAutoUpdate = renderer.shadowMap.autoUpdate
    if (renderer.xr) state.xrEnabled = renderer.xr.enabled
    if (typeof renderer.getViewport === 'function') {
      state.viewport = new THREE.Vector4()
      renderer.getViewport(state.viewport)
    }
    if (typeof renderer.getScissor === 'function') {
      state.scissor = new THREE.Vector4()
      renderer.getScissor(state.scissor)
    }
    if (typeof renderer.getScissorTest === 'function') state.scissorTest = renderer.getScissorTest()
    return state
  }

  private restoreRendererState(renderer: THREE.WebGLRenderer, state: RendererState): void {
    renderer.setRenderTarget(state.target)
    if (renderer.shadowMap && state.shadowAutoUpdate !== undefined) renderer.shadowMap.autoUpdate = state.shadowAutoUpdate
    if (renderer.xr && state.xrEnabled !== undefined) renderer.xr.enabled = state.xrEnabled
    if (state.viewport && typeof renderer.setViewport === 'function') renderer.setViewport(state.viewport)
    if (state.scissor && typeof renderer.setScissor === 'function') renderer.setScissor(state.scissor)
    if (state.scissorTest !== undefined && typeof renderer.setScissorTest === 'function') renderer.setScissorTest(state.scissorTest)
  }
}
