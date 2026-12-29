import * as THREE from 'three'
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js'

/**
 * 深度分段繪製：先畫遠景（DEPTH_SPLIT 公尺到遠裁切面），清掉深度後再畫近景（近裁切面到 DEPTH_SPLIT）。
 *
 * 一般 24 位元深度緩衝在近裁切面 0.1 m、遠裁切面 2600 m 時，距離 d 的深度解析度約 d²／(0.1 × 2²⁴)：
 * 100 m 約 6 mm、300 m 約 5 cm。牆上的窗框、壁柱、招牌與建築輪廓線只離牆面幾公分，遠一點就會互搶深度、
 * 在鏡頭移動時閃爍（z-fighting）。分兩段後近景 40 m 處約 1 mm、遠景 300 m 處約 0.13 mm，
 * 而近裁切面維持 0.1 m（步行貼牆不會穿模）。
 *
 * 陰影貼圖只在第一段更新；兩段都會經過視錐剔除，只落在一段的物件只畫一次。
 */
export const DEPTH_SPLIT = 40
/**
 * 遠景從分界前 0.1%（40 m 處約 4 cm）開始畫，與近景重疊一點：交界不會因浮點誤差出現裂縫。
 * 重疊要小：半透明物件（輪廓線、玻璃）在重疊帶會被畫兩次而變深，重疊帶太寬時鏡頭一動就看得到一圈接縫。
 */
export const SPLIT_OVERLAP = 0.999

/** 測試用：同時微調兩段的深度換算（不影響投影位置），只有互搶深度的像素會改變 */
let jitter = 1
export function setDepthJitter(k: number): void {
  jitter = k
}

export function renderSplit(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
  const near = camera.near
  const far = camera.far
  const split = DEPTH_SPLIT * jitter
  if (far <= split * 2 || near * 20 >= split) {
    renderer.render(scene, camera)
    return
  }
  const autoClear = renderer.autoClear
  const shadowAuto = renderer.shadowMap.autoUpdate
  try {
    // 遠景：與近景重疊一點，交界不會有裂縫（重疊區近景後畫、會覆蓋）
    camera.near = split * SPLIT_OVERLAP
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    // 近景：保留顏色、清掉深度，陰影貼圖不重算
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.shadowMap.autoUpdate = false
    renderer.shadowMap.needsUpdate = false
    camera.near = near
    camera.far = split
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
  } finally {
    camera.near = near
    camera.far = far
    camera.updateProjectionMatrix()
    renderer.autoClear = autoClear
    renderer.shadowMap.autoUpdate = shadowAuto
  }
}

/** EffectComposer 用的分段 RenderPass（電影導覽濾鏡） */
export class SplitRenderPass extends Pass {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    super()
    this.needsSwap = false
  }
  render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget): void {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer)
    renderSplit(renderer, this.scene, this.camera)
  }
}
