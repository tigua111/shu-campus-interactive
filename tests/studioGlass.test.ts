import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { openStudioEntry } from '../src/campus/studioEntry'
import { plazaPoint } from '../src/campus/plazaWalk'
import { studioU } from '../src/campus/studioWall'

const overlays = ['PLAZA/zone_c/44', 'PLAZA/zone_c/45', 'GLASS/p_plaza3/2']
const pane = 'STUDIO/i_food/19'

describe('圓桌錄音室透明外牆', () => {
  it('保留弧形玻璃與招牌，不再疊加舊的假窗或修改共用材質，中央入口保持暢通', () => {
    const scene = new THREE.Scene()
    const shared = new THREE.MeshBasicMaterial({ vertexColors: true })
    for (const name of [...overlays, pane, 'GLASS/p_plaza3/4', 'STUDIO/i_food/21']) {
      const geo = new THREE.BufferGeometry()
      const coords:number[] = []
      for (const offset of [0, 2.5]) {
        for (const [x,y] of [[-.3,23.72],[.3,23.72],[.3,25.99]]) {
          const p = plazaPoint(studioU + offset + x,5.15)
          coords.push(p.x,y,p.z)
        }
      }
      geo.setAttribute('position',new THREE.Float32BufferAttribute(coords,3))
      geo.setIndex([0,1,2,3,4,5])
      const mesh = new THREE.Mesh(geo,shared)
      mesh.name = name
      scene.add(mesh)
    }
    openStudioEntry(scene)
    const glass = scene.getObjectByName(pane) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
    const material = glass.material
    openStudioEntry(scene)
    expect(glass.material).toBe(material)
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.opacity).toBeLessThan(.05)
    expect(material.map).toBeNull()
    expect(material.vertexColors).toBe(false)
    expect(material.side).toBe(THREE.DoubleSide)
    expect(Array.from(glass.geometry.index!.array)).toEqual([3,4,5])
    for (const name of overlays) expect(scene.getObjectByName(name)).toBeUndefined()
    for (const name of ['GLASS/p_plaza3/4','STUDIO/i_food/21']) {
      expect((scene.getObjectByName(name) as THREE.Mesh).material).toBe(shared)
    }
    expect(shared.opacity).toBe(1)
  })
})
