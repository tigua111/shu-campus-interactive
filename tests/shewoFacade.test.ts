import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { finishShewoFacade } from '../src/campus/shewoFacade'
import { packScene } from './packScene'

const masonry = [0, 3, 4, 13, 14, 16, 24].map(id => `SE/zone_d/${id}`)
const extension = 'SE/p_shewo2/0'
const towers = ['SE/zone_d/5', 'SE/zone_d/28']
const hoops = 'SE/zone_d/6'
const targets = [...masonry, extension, ...towers, hoops]
const controls = ['SE/zone_d/1', 'SE/zone_d/2', 'SE/zone_d/8', 'SE/zone_d/43',
  'SE/zone_d/53', 'SE/p_shewo2/9', 'SE/p_shewo2/13', 'STATUE/p_yard/7']
const names = [...targets, ...controls]

function geometry(scene: THREE.Scene, name: string): THREE.BufferGeometry {
  return (scene.getObjectByName(name) as THREE.Mesh).geometry
}
function snapshot(scene: THREE.Scene) {
  return new Map(names.map(name => [name, geometry(scene, name).getAttribute('color').clone()]))
}

describe('舍我樓外牆', () => {
  it('手機和桌面版的模型、法線與初始顏色一致', () => {
    const desktop = packScene('court', names)
    const mobile = packScene('court', names, true)
    for (const name of names) {
      for (const key of ['position', 'normal', 'color']) {
        const a = geometry(desktop, name).getAttribute(key).array
        const b = geometry(mobile, name).getAttribute(key).array
        expect(a.length).toBe(b.length)
        expect(a.every((v, i) => v === b[i]), `${name} ${key}`).toBe(true)
      }
    }
  })

  for (const mobile of [false, true]) {
    it(`${mobile ? '手機' : '桌面'}：只補外牆底色，保留樓名、陰影及已上色的磚面`, () => {
      const scene = packScene('court', names, mobile)
      const before = snapshot(scene)
      finishShewoFacade(scene)
      const after = snapshot(scene)
      finishShewoFacade(scene)
      const brightness = new Map<string, number>()
      for (const name of names) {
        const old = before.get(name)!, color = after.get(name)!
        const g = geometry(scene, name)
        const second = g.getAttribute('color').array
        expect(color.array.every((v, i) => v === second[i]), `${name} repeated`).toBe(true)
        if (controls.includes(name)) {
          expect(color.array.every((v, i) => v === old.array[i]), name).toBe(true)
          continue
        }
        let changed = 0, unexpected = 0, greyPanels = 0, letters = 0, light = 0
        const shades = new Set<number>()
        for (let i = 0; i < color.count; i++) {
          const r = old.getX(i), green = old.getY(i), b = old.getZ(i)
          const x = color.getX(i), y = color.getY(i), z = color.getZ(i)
          const painted = x !== r || y !== green || z !== b
          if (name === hoops && r < 0.1) letters++
          if (!painted) continue
          changed++
          if (name === hoops) {
            if (r < 0.5 || y <= green) unexpected++
            continue
          }
          if (!(x > y && y > z) || r - b > 0.05) unexpected++
          if (name === 'SE/zone_d/13' && r < 1) greyPanels++
          if (name === extension) {
            if (Math.abs(g.getAttribute('normal').getY(i)) > 0.5) unexpected++
            shades.add(y)
          }
          light += y
        }
        expect(changed, name).toBeGreaterThan(0)
        expect(unexpected, name).toBe(0)
        if (name === hoops) expect(letters).toBeGreaterThan(0)
        if (name === 'SE/zone_d/13') expect(greyPanels).toBeGreaterThan(0)
        if (name === extension) expect(shades.size).toBeGreaterThan(4)
        brightness.set(name, light / changed)
      }
      for (const tower of towers) expect(brightness.get(tower)!).toBeGreaterThan(brightness.get(masonry[0])!)
    })
  }
})
