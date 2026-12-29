import * as THREE from 'three'
import { crownGeometry, plantMaterial } from './foliage'
import { Batch, meterBox } from './audPlaza'
import { DECK_H } from './data'
import { signTexture } from './textures'
import { surface } from './campusFinishes'

const frame = new THREE.MeshLambertMaterial({ color: 0x474548 })
const metal = new THREE.MeshPhongMaterial({ color: 0xbdbfba, shininess: 26 })
const lights = new THREE.MeshBasicMaterial({ color: 0xfff2d2 })
const ceiling = new THREE.MeshBasicMaterial({ color: 0xb6afa4 })
const glass = new THREE.MeshPhongMaterial({ color: 0x476675, emissive: 0x0b171b, specular: 0x8b9eaa, shininess: 40 })

function letters(
  group: THREE.Group,
  title: string,
  sub: string,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  color: string,
  bg?: string,
) {
  const map = signTexture(title, { sub, color, bg, w: 1024, h: 224, size: 119 })
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, transparent: true }))
  sign.position.set(x, y, z)
  group.add(sign)
}

export function addEntry(g: THREE.Group) {
  const b = new Batch()
  b.boxAt(ceiling, 7, 0.05, 5, 0, 4.34, 0)
  b.boxAt(frame, 7.04, 0.13, 5.04, 0, 4.85, 0)
  b.boxAt(frame, 7.04, 0.1, 5.04, 0, 4.36, 0)
  letters(g, '行政大樓', 'ADMINISTRATION BUILDING', 3.65, 0.8, 0, 4.54, 2.545, '#f1e5c9', '#4d443e')
  for (const dx of [-2.4, -0.8, 0.8, 2.4]) {
    for (const dz of [-1, 1]) b.boxAt(lights, 0.4, 0.06, 0.22, dx, 4.3, dz)
  }
  // The central return in the building footprint projects 1.7 m past the adjoining wall.
  // Two separate panels follow this step, rather than floating a single flat entrance over it.
  for (const [x, w, z] of [
    [-1.8, 3.14, -0.2],
    [1.97, 4.1, -1.84],
  ]) {
    b.boxAt(frame, w, 4.29, 0.23, x, 2.14, z)
    for (let i = 0; i < 4; i++) {
      const mid = x + ((i - 1.5) * w) / 4
      b.boxAt(glass, w / 4 - 0.08, 2.8, 0.047, mid, 1.5, z + 0.13)
      b.boxAt(glass, w / 4 - 0.08, 0.83, 0.047, mid, 3.41, z + 0.13)
      b.boxAt(metal, w / 4 - 0.075, 0.055, 0.04, mid, 1.15, z + 0.15)
    }
    b.boxAt(metal, w, 0.12, 0.18, x, 2.98, z + 0.13)
    for (const k of [-1, 1]) b.boxAt(metal, 0.045, 0.68, 0.12, x + k * 0.115, 1.34, z + 0.21)
  }
  b.boxAt(frame, 0.32, 4.3, 1.95, -0.14, 2.15, -0.99)
  b.flush(g)
}

/** Open-sided glazed gallery. Mullions land on the existing supports, not on the stairs between them. */
export function addRoundFront(g: THREE.Group) {
  const b = new Batch()
  const base = DECK_H
  const aqua = new THREE.MeshPhongMaterial({
    color: 0x77a8ae,
    specular: 0xbedde2,
    shininess: 49,
    transparent: true,
    side: THREE.DoubleSide,
    opacity: 0.63,
    depthWrite: false,
  })
  const white = new THREE.MeshLambertMaterial({ color: 0xf1eae1 })
  const n = 32
  const curve = (r: number, y: number, h: number, d: number, m: THREE.Material) => {
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * (i + 0.5)) / n
      b.boxAt(m, 2 * r * Math.tan(Math.PI / (2 * n)) + 0.012, h, d, r * Math.cos(a), base + y, r * Math.sin(a), Math.PI / 2 - a)
    }
  }
  curve(11.8, 3.51, 0.85, 0.16, white)
  curve(11.89, 3.14, 0.086, 0.095, frame)
  curve(11.89, 3.89, 0.1, 0.095, metal)
  curve(10.4, 2.76, 1.08, 0.06, aqua)
  curve(10.4, 2.21, 0.085, 0.12, frame)
  curve(10.4, 3.28, 0.095, 0.12, frame)
  for (let i = 0; i <= 28; i++) {
    const a = (i * Math.PI) / 28
    b.boxAt(frame, 0.07, 1.1, 0.12, 10.4 * Math.cos(a), base + 2.75, 10.4 * Math.sin(a), Math.PI / 2 - a)
    b.boxAt(ceiling, 0.086, 0.11, 5.75, 8.86 * Math.cos(a), base + 3.29, 8.86 * Math.sin(a), Math.PI / 2 - a)
    if (i % 2) b.boxAt(lights, 0.2, 0.055, 0.22, 9.5 * Math.cos(a), base + 3.215, 9.5 * Math.sin(a))
  }
  // 圓形店面：留正中兩扇門的通行淨寬，櫥窗沿圓弧向教學棟收回。
  const smoked = new THREE.MeshPhongMaterial({
    color: 0x35545d,
    transparent: true,
    opacity: 0.81,
    side: THREE.DoubleSide,
    shininess: 55,
  })
  const belt = new THREE.MeshLambertMaterial({ color: 0x753c2b })
  const back = new THREE.MeshBasicMaterial({ color: 0x263237 })
  const R = 5.75,
    z0 = -6.48,
    segments = 24
  const part = Math.PI / segments
  b.boxAt(back, 11.6, 3.95, 0.14, 0, base + 1.97, -6.25)
  for (let i = 0; i < segments; i++) {
    const a = (i + 0.5) * part,
      x = R * Math.sin(a - Math.PI / 2),
      z = z0 + R * Math.sin(a),
      angle = a - Math.PI / 2
    const w = 2 * R * Math.tan(part / 2) + 0.012
    const panel = (mat: THREE.Material, y: number, h: number, d: number) => b.boxAt(mat, w, h, d, x, base + y, z, angle)
    if (i < 10 || i >= 14) {
      panel(smoked, 1.55, 3.1, 0.055)
      panel(frame, 0.14, 0.28, 0.14)
      for (const u of [-1, 1])
        b.boxAt(
          frame,
          0.042,
          3.08,
          0.12,
          x + u * w * 0.5 * Math.cos(angle),
          base + 1.54,
          z - u * w * 0.5 * Math.sin(angle),
          angle,
        )
    }
    panel(belt, 3.17, 0.37, 0.23)
    panel(frame, 3.62, 0.6, 0.23)
    for (const y of [3.4, 3.56, 3.72, 3.88]) panel(metal, y, 0.055, 0.32)
  }
  const lid = new THREE.CylinderGeometry(R + 0.04, R + 0.04, 0.19, 40, 1, false, -Math.PI / 2, Math.PI)
  b.add(ceiling, lid.translate(0, base + 3.9, z0))
  for (const x of [-3.75, -2.25, 2.25, 3.75]) {
    const z = z0 + Math.sqrt((R - 1.06) ** 2 - x * x)
    b.add(metal, new THREE.CylinderGeometry(0.45, 0.45, 0.07, 16).translate(x, base + 0.85, z))
    b.add(metal, new THREE.CylinderGeometry(0.058, 0.058, 0.82, 8).translate(x, base + 0.41, z))
    b.add(metal, new THREE.CylinderGeometry(0.28, 0.32, 0.05, 10).translate(x, base + 0.04, z))
  }
  b.flush(g, false)
}

export function canopyRibs(g: THREE.Group, radius: number, span: number, width: number) {
  const ribs = new Batch()
  const light = new THREE.MeshBasicMaterial({ color: 0xeae9e3 })
  for (let i = 0; i <= 6; i++) {
    const hoop = new THREE.TorusGeometry(radius - 0.06, 0.047, 6, 24, span * 2)
    hoop.rotateZ(Math.PI / 2 - span)
    hoop.rotateY(Math.PI / 2)
    ribs.add(light, hoop.translate(width * (i / 6 - 0.5), 4.2 - radius, 0))
  }
  for (const k of [-1, 1])
    ribs.boxAt(light, width, 0.12, 0.14, 0, 4.2 - radius + radius * Math.cos(span), k * radius * Math.sin(span))
  ribs.flush(g, false)
}

export function readingStatue(g: THREE.Group) {
  const b = new Batch()
  const bronze = new THREE.MeshPhongMaterial({ color: 0x53766a, specular: 0x81998e, shininess: 18 })
  const wood = new THREE.MeshLambertMaterial({ color: 0x784331 })
  const bush = plantMaterial()
  const stone = new THREE.MeshLambertMaterial({ map: surface('stone'), color: 0x595d61 })
  const ellipsoid = (x: number, y: number, z: number, w: number, h: number, d: number) =>
    b.add(bronze, new THREE.SphereGeometry(1, 16, 10).scale(w, h, d).translate(x, y, z))
  const rod = (a: number[], c: number[], r: number) => b.rod(bronze, new THREE.Vector3(...a), new THREE.Vector3(...c), r, 12)
  b.add(stone, meterBox(1.9, 0.62, 1.1, 1.8).translate(-0.44, 1.59, -0.25))
  ellipsoid(-0.53, 2.39, -0.28, 0.38, 0.63, 0.26)
  ellipsoid(-0.53, 3.14, -0.2, 0.232, 0.3, 0.24)
  ellipsoid(-0.51, 3.07, 0.016, 0.069, 0.075, 0.059)
  rod([-0.53, 2.76, -0.25], [-0.53, 2.94, -0.23], 0.13)
  for (const s of [-1, 1]) {
    const k = -0.53 + s * 0.19
    rod([k, 1.98, -0.28], [k + 0.1, 2.03, 0.51], 0.16)
    rod([k + 0.1, 2.03, 0.51], [k + 0.28, 1.4, 0.69], 0.125)
    ellipsoid(k + 0.27, 1.4, 0.77, 0.126, 0.084, 0.21)
    rod([-0.53 + s * 0.32, 2.7, -0.29], [-0.53 + s * 0.42, 2.31, 0.02], 0.102)
    rod([-0.53 + s * 0.42, 2.31, 0.02], [-0.53 + s * 0.36, 2.44, 0.41], 0.086)
    b.add(
      bronze,
      new THREE.BoxGeometry(0.43, 0.055, 0.46)
        .rotateX(0.55)
        .rotateZ(s * 0.15)
        .translate(-0.53 + s * 0.215, 2.43, 0.41),
    )
  }
  for (let i = 0; i < 24; i++) {
    const x = (i - 11.5) * 0.21
    b.boxAt(wood, 0.191, 3.42, 0.2, x, 1.85, -1.59)
    b.add(bush, crownGeometry(.21, 'shrub').rotateY(i).translate(x, 1.55 + 0.05 * Math.cos(i), -1.27))
  }
  letters(g, '世新大學', '', 2.32, 0.57, 0.46, 3.12, -1.47, '#d34c3b')
  b.flush(g)
}

export function addAdminStair(g: THREE.Group) {
  const batch = new Batch()
  const plaster = new THREE.MeshLambertMaterial({ map: surface('stone') })
  const outline = new THREE.MeshLambertMaterial({ color: 0xf5f1ec })
  batch.boxAt(plaster, 3.15, 17.6, 0.6, -8.9, 8.13, 0.39, 0, 2.7)
  batch.boxAt(glass, 3.45, 17.6, 0.39, -5.58, 8.13, 0.37)
  for (let j = 0; j <= 4; j++) batch.boxAt(outline, 0.094, 17.6, 0.14, -7.27 + j * 0.846, 8.13, 0.64)
  for (let j = 0; j <= 8; j++) batch.boxAt(outline, 3.52, 0.118, 0.14, -5.58, -0.34 + j * 2.14, 0.64)
  const map = signTexture('行政大樓', { color: '#a31a23', vertical: true, w: 256, h: 1280, size: 205 })
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 6.2), new THREE.MeshBasicMaterial({ map, transparent: true }))
  sign.position.set(-8.86, 11.4, 0.712)
  g.add(sign)
  batch.flush(g)
}
