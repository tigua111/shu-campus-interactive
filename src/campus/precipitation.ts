import { RoofMap } from './roofMap'
import * as THREE from 'three'

const MAX_DT = 0.1
const HIDDEN_Y = -10000
const TAU = Math.PI * 2

/** A compact, camera-local precipitation layer for the mobile campus renderer. */
export class Precipitation {
  private readonly root: THREE.Group
  private readonly rain: THREE.LineSegments
  private readonly snow: THREE.Points
  private readonly rainPosition: THREE.BufferAttribute
  private readonly snowPosition: THREE.BufferAttribute
  private readonly rainStates: RainState[]
  private readonly snowStates: SnowState[]
  private readonly snowMaterial: THREE.ShaderMaterial
  readonly cover: RoofMap
  private elapsed = 0

  constructor(scene: THREE.Scene, coarse: boolean, reduced: boolean) {
    scene.updateMatrixWorld(true)
    this.cover = new RoofMap(scene)

    const rainCount = reduced ? 380 : coarse ? 1200 : 2150
    const snowCount = reduced ? 230 : coarse ? 730 : 1350
    this.rainStates = makeRainStates(rainCount, reduced ? 17 : 7)
    this.snowStates = makeSnowStates(snowCount, reduced ? 29 : 19)

    const rainPositions = new Float32Array(rainCount * 2 * 3)
    this.rainPosition = new THREE.BufferAttribute(rainPositions, 3)
    const rainGeometry = new THREE.BufferGeometry()
    rainGeometry.setAttribute('position', this.rainPosition)
    rainGeometry.setDrawRange(0, 0)
    const rainMaterial = new THREE.LineBasicMaterial({
      color: 0x9fc8e7,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      fog: true,
      toneMapped: false,
    })
    this.rain = new THREE.LineSegments(rainGeometry, rainMaterial)
    this.rain.name = 'campus-rain'
    this.rain.frustumCulled = false
    this.rain.visible = false
    this.rain.raycast = () => {}

    const snowPositions = new Float32Array(snowCount * 3)
    const snowSizes = new Float32Array(snowCount)
    const snowPhases = new Float32Array(snowCount)
    for (let i = 0; i < snowCount; i++) {
      const state = this.snowStates[i]
      snowPositions[i * 3] = state.x
      snowPositions[i * 3 + 1] = state.y
      snowPositions[i * 3 + 2] = state.z
      snowSizes[i] = state.size
      snowPhases[i] = state.phase
    }
    this.snowPosition = new THREE.BufferAttribute(snowPositions, 3)
    const snowGeometry = new THREE.BufferGeometry()
    snowGeometry.setAttribute('position', this.snowPosition)
    snowGeometry.setAttribute('flakeSize', new THREE.Float32BufferAttribute(snowSizes, 1))
    snowGeometry.setAttribute('phase', new THREE.Float32BufferAttribute(snowPhases, 1))
    this.snowMaterial = makeSnowMaterial()
    this.snow = new THREE.Points(snowGeometry, this.snowMaterial)
    this.snow.name = 'campus-snow'
    this.snow.frustumCulled = false
    this.snow.visible = false
    this.snow.raycast = () => {}

    this.root = new THREE.Group()
    this.root.name = 'campus-precipitation'
    this.root.frustumCulled = false
    this.root.visible = false
    this.root.raycast = () => {}
    this.root.add(this.rain, this.snow)
    scene.add(this.root)
  }

  /**
   * Update once per rendered frame. `inside` is the authoritative special-scene
   * switch; ordinary roofs, arcades and openings are additionally filtered by
   * the static cover grid built in the constructor.
   */
  update(
    dt: number,
    camera: THREE.PerspectiveCamera,
    rain: number,
    snow: number,
    storm: number,
    inside: boolean,
  ): void {
    const rainAmount = clamp01(rain)
    const snowAmount = clamp01(snow)
    const stormAmount = clamp01(storm)
    if (inside || (rainAmount <= 0 && snowAmount <= 0)) {
      this.root.visible = false
      this.rain.visible = false
      this.snow.visible = false
      return
    }

    const step = Math.min(MAX_DT, Math.max(0, finiteOrZero(dt)))
    this.elapsed += step
    // Keep individual flakes fixed in the world as the player moves. A teleport
    // instead recentres the whole field without large jumps or wrap loops.
    const prev = this.root.position, eye = camera.position
    const walking = this.root.visible && eye.distanceToSquared(prev) < 16
    const dx = walking ? eye.x - prev.x : 0, dy = walking ? eye.y - prev.y : 0, dz = walking ? eye.z - prev.z : 0
    prev.copy(eye)
    this.snowMaterial.uniforms.time.value = this.elapsed
    this.snowMaterial.uniforms.intensity.value = snowAmount

    const windX = 0.35 + stormAmount * 6.4
    const windZ = -0.14 + stormAmount * 3.2
    const fallSpeed = 11.5 + rainAmount * 7.5 + stormAmount * 6
    const streakTime = 0.020 + rainAmount * 0.014 + stormAmount * 0.006
    const rainTop = 17.5
    const rainBottom = -3.2
    const snowTop = 16.5
    const snowBottom = -3.5
    let visibleRain = 0
    let visibleSnow = 0

    if (rainAmount > 0) {
      const out = this.rainPosition.array as Float32Array
      for (let i = 0; i < this.rainStates.length; i++) {
        const state = this.rainStates[i]
        state.x += windX * step - dx
        state.z += windZ * step - dz
        state.y -= fallSpeed * step + dy
        wrapHorizontal(state, 15)
        if (state.y > rainTop) state.y -= rainTop - rainBottom
        while (state.y < rainBottom) state.y += rainTop - rainBottom

        const worldX = this.root.position.x + state.x
        const worldY = this.root.position.y + state.y
        const worldZ = this.root.position.z + state.z
        const covered = this.cover.covered(worldX, worldZ, worldY)
        const base = i * 6
        if (covered) {
          out[base] = state.x
          out[base + 1] = HIDDEN_Y
          out[base + 2] = state.z
          out[base + 3] = state.x
          out[base + 4] = HIDDEN_Y
          out[base + 5] = state.z
          continue
        }
        const endX = state.x - windX * streakTime
        const endY = state.y + fallSpeed * streakTime
        const endZ = state.z - windZ * streakTime
        out[base] = state.x
        out[base + 1] = state.y
        out[base + 2] = state.z
        out[base + 3] = endX
        out[base + 4] = endY
        out[base + 5] = endZ
        visibleRain++
      }
      this.rainPosition.needsUpdate = true
      this.rain.geometry.setDrawRange(0, this.rainStates.length * 2)
      ;(this.rain.material as THREE.LineBasicMaterial).opacity = 0.43 * rainAmount + stormAmount * 0.035
    }

    if (snowAmount > 0) {
      const out = this.snowPosition.array as Float32Array
      const snowSpeed = 1.15 + snowAmount * 1.25 + stormAmount * 0.35
      for (let i = 0; i < this.snowStates.length; i++) {
        const state = this.snowStates[i]
        state.x += (0.18 + stormAmount * 1.15) * step - dx
        state.z += (0.08 + stormAmount * 0.7) * step - dz
        state.y -= snowSpeed * step + dy
        state.x += Math.sin(this.elapsed * (0.7 + state.phase * 0.03) + state.phase) * step * 0.18
        state.z += Math.cos(this.elapsed * (0.55 + state.phase * 0.02) + state.phase) * step * 0.14
        wrapHorizontal(state, 15)
        if (state.y > snowTop) state.y -= snowTop - snowBottom
        while (state.y < snowBottom) state.y += snowTop - snowBottom

        const worldX = this.root.position.x + state.x
        const worldY = this.root.position.y + state.y
        const worldZ = this.root.position.z + state.z
        const covered = this.cover.covered(worldX, worldZ, worldY)
        const base = i * 3
        out[base] = state.x
        out[base + 1] = covered ? HIDDEN_Y : state.y
        out[base + 2] = state.z
        if (!covered) visibleSnow++
      }
      this.snowPosition.needsUpdate = true
    }

    this.rain.visible = rainAmount > 0 && visibleRain > 0
    this.snow.visible = snowAmount > 0 && visibleSnow > 0
    this.root.visible = this.rain.visible || this.snow.visible
  }
}

interface RainState {
  x: number
  y: number
  z: number
  phase: number
}

interface SnowState {
  x: number
  y: number
  z: number
  size: number
  phase: number
}

function makeRainStates(count: number, seed: number): RainState[] {
  const random = seeded(seed)
  const states: RainState[] = []
  for (let i = 0; i < count; i++) {
    states.push({
      x: (random() * 2 - 1) * 15,
      y: -3.2 + random() * 20.7,
      z: (random() * 2 - 1) * 15,
      phase: random() * TAU,
    })
  }
  return states
}

function makeSnowStates(count: number, seed: number): SnowState[] {
  const random = seeded(seed)
  const states: SnowState[] = []
  for (let i = 0; i < count; i++) {
    states.push({
      x: (random() * 2 - 1) * 15,
      y: -3.5 + random() * 20,
      z: (random() * 2 - 1) * 15,
      size: 0.07 + random() * 0.095,
      phase: random() * TAU,
    })
  }
  return states
}

function seeded(initial: number): () => number {
  let state = initial >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function wrapHorizontal(state: { x: number; z: number }, radius: number): void {
  const span = radius * 2
  if (state.x > radius) state.x -= span
  else if (state.x < -radius) state.x += span
  if (state.z > radius) state.z -= span
  else if (state.z < -radius) state.z += span
}

function clamp01(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function makeSnowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'Campus snow flakes',
    transparent: true,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms: {
      time: { value: 0 },
      intensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      attribute float flakeSize;
      attribute float phase;
      uniform float time;
      varying float flakeAlpha;
      void main() {
        vec3 p = position;
        float sway = sin(time * (0.55 + phase * 0.015) + phase) * 0.055;
        p.x += sway;
        p.z += cos(time * (0.43 + phase * 0.011) + phase) * 0.045;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = clamp(flakeSize * (210.0 / max(1.0, -mvPosition.z)), 1.3, 6.0);
        flakeAlpha = 0.72 + 0.28 * sin(phase + time * 0.9);
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      uniform float intensity;
      varying float flakeAlpha;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float edge = 1. - smoothstep(0.10, 0.5, length(q));
        if (edge <= 0.01) discard;
        gl_FragColor = vec4(0.88, 0.95, 1.0, edge * flakeAlpha * intensity);
        #include <logdepthbuf_fragment>
        #include <fog_fragment>
      }
    `,
  })
}
