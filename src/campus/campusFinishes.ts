import * as THREE from 'three'
import type { Building } from './data'
import clay from './surfaces/clay.webp?url'
import stone from './surfaces/stone.webp?url'
import pavers from './surfaces/pavers.webp?url'

const tiles = new Map<string, THREE.Texture>()
export function surface(name: 'clay' | 'stone' | 'pavers') {
  const url = { clay, stone, pavers }[name]
  let t = tiles.get(url)
  if (!t) {
    t = new THREE.TextureLoader().load(url)
    t.colorSpace = THREE.SRGBColorSpace
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = 6
    tiles.set(url, t)
  }
  return t
}

/** The shared world-space grid keeps paving joints aligned across the path and terrace meshes. */
export function paveCampus(g: THREE.BufferGeometry, grey = false) {
  const pos = g.getAttribute('position')
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i)
    uv[i * 2] = (x * 0.873 - z * 0.488) / 3.6
    uv[i * 2 + 1] = (x * 0.488 + z * 0.873) / 3.6
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  const mat = new THREE.MeshLambertMaterial({
    map: surface('pavers'),
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  if (grey) {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(.42,.44,.14))) * vec3(1.51,1.49,1.42);`,
      )
    }
  }
  return mat
}

const masonry = new Map<string, THREE.MeshPhongMaterial>()
export function wallFinish(b: Building) {
  const key = b.style
  if (!['brick', 'whiteOffice', 'whiteTile', 'concrete', 'omTower', 'auditorium', 'glassGreen'].includes(key)) return
  let m = masonry.get(key)
  if (!m) {
    const map = surface(key === 'brick' ? 'clay' : 'stone')
    const colors: Record<string, number> = {
      concrete: 0xbabcc0,
      omTower: 0xc7c3bc,
      glassGreen: 0xc0cece,
      brick: 0xfff7ee,
      whiteOffice: 0xfffefa,
      auditorium: 0xfffcf4,
    }
    m = new THREE.MeshPhongMaterial({
      map,
      color: colors[key] ?? 0xffffff,
      bumpMap: map,
      bumpScale: 0.014,
      specular: 0x090909,
      shininess: 8,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
    masonry.set(key, m)
  }
  return m
}

// A shared four-bay atlas. Each pane has its own blind height, transom and rubber reveal.
const glass = new Map<string, THREE.MeshPhongMaterial>()
function glazing(type: string) {
  const cached = glass.get(type)
  if (cached) return cached
  const c = document.createElement('canvas')
  c.width = 1536
  c.height = 320
  const ctx = c.getContext('2d')!
  const curtain = type === 'glassGreen'
  const red = type === 'auditorium'
  const count = red ? 2 : curtain || type === 'whiteOffice' ? 4 : 3
  ctx.fillStyle = '#292a29'
  ctx.fillRect(0, 0, c.width, c.height)
  for (let j = 0; j < 4; j++) {
    const start = 384 * j
    const w = 354 / count
    ctx.fillStyle = red ? '#831c22' : curtain ? '#afbeb8' : '#bec0b9'
    ctx.fillRect(start + 5, 7, 374, 307)
    ctx.fillStyle = '#2d383b'
    ctx.fillRect(start + 11, 13, 362, 296)
    for (let k = 0; k < count; k++) {
      const x = start + 15 + k * w,
        i = j * count + k
      const sky = ctx.createLinearGradient(x, 16, x + 46, 308)
      sky.addColorStop(0, curtain ? '#618e90' : '#405364')
      sky.addColorStop(0.36, curtain ? '#80b7b4' : '#728e9e')
      sky.addColorStop(0.68, curtain ? '#457d7c' : '#475f68')
      sky.addColorStop(1, curtain ? '#2e5553' : '#203039')
      ctx.fillStyle = sky
      ctx.fillRect(x, 16, w - 4, 287)
      ctx.fillStyle = `rgba(12,18,25,${0.065 * ((i * 7) % 5)})`
      ctx.fillRect(x, 16, w - 4, 287)
      if (!curtain && !red && i % 5 !== 1) {
        const y = [76, 189, 98, 252, 136, 77, 118][i % 7]
        ctx.fillStyle = 'rgba(211,206,191,.46)'
        ctx.fillRect(x, 16, w - 4, y - 16)
        ctx.fillStyle = 'rgba(32,43,48,.26)'
        for (let t = 19; t < y; t += 5) ctx.fillRect(x, t, w - 4, 1.5)
      }
      ctx.fillStyle = 'rgba(229,246,250,.1)'
      ctx.beginPath()
      ctx.moveTo(x, 18)
      ctx.lineTo(x + w * 0.63, 18)
      ctx.lineTo(x, 135)
      ctx.fill()
      if (k) {
        ctx.fillStyle = red ? '#9c2c2e' : '#acb3b0'
        ctx.fillRect(x - 6, 13, 4, 293)
      }
    }
    ctx.fillStyle = '#303b40'
    ctx.fillRect(start + 12, 76, 360, 9)
    ctx.fillStyle = '#b3b8b7'
    ctx.fillRect(start + 12, 76, 360, 4)
    const shade = ctx.createLinearGradient(0, 0, 0, 88)
    shade.addColorStop(0, 'rgba(13,12,12,.76)')
    shade.addColorStop(1, 'rgba(13,12,12,0)')
    ctx.fillStyle = shade
    ctx.fillRect(start, 0, 384, 88)
  }
  const map = new THREE.CanvasTexture(c)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const mat = new THREE.MeshPhongMaterial({ map, specular: 0x3c454a, shininess: 48 })
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float grazing = pow(1. - clamp(dot(normalize(vViewPosition),normal),0.,1.), 3.);
      outgoingLight = mix(outgoingLight, vec3(.35,.47,.57), .4 * grazing);
      #include <opaque_fragment>`,
    )
  }
  glass.set(type, mat)
  return mat
}

/** Instanced projecting sills and cornices, and one indexed window sheet per building. */
export class Elevation {
  private pos: number[] = []
  private uv: number[] = []
  private idx: number[] = []
  private trim: THREE.Matrix4[] = []
  private colors: number[] = []
  constructor(private b: Building) {}

  finishWall(geo: THREE.BufferGeometry, base: number) {
    const { id, style } = this.b
    const brick = style === 'brick',
      hall = style === 'auditorium',
      curtain = style === 'glassGreen'
    const adm = id === 'ADM'
    const pitch = hall ? 5.75 : brick ? 3.9 : curtain ? 4.4 : adm ? 4.2 : 4.6
    const color = hall ? 0x9f3637 : brick ? 0xe0b9a5 : 0xe3e0d7
    const p = geo.getAttribute('position'),
      norm = geo.getAttribute('normal'),
      uv = geo.getAttribute('uv')
    // ExtrudeGeometry emits two consecutive triangles per straight edge, with no bevels.
    for (let i = 0; i < p.count; i += 6) {
      const nx = norm.getX(i),
        nz = norm.getZ(i)
      const origin = p.getX(i) * nx + p.getZ(i) * nz
      let lo = Infinity,
        hi = -Infinity,
        low = Infinity,
        high = -Infinity
      for (let j = i; j < i + 6; j++) {
        const d = p.getX(j) * nz - p.getZ(j) * nx,
          y = p.getY(j)
        lo = Math.min(lo, d)
        hi = Math.max(hi, d)
        low = Math.min(low, y)
        high = Math.max(high, y)
        uv.setXY(j, d / 2.7, (y - base) / 2.7)
      }
      if (hall && nx < -.7) continue // West face is the auditorium’s continuous tall glazing.
      const length = hi - lo
      const first = Math.max(low, adm ? 25.9 : base)
      if (length < 2.45 || high - first < 2.85) continue
      const floors = Math.max(1, Math.round((high - first) / (hall ? 5.85 : adm ? 4.15 : 3.85)))
      const fh = (high - first) / floors
      const n = Math.max(1, Math.round(length / pitch)),
        bay = length / n
      const width = bay * (hall ? 0.25 : curtain ? 0.993 : brick ? 0.64 : style === 'omTower' ? 0.57 : 0.79)
      const relief = (s: number, y: number, w: number, h: number, d: number, tint: number) => {
        const t = origin + d / 2 - 0.017
        const matrix = new THREE.Matrix4().makeRotationY(Math.atan2(nx, nz)).scale(new THREE.Vector3(w, h, d))
        matrix.setPosition(t * nx + s * nz, y, t * nz - s * nx)
        this.trim.push(matrix)
        this.colors.push(tint)
      }
      for (let r = 0; r < floors; r++) {
        const floor = first + r * fh
        const bottom = floor + fh * (curtain ? 0.025 : hall ? 0.29 : 0.24)
        const top = floor + fh * (curtain ? 0.93 : hall ? 0.84 : 0.79)
        if (!brick || r === floors - 1)
          relief((lo + hi) / 2, floor + fh - 0.105, length, 0.19, adm ? 0.56 : 0.23, hall ? 0xd5caba : 0xe4ded3)
        for (let k = 0; k < n; k++) {
          const center = lo + (k + 0.5) * bay
          const variant = (k + r * 3 + i + ((r * k) % 3)) % 4
          const start = this.pos.length / 3
          for (const [u, v] of [
            [0, 0],
            [1, 0],
            [1, 1],
            [0, 1],
          ]) {
            const s = center + (u - 0.5) * width,
              t = origin + 0.032
            this.pos.push(t * nx + s * nz, v ? top : bottom, t * nz - s * nx)
            this.uv.push((variant + 0.004 + u * 0.992) / 4, v)
          }
          this.idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
          if (!curtain) relief(center, bottom - 0.055, width + 0.23, 0.13, brick ? 0.24 : 0.19, color)
          if (brick || adm || hall) relief(center, top + 0.055, width + 0.23, 0.12, adm ? 0.38 : 0.2, color)
          if (adm || curtain)
            relief(center - bay / 2 + 0.08, floor + fh / 2, curtain ? 0.085 : 0.24, fh - 0.19, curtain ? 0.17 : 0.43, color)
        }
      }
    }
  }

  addTo(group: THREE.Group) {
    if (!this.pos.length) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.idx)
    geo.computeVertexNormals()
    const windows = new THREE.Mesh(geo, glazing(this.b.style))
    windows.name = `windows-${this.b.id}`
    windows.receiveShadow = true
    group.add(windows)
    // Use a neutral reflected tone under the ledges instead of the green hillside light.
    const trimMat = new THREE.MeshLambertMaterial()
    trimMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        if (transformDirectionByInverseViewMatrix(normal,viewMatrix).y < -0.85) outgoingLight = diffuseColor.rgb * vec3(.33,.31,.30);
        #include <opaque_fragment>`,
      )
    }
    const trim = new THREE.InstancedMesh(new THREE.BoxGeometry(), trimMat, this.trim.length)
    this.trim.forEach((m, i) => {
      trim.setMatrixAt(i, m)
      trim.setColorAt(i, new THREE.Color(this.colors[i]))
    })
    trim.name = `sills-${this.b.id}`
    trim.castShadow = trim.receiveShadow = true
    group.add(trim)
  }
}
