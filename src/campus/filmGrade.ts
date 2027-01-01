import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { renderSplit } from './depthSplit'
import { ActorMotion } from './actorMotion'
import { FrameHistory, jitterCycle, workingScale } from './frameHistory'
import { vertex, gather, diffuseGlow, resolve, finish } from './lensShaders'
import { SunMotes, underShopRoof } from './sunMotes'
import { PlanarGlass } from './planarGlass'

const target = () =>
  new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
    // Explicit linear sampling keeps history/glow from adding avoidable blockiness
    // when the mobile tour changes its independent render resolution.
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  })

/** All interactive cameras draw one continuous logarithmic depth range. Unlike
 * the split compatibility pass this preserves distant depth for reprojection.
 * Input and both history targets remain scene-linear, never display encoded. */
export class FilmGrade {
  private color = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  })
  private previous = target()
  private current = target()
  private fx = target()
  private glow = target()
  private actors = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    format: THREE.RGFormat,
    depthBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  })
  private tracking: ActorMotion | undefined
  private lastVP = new THREE.Matrix4()
  private history = new FrameHistory()
  private quad = new FullScreenQuad()
  private uniforms = {
    hdr: { value: this.color.texture },
    zTex: { value: this.color.depthTexture },
    fxTex: { value: this.fx.texture },
    glowTex: { value: this.glow.texture },
    historyTex: { value: this.previous.texture },
    motionTex: { value: null as THREE.Texture | null },
    sunDepth: { value: null as THREE.DepthTexture | null },
    shafts: { value: false },
    eyeToSun: { value: new THREE.Matrix4() },
    sunView: { value: new THREE.Vector3() },
    px: { value: new THREE.Vector2() },
    invFocal: { value: new THREE.Vector2() },
    jitter: { value: new THREE.Vector2() },
    reprojection: { value: new THREE.Matrix4() },
    logFar: { value: 1 },
    valid: { value: false },
    hasMotion: { value: false },
    phase: { value: 0 },
    shutter: { value: 0 },
    tour: { value: 0 },
    aerial: { value: 0 },
    lite: { value: false },
  }
  // WebGL validates even conditionally unused shadow samplers on draw. Compile
  // a no-shadow variant for interiors, low quality and missing depth textures.
  private passes = [gather, diffuseGlow, resolve, finish, diffuseGlow].map(
    (fragmentShader, i) =>
      new THREE.ShaderMaterial({
        name: ['Contact', 'Bloom', 'Temporal', 'Display', 'IndoorBloom'][i],
        defines: i === 4 ? { CAMPUS_INDOOR: 1 } : {},
        uniforms: this.uniforms,
        vertexShader: vertex,
        fragmentShader,
        depthWrite: false,
        depthTest: false,
        blending: THREE.NoBlending,
        toneMapped: i === 3,
      }),
  )
  private shadowAge = 0
  private checked = false
  private compact = false
  private motes?: SunMotes
  private glass?: PlanarGlass
  enclosed = false
  enabled: boolean
  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private coarse: boolean,
    private reduced: boolean,
    private sun: THREE.DirectionalLight,
  ) {
    this.enabled =
      !coarse && renderer.capabilities.logarithmicDepthBuffer &&
      (renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'))
    if (this.enabled && !coarse) this.tracking = new ActorMotion(scene)
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.checked = false
      this.reset()
    })
  }
  get stats() {
    return {
      hdr: this.enabled,
      frames: this.history.frames,
      velocity: this.uniforms.hasMotion.value,
      shutter: this.uniforms.shutter.value,
      lite: this.compact,
      shafts: this.uniforms.shafts.value,
      pollen: this.motes?.active ? this.motes.count : 0,
      glass: this.glass?.stats,
      internal: [this.color.width, this.color.height],
    }
  }
  reset() {
    this.history.reset()
  }
  resize(economy: boolean) {
    this.compact = economy
    this.uniforms.lite.value = economy
    const { width, height } = this.renderer.domElement
    const s = workingScale(width, height, this.coarse)
    const w = Math.max(1, Math.floor(width * s)),
      h = Math.max(1, Math.floor(height * s))
    for (const rt of [this.color, this.previous, this.current]) rt.setSize(w, h)
    this.actors.setSize(!this.tracking || economy ? 1 : w, !this.tracking || economy ? 1 : h)
    const down = economy ? 3 : 2
    this.fx.setSize(Math.ceil(w / down), Math.ceil(h / down))
    this.glow.setSize(Math.ceil(w / 6), Math.ceil(h / 6))
    this.uniforms.px.value.set(1 / w, 1 / h)
    this.checked = false
    this.reset()
  }
  private bind(rt: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(rt)
    if (!this.checked && rt) {
      const gl = this.renderer.getContext()
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete HDR framebuffer')
    }
  }
  private pass(index: number, rt: THREE.WebGLRenderTarget | null) {
    this.bind(rt)
    this.quad.material = this.passes[index]
    this.quad.render(this.renderer)
  }
  render(dt: number, mode: string) {
    if (this.enabled) {
      try {
        this.compose(dt, mode)
        return
      } catch (error) {
        this.renderer.setRenderTarget(null)
        this.enabled = false
        this.motes?.update(0, false)
        this.glass?.update(this.renderer, this.camera, 0, false)
        this.uniforms.shafts.value = false
        for (const rt of [this.color, this.previous, this.current, this.fx, this.glow, this.actors]) rt.dispose()
        console.warn('無法建立 HDR 畫面，已切換為直接繪製', error)
      }
    }
    // 手機已使用單一對數深度緩衝；不要再跑遠近兩輪或配置 HDR 歷史貼圖。
    if (this.coarse && this.renderer.capabilities.logarithmicDepthBuffer) this.renderer.render(this.scene, this.camera)
    else renderSplit(this.renderer, this.scene, this.camera)
  }
  private compose(dt: number, mode: string) {
    const c = this.camera,
      u = this.uniforms,
      r = this.renderer
    c.updateMatrixWorld()
    // Lazy setup: survey, PBR upgrades, crowd and store must exist before
    // selecting glass and tree instances. Never allocate either on phones.
    const localDetail = !this.compact && !this.enclosed && mode !== 'overview' && !underShopRoof(c.position)
    const solar = this.sun.intensity > .92 && localDetail && r.shadowMap.enabled && r.shadowMap.type === THREE.PCFShadowMap && this.sun.castShadow
    if (localDetail) this.glass ??= new PlanarGlass(this.scene)
    if (solar && !this.reduced) this.motes ??= new SunMotes(this.scene, this.sun)
    this.motes?.update(dt, solar && !this.reduced)
    // The mirror pass reuses (never creates) the directional depth texture.
    // First frame / resolution changes have to initialise that texture first.
    this.glass?.update(r, c, dt, localDetail && !!this.sun.shadow.map?.depthTexture)
    const ok = this.history.advance(c, mode, dt)
    u.valid.value = ok
    u.tour.value = mode === 'tour' ? 1 : 0
    u.aerial.value = mode === 'overview' ? 1 : 0
    u.shutter.value =
      ok && !this.reduced && !this.compact ? Math.min(0.65, (mode === 'tour' ? 0.0075 : 0.0048) / Math.max(dt, 0.001)) : 0
    u.logFar.value = Math.log2(1 + c.far)
    u.reprojection.value.multiplyMatrices(this.lastVP, c.matrixWorld)
    const m = c.projectionMatrix.elements,
      x = m[8],
      y = m[9]
    u.invFocal.value.set(1 / m[0], 1 / m[5])
    const index = (this.history.frames - 2 + jitterCycle.length) % jitterCycle.length
    const j = u.jitter.value.set(0, 0)
    if (ok) j.copy(jitterCycle[index]).multiply(u.px.value)
    u.phase.value = ok ? index * 0.618034 : 0
    m[8] = x - 2 * j.x
    m[9] = y - 2 * j.y
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    // The real-time sun moves slowly. Reuse the last stabilised shadow map at high refresh rates;
    // camera cuts and resizing always force a refresh, even on mobile.
    this.shadowAge += dt
    const auto = r.shadowMap.autoUpdate
    if (ok && this.shadowAge < (this.compact ? 1 / 22 : 1 / 32)) r.shadowMap.autoUpdate = false
    else this.shadowAge = 0
    try {
      this.bind(this.color)
      r.render(this.scene, c)
      const shadow = this.sun.shadow
      u.sunDepth.value = solar ? shadow.map?.depthTexture ?? null : null
      u.shafts.value = !!u.sunDepth.value
      if (u.shafts.value) {
        u.eyeToSun.value.multiplyMatrices(shadow.matrix, c.matrixWorld)
        u.sunView.value.subVectors(this.sun.position, this.sun.target.position).transformDirection(c.matrixWorldInverse)
      }
      u.hasMotion.value = !this.compact && !!this.tracking?.draw(r, c, this.color.depthTexture!, this.lastVP, ok, this.actors)
      u.motionTex.value = u.hasMotion.value ? this.actors.texture : null
    } finally {
      r.shadowMap.autoUpdate = auto
      m[8] = x
      m[9] = y
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
    this.lastVP.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
    u.historyTex.value = this.previous.texture
    this.pass(0, this.fx)
    this.pass(u.shafts.value ? 1 : 4, this.glow)
    this.pass(2, this.current)
    u.historyTex.value = this.current.texture
    this.pass(3, null)
    this.checked = true
    const swap = this.previous
    this.previous = this.current
    this.current = swap
  }
}
