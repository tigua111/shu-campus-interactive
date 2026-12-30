import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { installThinScatter } from '../src/campus/thinScatter'

const shaderSource = '#include <lights_fragment_begin>\n#include <opaque_fragment>'
type CompileShader = Parameters<THREE.Material['onBeforeCompile']>[0]

function sun(): THREE.DirectionalLight {
  const light = new THREE.DirectionalLight(0xffefd9, 2.35)
  light.position.set(-140, 260, 110)
  light.target.position.set(0, 0, 0)
  return light
}

function namedLeafMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    name: 'campus-leaf',
    map: new THREE.Texture(),
    color: 0xd9e6df,
    side: THREE.DoubleSide,
    alphaTest: 0.39,
    roughness: 0.65,
    metalness: 0,
  })
}

function surveyLeafMesh(material: THREE.MeshStandardMaterial): THREE.InstancedMesh {
  const geometry = new THREE.PlaneGeometry(1, 1)
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([
    0.58, 0.86, 0.62,
    0.78, 0.94, 0.7,
    0.46, 0.72, 0.54,
    0.7, 0.9, 0.66,
  ], 3))
  const mesh = new THREE.InstancedMesh(geometry, material, 3)
  mesh.name = 'PLAZA/zone_c/71'
  mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
  return mesh
}

function compile(material: THREE.Material): CompileShader {
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: shaderSource } as CompileShader
  material.onBeforeCompile(shader, undefined as never)
  return shader
}

describe('campus thin scatter', () => {
  it('命中命名 foliage PBR，保留原 shader hook 並用方向/反照率形成非均勻透色', () => {
    const scene = new THREE.Scene()
    const material = namedLeafMaterial()
    let originalCalls = 0
    material.onBeforeCompile = (shader) => {
      originalCalls++
      shader.fragmentShader += '\n// authored foliage hook'
    }
    const originalCacheKey = material.customProgramCacheKey()
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
    mesh.name = 'tree-leaf'
    scene.add(mesh)

    const stats = installThinScatter(scene, sun())
    const shader = compile(material)

    expect(stats.candidateMaterials).toBe(1)
    expect(stats.installedMaterials).toBe(1)
    expect(stats.installedMeshes).toBe(1)
    expect(stats.installedInstances).toBe(1)
    expect(stats.preservedShaderHooks).toBe(1)
    expect(originalCalls).toBe(1)
    expect(material.customProgramCacheKey()).toBe(`${originalCacheKey}|CAMPUS_THIN_SCATTER_LEAF_R186`)
    expect(shader.uniforms.thinScatterSunDirection.value).toBeInstanceOf(THREE.Vector3)
    expect(shader.uniforms.thinScatterSunColor.value).toBeInstanceOf(THREE.Color)
    expect(shader.fragmentShader).toContain('CAMPUS_THIN_SCATTER_LEAF_R186')
    expect(shader.fragmentShader).toContain('geometryNormal')
    expect(shader.fragmentShader).toContain('diffuseColor.rgb')
    expect(shader.fragmentShader).not.toContain('emissive +=')
    expect(shader.fragmentShader.indexOf('#include <lights_fragment_begin>')).toBeLessThan(
      shader.fragmentShader.indexOf('thinScatterBack'),
    )
  })

  it('命中實際 .bin 葉片特徵與 InstancedMesh，不改同材質類型的金屬/告示', () => {
    const scene = new THREE.Scene()
    const leaves = new THREE.MeshStandardMaterial({
      map: new THREE.Texture(),
      side: THREE.DoubleSide,
      alphaTest: 0.42,
      roughness: 0.6,
      metalness: 0,
      vertexColors: true,
    })
    scene.add(surveyLeafMesh(leaves))

    const signGeometry = new THREE.PlaneGeometry(1, 1)
    signGeometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(1), 3))
    const signMaterial = new THREE.MeshStandardMaterial({
      name: 'campus-sign',
      map: new THREE.Texture(),
      side: THREE.DoubleSide,
      alphaTest: 0.42,
      roughness: 0.6,
      metalness: 0,
      vertexColors: true,
    })
    const signHook = signMaterial.onBeforeCompile
    const sign = new THREE.InstancedMesh(signGeometry, signMaterial, 2)
    sign.name = 'PLAZA/zone_c/board'
    scene.add(sign)

    const metal = new THREE.MeshStandardMaterial({
      name: 'campus-metal-frame',
      map: new THREE.Texture(),
      side: THREE.DoubleSide,
      alphaTest: 0.42,
      roughness: 0.6,
      metalness: 0.8,
      vertexColors: true,
    })
    const metalHook = metal.onBeforeCompile
    const metalMesh = surveyLeafMesh(metal)
    metalMesh.name = 'PLAZA/zone_c/frame'
    scene.add(metalMesh)

    const stats = installThinScatter(scene, sun())

    expect(stats.candidateMaterials).toBe(1)
    expect(stats.installedMaterials).toBe(1)
    expect(stats.installedInstances).toBe(3)
    expect(stats.skippedMetalOrBuilding).toBe(2)
    expect(signMaterial.onBeforeCompile).toBe(signHook)
    expect(metal.onBeforeCompile).toBe(metalHook)
  })

  it('不疊加 NPC skin 的既有補光 hook，也不把 Lambert/建築 PBR 當成葉片', () => {
    const scene = new THREE.Scene()
    const skin = new THREE.MeshLambertMaterial({ name: 'crowd-skin' })
    const skinHook = skin.onBeforeCompile
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.2), skin)
    body.name = 'campus-pedestrians/actor-1/face'
    scene.add(body)

    const wall = new THREE.MeshStandardMaterial({ name: 'building-wall', color: 0xb8ac95, roughness: 0.9 })
    const wallHook = wall.onBeforeCompile
    scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), wall))

    const stats = installThinScatter(scene, sun())

    expect(stats.installedMaterials).toBe(0)
    expect(stats.candidateMaterials).toBe(0)
    expect(stats.skippedSkin).toBe(1)
    expect(stats.skippedNonPbr).toBe(0)
    expect(skin.onBeforeCompile).toBe(skinHook)
    expect(wall.onBeforeCompile).toBe(wallHook)
  })

  it('同一共享材質不重複包 hook，第二次安裝只回報 alreadyInstalled', () => {
    const scene = new THREE.Scene()
    const material = namedLeafMaterial()
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, 4)
    mesh.name = 'tree-leaf'
    scene.add(mesh)

    const first = installThinScatter(scene, sun())
    const hook = material.onBeforeCompile
    const second = installThinScatter(scene, sun())

    expect(first.installedMaterials).toBe(1)
    expect(second.installedMaterials).toBe(0)
    expect(second.alreadyInstalled).toBe(1)
    expect(material.onBeforeCompile).toBe(hook)
  })

  it('明確 campus-leaf/frond 不受共享父層名稱影響，campus-bark/palm 不掛散射', () => {
    const scene = new THREE.Scene()
    const sharedBuilding = new THREE.Group()
    sharedBuilding.name = 'shared-building-signage'
    const leaf = namedLeafMaterial()
    const leafMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), leaf)
    sharedBuilding.add(leafMesh)
    scene.add(sharedBuilding)

    const frond = new THREE.MeshStandardMaterial({ name: 'campus-frond', side: THREE.DoubleSide, alphaTest: 0.39 })
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), frond))
    const bark = new THREE.MeshStandardMaterial({ name: 'campus-bark' })
    const palm = new THREE.MeshStandardMaterial({ name: 'campus-palm' })
    const barkHook = bark.onBeforeCompile
    const palmHook = palm.onBeforeCompile
    scene.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1), bark))
    scene.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1), palm))

    const stats = installThinScatter(scene, sun())

    expect(stats.installedMaterials).toBe(2)
    expect(stats.candidateMaterials).toBe(2)
    expect(bark.onBeforeCompile).toBe(barkHook)
    expect(palm.onBeforeCompile).toBe(palmHook)
  })
})
