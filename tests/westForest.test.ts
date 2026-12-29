import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import { finishWestForest, joinSlope } from '../src/campus/westForest'

describe('西區山林接縫', () => {
  it('圖書館、宿舍和隧道的外切邊對齊外圍地勢', () => {
    for (const [x,z,y,h] of [[-182,-64,72,37],[-155,-115,71,52],[-98,70,60,29],[-47,-84,38,23],[-216,0,56,37]]) {
      expect(joinSlope(x,z,y,h)).toBeCloseTo(h)
    }
  })
  it('收坡單調，原本低於外層地形的點不被抬高', () => {
    let last = 35
    for (let x = -182; x <= -153; x++) {
      const y = joinSlope(x, -57, 68, 35)
      expect(y).toBeGreaterThanOrEqual(last)
      expect(y).toBeLessThanOrEqual(68)
      expect(joinSlope(x, -57, 30, 35)).toBe(30)
      last = y
    }
    expect(last).toBe(68)
  })
  it('不改變隧道口、商店、行政樓及宿舍邊的步行帶', () => {
    for (const [x,z] of [[-178,38],[-168,27],[-150,20],[-132,0],[-107,-30],[-142,37]]) {
      expect(joinSlope(x,z,32,19)).toBe(32)
    }
  })
  it('雙層坡地重合處使用最高土層且避開屋頂，保留共用材質與陰影', () => {
    const scene = new THREE.Scene(), west = new THREE.Group()
    const terrain = new THREE.Mesh(new THREE.PlaneGeometry(500,500,5,5).rotateX(-Math.PI/2))
    terrain.name = 'terrain'; west.name = 'survey:west'; scene.add(terrain,west)
    for (const name of ['tree-trunk','tree-leaf']) {
      const batch = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(),1)
      batch.name = name; scene.add(batch)
    }
    for (const [name,w,h] of [['LAND/ground0/8',40,41],['EXIT/zone_b/9',40,46],['D2/p_dorm/6',10,56]] as const) {
      const g = new THREE.PlaneGeometry(w,22,w,22).rotateX(-Math.PI/2).translate(-102,h,40)
      const c = new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count*3),3,true)
      for (let i=0;i<c.count;i++) c.setXYZ(i,.03,.05,.02)
      g.setAttribute('color',c)
      const obj = new THREE.Mesh(g); obj.name = name; west.add(obj)
    }
    finishWestForest(scene)
    const points = new Set<string>()
    west.traverse(o => {
      if (o.name !== 'west-slope-trunk') return
      const m = o as THREE.InstancedMesh, transform = new THREE.Matrix4()
      expect(m.material).toBe((scene.getObjectByName('tree-trunk') as THREE.Mesh).material)
      expect(m.castShadow && m.receiveShadow).toBe(true)
      for (let i = 0;i<m.count;i++) {
        m.getMatrixAt(i, transform)
        const [x,y,z] = transform.elements.slice(12,15)
        expect(Math.abs(x + 102)).toBeGreaterThan(6)
        expect(y).toBeGreaterThan(45)
        const id = `${x}/${z}`
        expect(points.has(id)).toBe(false); points.add(id)
      }
    })
    expect(points.size).toBeGreaterThan(5)
  })
})
