import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Precipitation } from '../src/campus/precipitation'

function cameraAt(x = 0, y = 1.6, z = 0): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 100)
  camera.position.set(x, y, z)
  camera.lookAt(x, y, z - 1)
  camera.updateMatrixWorld(true)
  return camera
}

function precipitationNodes(scene: THREE.Scene): { root: THREE.Group; rain: THREE.LineSegments; snow: THREE.Points } {
  const root = scene.getObjectByName('campus-precipitation') as THREE.Group
  return {
    root,
    rain: root.getObjectByName('campus-rain') as THREE.LineSegments,
    snow: root.getObjectByName('campus-snow') as THREE.Points,
  }
}

describe('Precipitation', () => {
  it('晴天與 inside 不產生繪製，介面切換可恢復', () => {
    const scene = new THREE.Scene()
    const precipitation = new Precipitation(scene, true, true)
    const camera = cameraAt()
    const { root, rain, snow } = precipitationNodes(scene)

    precipitation.update(1 / 60, camera, 0, 0, 0, false)
    expect(root.visible).toBe(false)
    expect(rain.visible).toBe(false)
    expect(snow.visible).toBe(false)

    precipitation.update(1 / 60, camera, 0.48, 0, 0, false)
    expect(root.visible).toBe(true)
    expect(rain.visible).toBe(true)
    expect(snow.visible).toBe(false)

    precipitation.update(1 / 60, camera, 1, 1, 1, true)
    expect(root.visible).toBe(false)
    expect(rain.visible).toBe(false)
    expect(snow.visible).toBe(false)

    precipitation.update(1 / 60, camera, 0, 0.7, 0, false)
    expect(root.visible).toBe(true)
    expect(rain.visible).toBe(false)
    expect(snow.visible).toBe(true)
  })

  it('雨滴會隨時間下落，storm 會增加斜風位移，雪花保持單一 Points 批次', () => {
    const scene = new THREE.Scene()
    const precipitation = new Precipitation(scene, false, false)
    const camera = cameraAt()
    const { rain, snow } = precipitationNodes(scene)

    precipitation.update(0, camera, 1, 1, 0, false)
    const before = Array.from((rain.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array)
    precipitation.update(0.05, camera, 1, 1, 1, false)
    const after = (rain.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array
    expect(after.some((value, index) => value !== before[index])).toBe(true)
    expect((rain.geometry.getAttribute('position') as THREE.BufferAttribute).count).toBeGreaterThan(800)
    expect(snow.geometry.getAttribute('position')).toBeDefined()
    expect(snow.geometry.getAttribute('flakeSize')).toBeDefined()
    expect(snow.geometry.getAttribute('phase')).toBeDefined()
  })

  it('建構時壓縮靜態包圍盒，屋頂下的雨雪不繪製，屋頂外仍可見', () => {
    const coveredScene = new THREE.Scene()
    const roof = new THREE.Mesh(new THREE.BoxGeometry(40, 0.4, 40), new THREE.MeshBasicMaterial())
    roof.name = 'arcade-roof'
    roof.position.y = 30
    coveredScene.add(roof)
    const covered = new Precipitation(coveredScene, true, true)
    const coveredCamera = cameraAt()
    const coveredNodes = precipitationNodes(coveredScene)
    covered.update(1 / 60, coveredCamera, 1, 1, 0, false)
    expect(coveredNodes.root.visible).toBe(false)

    const openScene = new THREE.Scene()
    const lowRoof = new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 4), new THREE.MeshBasicMaterial())
    lowRoof.name = 'small-eave'
    lowRoof.position.set(20, 3, 20)
    openScene.add(lowRoof)
    const open = new Precipitation(openScene, true, true)
    const openCamera = cameraAt()
    const openNodes = precipitationNodes(openScene)
    open.update(1 / 60, openCamera, 1, 0, 0, false)
    expect(openNodes.root.visible).toBe(true)
    expect(openNodes.rain.visible).toBe(true)
  })

  it('reduced 模式降低粒子數與 CPU 更新量，但仍保留可見雨雪', () => {
    const fullScene = new THREE.Scene()
    const reducedScene = new THREE.Scene()
    const full = new Precipitation(fullScene, false, false)
    const reduced = new Precipitation(reducedScene, true, true)
    const camera = cameraAt()
    full.update(1 / 60, camera, 0.48, 0.5, 0.3, false)
    reduced.update(1 / 60, camera, 0.48, 0.5, 0.3, false)
    const fullRain = (precipitationNodes(fullScene).rain.geometry.getAttribute('position') as THREE.BufferAttribute).count
    const reducedRain = (precipitationNodes(reducedScene).rain.geometry.getAttribute('position') as THREE.BufferAttribute).count
    const fullSnow = (precipitationNodes(fullScene).snow.geometry.getAttribute('position') as THREE.BufferAttribute).count
    const reducedSnow = (precipitationNodes(reducedScene).snow.geometry.getAttribute('position') as THREE.BufferAttribute).count
    expect(reducedRain).toBeLessThan(fullRain)
    expect(reducedSnow).toBeLessThan(fullSnow)
    expect(precipitationNodes(reducedScene).root.visible).toBe(true)
  })
})
