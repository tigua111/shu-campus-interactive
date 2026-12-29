import { it, expect } from 'vitest'
import * as THREE from 'three'
import { removeLibraryLandingSign } from '../src/campus/librarySeam'
import { packScene } from './packScene'

it('只清除梯口的隔板與黑片，保留飛躍海報、白磚牆和扶手',()=>{
  const scene=packScene('west',[27,30,52,59,60].map(i=>`PLAZA/zone_c/${i}`))
  const mesh=(i:number)=>scene.getObjectByName(`PLAZA/zone_c/${i}`) as THREE.InstancedMesh
  const before=[mesh(60).count,mesh(52).count,mesh(59).count]
  const posters=mesh(27).geometry.index, wall=mesh(30).geometry.index
  removeLibraryLandingSign(scene); removeLibraryLandingSign(scene)
  expect(mesh(60).count).toBe(before[0]-31)
  expect(mesh(52).count).toBe(before[1]-1)
  expect(mesh(59).count).toBe(before[2])
  expect(mesh(27).geometry.index).toBe(posters)
  expect(mesh(30).geometry.index).toBe(wall)
})
