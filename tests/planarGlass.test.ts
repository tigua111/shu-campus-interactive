import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { PlanarGlass } from '../src/campus/planarGlass'

function fakeRenderer() {
  const initialTarget = new THREE.WebGLRenderTarget(8, 8)
  let target: THREE.WebGLRenderTarget | null = initialTarget
  const calls: THREE.PerspectiveCamera[] = []
  let clears = 0
  const renderer = {
    autoClear: false,
    shadowMap: { autoUpdate: true },
    xr: { enabled: true },
    getRenderTarget: () => target,
    setRenderTarget: (next: THREE.WebGLRenderTarget | null) => {
      target = next
    },
    clear: () => {
      clears++
    },
    render: (_scene: THREE.Scene, camera: THREE.PerspectiveCamera) => {
      calls.push(camera)
    },
  }
  return { renderer, calls, clears: () => clears, target: initialTarget, currentTarget: () => target }
}

describe('PlanarGlass', () => {
  it('只選現役透明平面，鏡射相機加斜裁切並完整還原 renderer 狀態', () => {
    const scene = new THREE.Scene()
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 2),
      new THREE.MeshPhysicalMaterial({ name: 'active-window', transparent: true, opacity: 0.32, roughness: 0.16 }),
    )
    pane.name = 'windows-active'
    pane.userData.planarGlass = true
    pane.position.set(0, 1, 0)
    scene.add(pane)

    // 圓柱／圓桌類曲面即使透明，也不能套用平面反射。
    const curved = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 2, 24, 1, true),
      new THREE.MeshPhysicalMaterial({ name: 'glass-round-table', transparent: true, opacity: 0.25 }),
    )
    curved.name = 'round-table-glass'
    curved.position.set(0, 1, -3)
    scene.add(curved)

    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100)
    camera.position.set(0, 1, 6)
    camera.lookAt(0, 1, 0)
    camera.updateMatrixWorld(true)
    const originalProjection = camera.projectionMatrix.clone()
    const glass = new PlanarGlass(scene)
    const { renderer, calls, clears, target, currentTarget } = fakeRenderer()

    glass.update(renderer as unknown as THREE.WebGLRenderer, camera, 1 / 30, true)

    expect(calls).toHaveLength(1)
    expect(glass.stats.candidates).toBe(1)
    expect(glass.stats.visibleCandidates).toBe(1)
    expect(glass.stats.activeSurfaces).toBe(1)
    expect(glass.stats.renders).toBe(1)
    expect(glass.stats.cameraPosition).toEqual([0, 1, 6])
    expect(glass.stats.reflectionCameraPosition[2]).toBeCloseTo(-6, 4)
    expect(glass.stats.reflectionCameraLookAt[2]).toBeCloseTo(94, 4)
    expect(calls[0].projectionMatrix.equals(originalProjection)).toBe(false)
    expect(clears()).toBe(1)
    expect(renderer.autoClear).toBe(false)
    expect(renderer.shadowMap.autoUpdate).toBe(true)
    expect(renderer.xr.enabled).toBe(true)
    expect(currentTarget()).toBe(target)

    // The 15 Hz budget suppresses a second extra scene render too soon.
    glass.update(renderer as unknown as THREE.WebGLRenderer, camera, 0.01, true)
    expect(calls).toHaveLength(1)
    expect(glass.stats.throttledCalls).toBe(1)
  })

  it('enabled=false 時不建立反射繪製，並關閉已掛上的覆蓋層', () => {
    const scene = new THREE.Scene()
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.4 }),
    )
    pane.name = 'front-glass-pane'
    scene.add(pane)
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 50)
    camera.position.set(0, 0, 5)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld(true)
    const { renderer, calls } = fakeRenderer()
    const glass = new PlanarGlass(scene)

    glass.update(renderer as unknown as THREE.WebGLRenderer, camera, 1 / 60, false)

    expect(calls).toHaveLength(0)
    expect(glass.stats.enabled).toBe(false)
    expect(glass.stats.disabledCalls).toBe(1)
    expect(glass.stats.renders).toBe(0)
  })
})
