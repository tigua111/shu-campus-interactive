import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
// @ts-ignore Node is only used by the test runner.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is only used by the test runner.
import { gunzipSync } from 'node:zlib'
import { removeOldStock } from '../src/campus/storeFixtures'
import { SHOP_Y, shopLocal, shopPoint } from '../src/campus/shopWalk'
import { restoreColumns } from '../src/campus/mobileGeometry'

function shop(path: string) {
  const bytes = new Uint8Array(gunzipSync(readFileSync(path)))
  const offset = 4 + new DataView(bytes.buffer).getUint32(0, true)
  const { pieces, columns } = JSON.parse(new TextDecoder().decode(bytes.subarray(4, offset)))
  restoreColumns(bytes.subarray(offset), columns)
  const scene = new THREE.Scene()
  for (const piece of pieces) {
    if (piece.k !== 'i_food' || ![22, 24, 26].includes(piece.j)) continue
    const g = new THREE.BufferGeometry()
    const xyz = new Float32Array(bytes.buffer, offset + piece.p[0], piece.p[1] / 4)
    g.setAttribute('position', new THREE.BufferAttribute(xyz, 3))
    const Index = xyz.length / 3 > 65535 ? Uint32Array : Uint16Array
    g.setIndex(new THREE.BufferAttribute(new Index(bytes.buffer, offset + piece.i[0], piece.i[1] / Index.BYTES_PER_ELEMENT), 1))
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: piece.m.side }))
    mesh.name = `STUDIO/i_food/${piece.j}`
    mesh.applyMatrix4(new THREE.Matrix4().fromArray(piece.w))
    scene.add(mesh)
  }
  scene.updateMatrixWorld(true)
  return scene
}

function inventory(scene: THREE.Scene) {
  const ceiling: number[] = []
  let photos = 0, lights = 0
  for (const mesh of scene.children as THREE.Mesh[]) {
    const g = mesh.geometry, index = g.index!, pos = g.getAttribute('position')
    const v = new THREE.Vector3()
    const points = Array.from({ length: pos.count }, (_, i) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      return { ...shopLocal(v.x, v.z), h: v.y - SHOP_Y }
    })
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
      const [a, b, c] = ids.map(id => points[id])
      if (Math.max(a.h, b.h, c.h) > 2.26) ceiling.push(...ids)
      if (!mesh.name.endsWith('/24') || (a.u+b.u+c.u)/3 <= 10.55 || (a.v+b.v+c.v)/3 >= 2.42) continue
      if (a.h > 2.28) lights++
      else photos++
    }
  }
  return { ceiling, photos, lights }
}

describe('便利商店共用網格的天花板', () => {
  for (const variant of ['', 'mobile/']) it(`${variant || 'desktop/'} 原頂板、嵌燈和櫃台上方完整，商品照片移除`, () => {
    const scene = shop(`public/campus/${variant}west.bin`)
    const before = inventory(scene)
    removeOldStock(scene)
    const after = inventory(scene)
    expect(before.lights).toBeGreaterThan(0)
    expect(after.lights).toBe(before.lights)
    expect(after.ceiling).toEqual(before.ceiling)
    expect(before.photos).toBeGreaterThan(0)
    expect(after.photos).toBe(0)
    const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, 1, 0), 0, .25)
    for (const [u,v] of [[19.82,-.34],[21.38,1.02],[20.41,-1.87],[18.46,-5.72],[19.53,-9.51],[17.6,-11.61],[16.39,-6.2]]) {
      const p = shopPoint(u, v)
      ray.ray.origin.set(p.x, SHOP_Y + 2.13, p.z)
      expect(ray.intersectObjects(scene.children, false).length, `頂板 ${u},${v}`).toBeGreaterThan(0)
    }
    // The west aisle has a separate 4.40 m ceiling. Check both levels before
    // mobile frustum batching hides faces behind the current camera.
    ray.far = 2.4
    for (let u = 10.35; u < 21.95; u += .8) for (let v = -11.85; v < 2.35; v += .8) {
      const p = shopPoint(u, v)
      ray.ray.origin.set(p.x, SHOP_Y + 2.13, p.z)
      expect(ray.intersectObjects(scene.children, false).length, `屋面 ${u},${v}`).toBeGreaterThan(0)
    }
  })
})
