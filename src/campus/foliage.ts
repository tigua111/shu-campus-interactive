import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import atlasUrl from './surfaces/foliage.webp?url'

// Campus-only atlas, repacked from west.bin: leaves231/333, leaves367 and t139.
// Each of the 4x4 cells has a gutter. A shared map keeps the same cutout in both
// the colour and shadow passes; there is no opaque proxy at a distance.
let map: THREE.Texture | undefined
const materials = new Map<string, THREE.MeshStandardMaterial>()
export function plantMaterial(kind: 'leaf' | 'frond' | 'bark' | 'palm' = 'leaf') {
  let material = materials.get(kind)
  if (material) return material
  if (!map) {
    map = new THREE.TextureLoader().load(atlasUrl)
    map.colorSpace = THREE.SRGBColorSpace
    map.flipY = false
    map.name = 'campus-foliage'
  }
  const leaf = kind === 'leaf' || kind === 'frond'
  material = new THREE.MeshStandardMaterial({
    map, color: { leaf: 0xd9e6df, frond: 0x9db495, bark: 0xb3aaa3, palm: 0xc5c3b9 }[kind],
    side: leaf ? THREE.DoubleSide : THREE.FrontSide, alphaTest: leaf ? 0.39 : 0,
    metalness: 0, roughness: leaf ? 0.65 : 0.93, envMapIntensity: 0.64,
  })
  material.name = `campus-${kind}`
  materials.set(kind, material)
  return material
}

const V = THREE.Vector3
const up = new V(0, 1, 0)
const tau = Math.PI * 2

// One continuous UV interval per branch, including the seam at the back.
function wood(a: THREE.Vector3, b: THREE.Vector3, foot: number, tip: number, sides: number, palm = false) {
  const axis = b.clone().sub(a)
  const g = new THREE.CylinderGeometry(tip, foot, axis.length(), sides, 1, true)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (palm ? .76 : .51) + uv.getX(i) * .23, .99 - uv.getY(i) * .48)
  const mid = a.clone().lerp(b, .5)
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, axis.normalize())).translate(mid.x, mid.y, mid.z)
}

export function treeStem(height = 3, radius = .3, palm = false) {
  const base = -height / 2
  if (palm) return wood(new V(0, base, 0), new V(0, -base, 0), radius, radius * .68, 10, true)
  const fork = new V(.04, -base - .46, 0)
  const parts = [wood(new V(0, base - .08, 0), fork, radius, radius * .61, 8),
    wood(fork, new V(-.12, -base + 1.52, .14), radius * .65, .045, 6)]
  for (let i = 0; i < 4; i++) {
    const angle = i * 2.4 + .7
    const origin = fork.clone().addScaledVector(up, i * .21 - .12)
    const end = new V(Math.cos(angle) * 1.22, -base + .78 + i * .3, Math.sin(angle) * 1.22)
    parts.push(wood(origin, end, radius * .42, .028, 4))
  }
  return mergeGeometries(parts)
}

// Four vertices per spray, tilted in space rather than pointing at the camera.
// Rotation, slope and overlapping tiers maintain volume both overhead and below.
class Sprays {
  pos: number[] = []
  uv: number[] = []
  index: number[] = []
  strip(cell: number, rows: [THREE.Vector3, THREE.Vector3][], v0 = .98, v1 = .02) {
    const u = cell % 4, v = Math.floor(cell / 4)
    rows.forEach(([centre, half], i) => {
      const j = this.pos.length / 3
      for (const side of [-1, 1]) {
        this.pos.push(centre.x + side * half.x, centre.y + side * half.y, centre.z + side * half.z)
        this.uv.push((u + (side < 0 ? .02 : .98)) / 4, (v + v0 + (v1 - v0) * i / (rows.length - 1)) / 4)
      }
      if (i) this.index.push(j - 2, j - 1, j, j, j - 1, j + 1)
    })
  }
  patch(cell: number, a: number, r: number, y: number, size: number, lean: number, roll: number) {
    const radial = new V(Math.sin(a), 0, Math.cos(a))
    const centre = radial.clone().multiplyScalar(r).addScaledVector(up, y)
    const width = new V(Math.cos(a), 0, -Math.sin(a))
    const vertical = up.clone().applyAxisAngle(width, lean)
    const axis = width.clone().cross(vertical)
    width.applyAxisAngle(axis, roll).multiplyScalar(size)
    vertical.applyAxisAngle(axis, roll).multiplyScalar(size * .94)
    this.strip(cell, [[centre.clone().sub(vertical), width], [centre.add(vertical), width]])
  }
  finish() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
}

export function crownGeometry(radius: number, style: 'broad' | 'shrub' | 'pine' | 'flower' = 'broad') {
  const s = new Sprays()
  const broad = style === 'broad', pine = style === 'pine'
  const levels = pine ? 4 : broad ? 3 : 2
  for (let k = 0; k < levels; k++) {
    const count = pine ? 7 - k : broad ? 8 - k : 6 - k
    const y = pine ? -.63 + k * .43 : broad ? -.37 + k * .42 : -.21 + k * .49
    const dist = pine ? .61 - k * .155 : broad ? [.58, .65, .45][k] : .47
    for (let i = 0; i < count; i++) {
      const a = tau * i / count + k * 2.37 + .08 * Math.sin(17 * i)
      const h = y + Math.sin(i * 7.8 + k) * .1
      const cell = pine ? (i % 3 === 1 ? 4 : 3) : [1, 0, 3, 1, 4, 0, 3, 7][(i + k * 3) % 8]
      s.patch(cell, a, dist, h, pine ? .47 - .052 * k : broad ? .54 + .06 * Math.cos(i * 4) : .66,
        -.15 - .56 * k + .35 * Math.sin(a * 3), i * 1.37)
    }
  }
  // Crossed interior foliage conceals the tips of the boughs, not the gaps at the edge.
  for (let i = 0; i < 3; i++) s.patch(i === 1 ? 1 : 3, i * 2.1, .02, 0, pine ? .47 : .85, i * .63, .55 * i)
  if (pine) {
    // Narrow vertical sprays connect the leader to the lower whorls even when
    // the more horizontal outer foliage is viewed edge-on.
    for (let i = 0; i < 4; i++) {
      const half = new V(Math.cos(i * .79), 0, Math.sin(i * .79))
      s.strip(i % 2 ? 1 : 3, [[new V(0, -.5, 0), half.clone().multiplyScalar(.65)],
        [new V(0, .46, 0), half.clone().multiplyScalar(.45)], [new V(0, 1.12, 0), half.multiplyScalar(.14)]])
    }
  } else s.patch(0, .3, .06, .67, .49, -.68, .1)
  if (broad) for (let i = 0; i < 9; i++) {
    s.patch(i % 3 === 0 ? 6 : 5, i * 2.4, .85, .33 * Math.sin(i * 4), .32, -.45 + .55 * Math.cos(i), i * .9)
  }
  if (style === 'flower') for (let i = 0; i < 6; i++) s.patch(13, i * 2.4, .75, .47, .29, -.64, i)
  const g = s.finish()
  // A spray represents many small leaves. Vary the light across it to avoid
  // a single flat highlight revealing the rectangle, especially from below.
  const pos = g.getAttribute('position'), normals = g.getAttribute('normal')
  const n = new V(), radial = new V()
  for (let i = 0; i < normals.count; i++) {
    n.fromBufferAttribute(normals, i)
    radial.fromBufferAttribute(pos, i).normalize()
    if (n.dot(radial) < 0) radial.negate()
    n.lerp(radial, .55).normalize()
    normals.setXYZ(i, n.x, n.y, n.z)
  }
  return g.scale(radius, radius, radius)
}

export function hedgeGeometry(width: number, height: number, depth: number) {
  const n = Math.max(1, Math.round(Math.max(width, depth) / height))
  return mergeGeometries(Array.from({ length: n }, (_, i) => {
    const t = (i + .5) / n - .5, alongX = width > depth
    return crownGeometry(.57, 'shrub').rotateY(i * 2.4)
      .scale(alongX ? width / n * 1.3 : width, height, alongX ? depth : depth / n * 1.3)
      .translate(alongX ? t * width : 0, 0, alongX ? 0 : t * depth)
  }))
}

/** The feather palm bends along the spine. Fan palms have a short stalk and a wide blade. */
export function palmGeometry(fan = false) {
  const s = new Sprays()
  const stems = []
  for (let i = 0; i < (fan ? 22 : 17); i++) {
    const a = i * 2.39996
    const d = new V(Math.sin(a), 0, Math.cos(a))
    const half = new V(Math.cos(a), .12 * Math.sin(i * 4), -Math.sin(a))
    if (fan) {
      const angle = -.72 + i * .087 + Math.sin(i * 2) * .13
      const axis = d.clone().multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle))
      const foot = axis.clone().multiplyScalar(.48)
      const width = half.applyAxisAngle(axis, .38 * Math.sin(i * 3.6)).multiplyScalar(.95)
      stems.push(wood(new V(), axis.clone().multiplyScalar(1.28), .038, .017, 4, true))
      s.strip(9, [[foot, width], [axis.clone().multiplyScalar(1.41), width], [axis.multiplyScalar(2.29).addScaledVector(up, -.16), width]])
    } else {
      const high = i / 16
      const reach = 2.5 - 1.42 * high ** 3 + .16 * Math.sin(i * 2)
      const rows: [THREE.Vector3, THREE.Vector3][] = []
      for (let j = 0; j <= 5; j++) {
        const t = j / 5
        const y = t * (1.82 + high) - t * t * (3.21 - high * 2.18)
        rows.push([d.clone().multiplyScalar(t * reach).addScaledVector(up, y), half.clone().multiplyScalar(.58)])
      }
      s.strip(8, rows, 1.97, .02)
    }
  }
  return mergeGeometries([s.finish(), ...stems])
}
