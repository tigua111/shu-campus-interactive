import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { canopySeeds, SunMotes, underShopRoof } from '../src/campus/sunMotes'
import { shopPoint, SHOP_Y } from '../src/campus/shopWalk'

describe('Outdoor sunlight', () => {
  it('keeps only the commercial interiors shaded, never the street or roof above', () => {
    const at = (u:number,v:number,h = 1.65) => {
      const p = shopPoint(u,v)
      return underShopRoof(new THREE.Vector3(p.x,SHOP_Y+h,p.z))
    }
    expect(at(20,-2)).toBe(true)
    expect(at(6,-3)).toBe(true)
    expect(at(6,7)).toBe(false)
    expect(at(20,-2,6)).toBe(false)
    expect(at(19,-5,-.9)).toBe(false)
  })
  it('anchors deterministic pollen around real, visible tree bases and limits density per cell', () => {
    const scene = new THREE.Scene()
    const trees = new THREE.InstancedMesh(new THREE.CylinderGeometry(), new THREE.MeshStandardMaterial(),2)
    trees.name = 'tree-trunk'
    trees.setMatrixAt(0,new THREE.Matrix4().makeTranslation(1,1.5,2))
    trees.setMatrixAt(1,new THREE.Matrix4().makeTranslation(2,1.5,2))
    const group = new THREE.Group()
    group.position.set(20,10,25)
    group.add(trees)
    scene.add(group)
    const field = canopySeeds(scene)
    expect(field).toEqual(canopySeeds(scene))
    expect(field.phases).toHaveLength(10)
    for(let i=0;i<field.coords.length;i+=3) {
      const [x,y,z] = field.coords.slice(i,i+3)
      expect(Math.hypot(x-21,z-27)).toBeLessThan(4.51)
      expect(y).toBeGreaterThan(10.7)
      expect(y).toBeLessThan(14.4)
    }
    const motes = new SunMotes(scene,new THREE.DirectionalLight())
    expect(motes.active).toBe(false)
    motes.update(.03,true)
    expect(motes.active).toBe(true)
    motes.update(.03,false)
    expect(motes.active).toBe(false)
    group.visible=false
    expect(canopySeeds(scene).phases).toHaveLength(0)
    group.visible=true
    trees.name = 'tree-leaf'
    expect(canopySeeds(scene).phases).toHaveLength(0)
  })
})
