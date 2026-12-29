import * as THREE from 'three'
import { Batch, canvasTex } from './audPlaza'
import { splitPoint, SPLIT_EDGE, SPLIT_LEN } from './data'
import { signTexture } from './textures'

const shops = ['校園書坊', '手作茶飲', '輕食屋', '便利商店', '咖啡小站', '文具影印', '校園餐坊', '烘焙坊']

/** Four 3 m bays per texture, from sill to the deck above. The lit interiors sit behind tinted glazing. */
export function shopTexture() {
  return canvasTex(1536, 576, (x) => {
    const rect = (color: string, a: number, b: number, w: number, h: number) => {
      x.fillStyle = color
      x.fillRect(a, b, w, h)
    }
    rect('#393735', 0, 0, 1536, 576)
    for (let i = 0; i < 4; i++) {
      const a = i * 384
      const bg = x.createLinearGradient(0, 218, 0, 576)
      bg.addColorStop(0, '#53453c')
      bg.addColorStop(0.28, ['#d5ae76', '#eda448', '#dbc8a7', '#788986'][i])
      bg.addColorStop(0.91, '#5d4e44')
      bg.addColorStop(1, '#adaa9f')
      x.fillStyle = bg
      x.fillRect(a + 10, 215, 364, 361)
      rect('#fff6d0', a + 75, 243, 230, 6)
      for (let j = 0; j < 3; j++) {
        const y = 370 + j * 47
        rect('#51453a', a + 19, y - 41, 175, 42)
        for (let k = 0; k < 12; k++) {
          const h = 15 + ((k * 3 + i * j + 12 * j) % 22)
          rect(['#f2dcb7', '#a66136', '#c6cb9c', '#79939c', '#953e2c'][(k * 3 + i + j) % 5], a + 23 + k * 14, y - h, 11, h)
        }
        rect('#d4c0a4', a + 19, y, 175, 4)
      }
      rect('#72533e', a + 16, 474, 191, 102)
      for (let u = 18; u < 200; u += 12) rect('#947154', a + u, 477, 8, 99)
      rect('#e7d5b4', a + 12, 465, 194, 10)
      for (let u = 0; u < 2; u++) {
        const left = a + 228 + u * 66
        rect('#382e2a', left, 288, 53, 85)
        rect('#faf0d9', left + 3, 291, 47, 79)
        rect('#b45436', left + 7, 299, 38, 12)
        for (let k = 0; k < 5; k++) rect('#74594b', left + 8, 320 + k * 8, 35 - (k % 3) * 5, 3)
      }
      rect('rgba(47,88,101,.28)', a + 10, 216, 364, 360)
      x.fillStyle = 'rgba(203,228,233,.17)'
      x.beginPath()
      x.moveTo(a + 112, 216)
      x.lineTo(a + 212, 216)
      x.lineTo(a + 85, 575)
      x.lineTo(a + 14, 575)
      x.fill()
      for (const u of [8, 109, 206, 364]) rect('#202727', a + u, 216, 9, 360)
      rect('#222628', a, 271, 384, 7)
      rect('#222628', a, 548, 384, 20)
      rect('#d6d1be', a + 230, 408, 5, 62)
      rect('#292928', a + 2, 0, 380, 216)
      for (let v = 6; v < 210; v += 12) rect('#454445', a + 2, v, 380, 2)
      rect('#e6ca8e', a + 12, 209, 360, 4)
    }
  })
}

export function addShopSigns(scene: THREE.Scene, lowAt: (s: number) => number) {
  const frame = new THREE.MeshLambertMaterial({ color: 0x323638 })
  const soffit = new THREE.MeshBasicMaterial({ color: 0x8d9c99 })
  const led = new THREE.MeshBasicMaterial({ color: 0xffefd4 })
  const batch = new Batch()
  for (let i = 0; i < shops.length; i++) {
    const start = 28 + 6 * i,
      end = Math.min(start + 6, SPLIT_LEN - 0.5)
    const p = splitPoint(start, SPLIT_EDGE - 1.83),
      q = splitPoint(end, SPLIT_EDGE - 1.83)
    const x = (p.x + q.x) / 2,
      z = (p.z + q.z) / 2,
      y = lowAt((start + end) / 2) + 3.04
    const yaw = Math.atan2(p.z - q.z, q.x - p.x),
      w = Math.hypot(p.x - q.x, p.z - q.z)
    const f = (u: number, d: number) => [x + u * Math.cos(yaw) + d * Math.sin(yaw), z - u * Math.sin(yaw) + d * Math.cos(yaw)]
    const block = (mat: THREE.Material, u: number, h: number, d: number, width: number, height: number, depth: number) => {
      const [a, b] = f(u, d)
      batch.boxAt(mat, width, height, depth, a, y + h, b, yaw)
    }
    block(frame, 0, 0.15, 0, w, 0.65, 0.16)
    const map = signTexture(shops[i], { color: '#fff6dc', bg: '#373837', w: 768, h: 130, size: 90 })
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 0.53), new THREE.MeshBasicMaterial({ map }))
    plate.rotation.y = yaw
    const [a, b] = f(0, 0.087)
    plate.position.set(a, y + 0.15, b)
    scene.add(plate)
    for (const side of [-1, 1]) {
      const u = (side * w) / 4
      const h = lowAt(start + (side < 0 ? 1.5 : 4.5)) - y + 3
      block(soffit, u, h - 0.1, -0.92, w / 2 - 0.04, 0.03, 1.56)
      block(led, u, h - 0.128, -0.28, 2.3, 0.02, 0.04)
      for (const offset of [-0.7, 0.7]) block(frame, u + offset, h - 0.128, -0.97, 0.054, 0.085, 1.68)
      block(frame, u, h - 1.5, -1.76, 0.085, 3.1, 0.13)
    }
  }
  batch.flush(scene, false)
}
