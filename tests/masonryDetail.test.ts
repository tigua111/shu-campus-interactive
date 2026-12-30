import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { applyMasonryDetail, classifyMasonry, masonryMaps } from '../src/campus/masonryDetail'

type TestShader = {
  uniforms: Record<string, { value: unknown }>
  vertexShader: string
  fragmentShader: string
}

function makeSurveyMesh(name: string, material: THREE.Material, withUv: boolean): { scene: THREE.Scene; mesh: THREE.Mesh } {
  const scene = new THREE.Scene()
  const survey = new THREE.Group()
  survey.name = 'survey:west'
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 0, 1, 1], 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3))
  if (withUv) geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2))
  geometry.setIndex([0, 1, 2])
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  survey.add(mesh)
  scene.add(survey)
  scene.updateMatrixWorld(true)
  return { scene, mesh }
}

describe('survey masonry detail', () => {
  it('caches restrained procedural normal and roughness maps per material kind', () => {
    const first = masonryMaps('brick')
    const second = masonryMaps('brick')
    expect(second).toBe(first)
    expect(first.normal).toBeInstanceOf(THREE.DataTexture)
    expect(first.roughness).toBeInstanceOf(THREE.DataTexture)
    expect(first.normal.name).toBe('masonry-brick-normal')
    expect(first.roughness.name).toBe('masonry-brick-roughness')
    expect(first.normal.image.width).toBe(64)
    expect(first.normal.image.height).toBe(64)
    expect(first.normal.colorSpace).toBe(THREE.NoColorSpace)
  })

  it('encodes slightly perturbed unit normals around tangent-space +Z', () => {
    for (const kind of ['concrete','brick','paving'] as const) {
      const bytes = masonryMaps(kind).normal.image.data!
      let error=0, minZ=1
      for (let i=0; i<bytes.length; i+=4) {
        const x=bytes[i]/127.5-1, y=bytes[i+1]/127.5-1, z=bytes[i+2]/127.5-1
        error=Math.max(error, Math.abs(1-Math.hypot(x,y,z)))
        minZ=Math.min(minZ,z)
      }
      expect(error).toBeLessThan(.008)
      expect(minZ).toBeGreaterThan(.5)
    }
  })

  it('leaves the smooth opaque window bands of mixed building packs alone', () => {
    const glass = new THREE.MeshStandardMaterial({ roughness: .24, metalness: .02 })
    const {mesh} = makeSurveyMesh('SE/p_shewo2/3',glass,true)
    expect(classifyMasonry(mesh,glass)).toBeNull()
  })

  it('uses the UV path for exterior brick wall packs without changing albedo', () => {
    const material = new THREE.MeshStandardMaterial({ color: 0xb86b55, roughness: 0.72 })
    const { scene, mesh } = makeSurveyMesh('WALL/p_walls/0', material, true)
    expect(classifyMasonry(mesh, material)).toBe('brick')
    const originalColor = material.color.getHex()

    const stats: Record<string, number> = {}
    applyMasonryDetail(scene, stats)

    expect(stats.masonryCandidates).toBe(1)
    expect(stats.masonryBrick).toBe(1)
    expect(stats.masonryUv).toBe(1)
    expect(material.normalMap?.name).toBe('masonry-brick-normal')
    expect(material.roughnessMap?.name).toBe('masonry-brick-roughness')
    expect(material.color.getHex()).toBe(originalColor)
  })

  it('uses a world-position shader layer for survey paving with no UV attribute', () => {
    const material = new THREE.MeshStandardMaterial({ color: 0xaaa49b, roughness: 0.78 })
    const { scene, mesh } = makeSurveyMesh('PLAZA/zone_c/0', material, false)
    expect(classifyMasonry(mesh, material)).toBe('paving')
    const stats: Record<string, number> = {}
    applyMasonryDetail(scene, stats)

    expect(stats.masonryNoUv).toBe(1)
    expect(stats.masonryWorldShaders).toBe(1)
    expect(material.normalMap).toBeNull()
    expect(material.roughnessMap).toBeNull()

    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <project_vertex>\n#include <worldpos_vertex>',
      fragmentShader: '#include <common>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>',
    } as unknown as TestShader
    material.onBeforeCompile(shader as unknown as Parameters<typeof material.onBeforeCompile>[0], undefined as unknown as THREE.WebGLRenderer)
    expect(shader.vertexShader).toContain('vMasonryWorldPosition')
    expect(shader.fragmentShader).toContain('masonryNormalMap')
    expect(shader.fragmentShader).toContain('roughnessFactor = clamp')
    expect(shader.uniforms.masonryNormalMap.value).toBeInstanceOf(THREE.DataTexture)
  })

  it('protects transparent sign materials from masonry decoration', () => {
    const material = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })
    const { scene, mesh } = makeSurveyMesh('SIGNS/p_signs/0', material, true)
    expect(classifyMasonry(mesh, material)).toBeNull()
    const stats: Record<string, number> = {}
    applyMasonryDetail(scene, stats)
    expect(stats.masonryCandidates ?? 0).toBe(0)
    expect(material.normalMap).toBeNull()
    expect(material.roughnessMap).toBeNull()
  })
})
