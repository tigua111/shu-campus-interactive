import * as THREE from 'three'
import faceURL from '../assets/campus-faces.webp'
import wearURL from '../assets/campus-wear.webp'

const cache = new Map<string, THREE.BufferGeometry>()
const shades = new Map<number, THREE.MeshLambertMaterial>()
export function reuse(key: string, build: () => THREE.BufferGeometry) {
  let shape = cache.get(key)
  if (!shape) {
    shape = build()
    cache.set(key, shape)
  }
  return shape
}
export function part(parent: THREE.Object3D, shape: THREE.BufferGeometry, hex: number) {
  let shade = shades.get(hex)
  if (!shade) {
    shade = new THREE.MeshLambertMaterial({ color: hex })
    shades.set(hex, shade)
  }
  const mesh = new THREE.Mesh(shape, shade)
  parent.add(mesh)
  return mesh
}
// 圖集由所有角色共用，只有瀏覽器的 InstancedMesh 需載入圖片。
export function wardrobeMaterials() {
  const loader = new THREE.TextureLoader()
  function fabric(vertexColors: boolean, url?: string) {
    const map = url ? loader.load(url) : null
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace
      map.anisotropy = 4
    }
    const m = new THREE.MeshLambertMaterial({ vertexColors, map, toneMapped: false })
    // 保留場景的日照方向，但增加散射補光，避免眉眼在背光時落成整片黑色。
    m.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `outgoingLight = 0.68 * outgoingLight + 0.42 * diffuseColor.rgb;
        #include <opaque_fragment>`,
      )
    }
    return m
  }
  const plain = fabric(false),
    shaded = fabric(true),
    face = fabric(true, faceURL),
    wear = fabric(true, wearURL)
  return (g: THREE.BufferGeometry) =>
    g.userData.atlas === 'face' ? face : g.userData.atlas === 'wear' ? wear : g.hasAttribute('color') ? shaded : plain
}

export class Surface {
  p: number[] = []
  rgb: number[] = []
  uv: number[] = []
  t: number[] = []
  v(x: number, y: number, z: number, l = 1, u = 0, v = 0) {
    this.p.push(x, y, z)
    this.rgb.push(l, l, l)
    this.uv.push(u, v)
    return this.p.length / 3 - 1
  }
  quad(a: number, b: number, c: number, d: number) {
    this.t.push(a, b, c, a, c, d)
  }
  bake(atlas?: string) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3))
    if (atlas) {
      g.userData.atlas = atlas
      g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    }
    g.setIndex(this.t)
    g.computeVertexNormals()
    return g
  }
}
// 剖面：[高度、半寬、半厚、前後偏移、明暗]，單位 mm，由下而上。
export type Ring = [number, number, number, number?, number?]
export function loft(key: string, rows: Ring[], segments = 20) {
  return reuse(key, () => {
    const s = new Surface()
    rows.forEach(([y, x, z, off = 0, l = 1], j) => {
      for (let i = 0; i < segments; i++) {
        const a = (i * Math.PI * 2) / segments,
          n = s.v(x * Math.sin(a) * 0.001, y * 0.001, (off + z * Math.cos(a)) * 0.001, l)
        const b = i === 0 ? n + segments - 1 : n - 1
        if (j) s.quad(b - segments, n - segments, n, b)
      }
    })
    return s.bake()
  })
}
export function piping(key: string, points: number[][], r: number, sides = 6) {
  return reuse(
    key,
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x * 0.001, y * 0.001, z * 0.001))),
        points.length * 2,
        r * 0.001,
        sides,
        false,
      ),
  )
}
