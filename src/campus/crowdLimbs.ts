import * as THREE from 'three'
import { loft } from './crowdSurface'

/**
 * Crowd limbs are deliberately kept independent from crowdActor.ts.  Every shape below is
 * built once and then reused by all people; the per-person colours live in the material.
 * The grayscale vertex colours are small cloth/skin/shoe value changes multiplied by the
 * caller's sRGB hex colour, so one geometry can serve every palette entry.
 */

type Point = readonly [number, number, number]
type Radius = readonly [number, number]

interface LimbPair {
  hip: THREE.Group
  knee: THREE.Group
}

interface ArmRig {
  shoulder: THREE.Group
  elbow: THREE.Group
  hand: THREE.Group
}

const geometryCache = new Map<string, THREE.BufferGeometry>()
const materialCache = new Map<number, THREE.MeshLambertMaterial>()

function cachedGeometry(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
  const existing = geometryCache.get(key)
  if (existing) return existing
  const geometry = create()
  geometryCache.set(key, geometry)
  return geometry
}

function bodyMaterial(color: number): THREE.MeshLambertMaterial {
  let value = materialCache.get(color)
  if (!value) {
    value = new THREE.MeshLambertMaterial({
      color,
      vertexColors: true,
      flatShading: false,
    })
    materialCache.set(color, value)
  }
  return value
}

function addMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number, castsShadow = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, bodyMaterial(color))
  mesh.castShadow = castsShadow
  mesh.receiveShadow = false
  parent.add(mesh)
  return mesh
}

/** Small indexed builder used only while populating the module-level geometry cache. */
class GeometryBuilder {
  readonly positions: number[] = []
  readonly colours: number[] = []
  readonly indices: number[] = []

  vertex(x: number, y: number, z: number, value: number): number {
    const index = this.positions.length / 3
    this.positions.push(x, y, z)
    const v = Math.max(0.48, Math.min(1.22, value))
    this.colours.push(v, v, v)
    return index
  }

  finish(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    return geometry
  }
}

/**
 * Adds a smooth tube along an arbitrary polyline.  For vertical tubes radius[0] is x and
 * radius[1] is z; for the shoe's z-directed tubes they become x and y.  More rings than a
 * plain cylinder give the fabric/skin gentle, layered changes rather than a robot primitive.
 */
function appendTube(
  builder: GeometryBuilder,
  points: readonly Point[],
  radii: readonly Radius[],
  radialSegments: number,
  value: number,
  phase: number,
): void {
  if (points.length < 2 || points.length !== radii.length) return

  const centres = points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
  const rings: number[][] = []
  for (let i = 0; i < centres.length; i++) {
    const tangent = new THREE.Vector3()
    if (i === 0) tangent.subVectors(centres[1], centres[0])
    else if (i === centres.length - 1) tangent.subVectors(centres[i], centres[i - 1])
    else tangent.subVectors(centres[i + 1], centres[i - 1])
    tangent.normalize()

    const reference = Math.abs(tangent.y) > 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)
    const basisA = new THREE.Vector3().crossVectors(tangent, reference).normalize()
    const basisB = new THREE.Vector3().crossVectors(tangent, basisA).normalize()
    const ring: number[] = []
    const [radiusA, radiusB] = radii[i]

    for (let j = 0; j < radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      const point = centres[i]
        .clone()
        .addScaledVector(basisA, c * radiusA)
        .addScaledVector(basisB, s * radiusB)
      // A subdued value drift gives folds and leather panels enough separation without faceting normals.
      const radialValue = 0.92 + 0.08 * (0.5 + 0.5 * Math.cos(angle - phase))
      const ringValue = value * (0.985 + 0.018 * Math.sin(i * 1.73 + phase)) * radialValue
      ring.push(builder.vertex(point.x, point.y, point.z, ringValue))
    }
    rings.push(ring)
  }

  for (let i = 0; i < rings.length - 1; i++) {
    const current = rings[i]
    const next = rings[i + 1]
    for (let j = 0; j < radialSegments; j++) {
      const n = (j + 1) % radialSegments
      const a = current[j]
      const b = current[n]
      const c = next[n]
      const d = next[j]
      builder.indices.push(a, b, d, b, c, d)
    }
  }

  const top = builder.vertex(centres[0].x, centres[0].y, centres[0].z, value * 0.98)
  const bottom = builder.vertex(
    centres[centres.length - 1].x,
    centres[centres.length - 1].y,
    centres[centres.length - 1].z,
    value * 0.9,
  )
  for (let j = 0; j < radialSegments; j++) {
    const n = (j + 1) % radialSegments
    builder.indices.push(top, rings[0][n], rings[0][j])
    builder.indices.push(bottom, rings[rings.length - 1][j], rings[rings.length - 1][n])
  }
}

function verticalPoints(startY: number, endY: number, count: number, depthWave: number): Point[] {
  const points: Point[] = []
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    points.push([0, startY + (endY - startY) * t, depthWave * Math.sin(t * Math.PI * 3.2)])
  }
  return points
}

function foldedRadii(start: Radius, end: Radius, count: number, phase: number, foldAmount: number, kneeBulge = 0): Radius[] {
  const radii: Radius[] = []
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1)
    const fold =
      1 + foldAmount * Math.sin(t * Math.PI * 4.25 + phase) + foldAmount * 0.45 * Math.sin(t * Math.PI * 9.5 + phase * 1.6)
    const bulge = 1 + kneeBulge * Math.exp(-Math.pow((t - 0.78) / 0.16, 2))
    radii.push([
      (start[0] + (end[0] - start[0]) * t) * fold * bulge,
      (start[1] + (end[1] - start[1]) * t) * (1 + (fold - 1) * 0.72) * bulge,
    ])
  }
  return radii
}

function legTube(
  key: string,
  startY: number,
  endY: number,
  count: number,
  startRadius: Radius,
  endRadius: Radius,
  phase: number,
  foldAmount: number,
  kneeBulge = 0,
  depthWave = 0.002,
): THREE.BufferGeometry {
  return cachedGeometry(`limb:leg:${key}`, () => {
    const builder = new GeometryBuilder()
    appendTube(
      builder,
      verticalPoints(startY, endY, count, depthWave),
      foldedRadii(startRadius, endRadius, count, phase, foldAmount, kneeBulge).map(([x, z], i) => {
        if (!key.startsWith('pants-thigh') || i >= 4) return [x, z] as Radius
        return [x * [0.71, 0.81, 0.92, 0.99][i], z * [0.64, 0.76, 0.87, 0.95][i]] as Radius
      }),
      14,
      0.98,
      phase,
    )
    return builder.finish()
  })
}

function pantsThigh(teacher: boolean): THREE.BufferGeometry {
  return legTube(
    `pants-thigh:${teacher ? 'teacher' : 'student'}`,
    0.021,
    -0.451,
    19,
    teacher ? [0.089, 0.105] : [0.092, 0.112],
    teacher ? [0.058, 0.073] : [0.063, 0.079],
    teacher ? 0.85 : 0.2,
    teacher ? 0.026 : 0.036,
    0.018,
    0.003,
  )
}

function pantsShin(teacher: boolean): THREE.BufferGeometry {
  return legTube(
    `pants-shin:${teacher ? 'teacher' : 'student'}`,
    0.01,
    -0.427,
    18,
    teacher ? [0.059, 0.075] : [0.064, 0.081],
    teacher ? [0.043, 0.058] : [0.047, 0.062],
    teacher ? 1.3 : 2.1,
    teacher ? 0.022 : 0.03,
    0.028,
    0.002,
  )
}

function runnerShorts(): THREE.BufferGeometry {
  return cachedGeometry('limb:leg:runner-shorts', () => {
    const builder = new GeometryBuilder()
    appendTube(
      builder,
      verticalPoints(0, -0.22, 13, 0.002),
      foldedRadii([0.086, 0.105], [0.068, 0.086], 13, 0.6, 0.038),
      24,
      0.97,
      0.6,
    )
    // The small turned hem is part of this shared geometry, not another draw call.
    appendTube(
      builder,
      [
        [0, -0.198, 0.003],
        [0, -0.211, 0.003],
        [0, -0.225, 0.003],
      ],
      [
        [0.072, 0.089],
        [0.073, 0.09],
        [0.068, 0.086],
      ],
      16,
      0.9,
      1.2,
    )
    return builder.finish()
  })
}

function runnerThighSkin(): THREE.BufferGeometry {
  return legTube('runner-thigh-skin', -0.205, -0.44, 15, [0.066, 0.082], [0.054, 0.069], 1.1, 0.018, 0.055, 0.001)
}

function runnerShinSkin(): THREE.BufferGeometry {
  return legTube('runner-shin-skin', 0.01, -0.427, 18, [0.059, 0.075], [0.043, 0.058], 2.7, 0.018, 0.035, 0.001)
}

function shoeGeometry(teacher: boolean): THREE.BufferGeometry {
  return cachedGeometry(`limb:shoe:${teacher ? 'dress' : 'casual'}`, () => {
    const builder = new GeometryBuilder()
    const zPositions = teacher ? [-0.09, -0.045, 0.015, 0.075, 0.13, 0.18] : [-0.09, -0.055, 0.0, 0.06, 0.12, 0.17, 0.205]
    const points: Point[] = zPositions.map((z) => [0, -0.005, z])
    const radii: Radius[] = zPositions.map((_, i) => {
      if (teacher) {
        const widths = [0.047, 0.06, 0.068, 0.067, 0.055, 0.012]
        const heights = [0.035, 0.041, 0.045, 0.043, 0.035, 0.008]
        return [widths[i], heights[i]]
      }
      const widths = [0.052, 0.064, 0.073, 0.077, 0.07, 0.048, 0.012]
      const heights = [0.036, 0.043, 0.049, 0.05, 0.047, 0.034, 0.008]
      return [widths[i], heights[i]]
    })
    appendTube(builder, points, radii, 20, 0.97, 0.4)

    // Raised rubber outsole: its lower edge is exactly y = -0.055 relative to the ankle.
    const soleZ = teacher ? [-0.092, -0.04, 0.035, 0.11, 0.165] : [-0.095, -0.045, 0.025, 0.095, 0.17, 0.205]
    appendTube(
      builder,
      soleZ.map((z) => [0, -0.039, z]),
      soleZ.map(
        (_, i) =>
          [teacher ? [0.046, 0.061, 0.069, 0.062, 0.034][i] : [0.05, 0.063, 0.074, 0.075, 0.052, 0.018][i], 0.016] as Radius,
      ),
      12,
      0.68,
      1.1,
    )

    if (!teacher) {
      // Three cross-laces and a low tongue are fused into the sneaker geometry.
      for (let i = 0; i < 3; i++) {
        const z = 0.012 + i * 0.039
        appendTube(
          builder,
          [
            [-0.027, 0.043, z],
            [0, 0.048, z + 0.003],
            [0.027, 0.043, z],
          ],
          [
            [0.005, 0.0035],
            [0.005, 0.0035],
            [0.004, 0.003],
          ],
          7,
          1.15,
          0.9 + i,
        )
      }
      appendTube(
        builder,
        [
          [0, 0.044, -0.005],
          [0, 0.049, 0.055],
          [0, 0.042, 0.112],
        ],
        [
          [0.008, 0.004],
          [0.009, 0.004],
          [0.006, 0.003],
        ],
        8,
        1.08,
        1.7,
      )
    } else {
      // A restrained cap seam gives the teacher a leather dress shoe rather than a block.
      appendTube(
        builder,
        [
          [-0.045, 0.036, 0.065],
          [0, 0.042, 0.078],
          [0.045, 0.036, 0.065],
        ],
        [
          [0.0035, 0.0025],
          [0.0035, 0.0025],
          [0.003, 0.002],
        ],
        8,
        0.78,
        0.5,
      )
    }
    return builder.finish()
  })
}

// 圓肩輪廓順著頸側向外下降，袖籠向手肘略彎。共用右袖幾何，左袖繞軸轉半圈。
function sleeveShell(short: boolean) {
  return cachedGeometry('upper' + short, () => {
    const g = loft(
      'deltoid' + short,
      [
        ...((short
          ? [
              [-156, 53, 56, 0, 0.75],
              [-152, 61, 64, 0, 0.8],
              [-141, 62, 66, 0, 1.06],
              [-135, 61, 64, 0, 0.94],
            ]
          : [
              [-348, 6, 6, 0, 0.7],
              [-339, 34, 36, 0, 0.76],
              [-321, 50, 51, 0, 0.93],
              [-303, 56, 56, 0, 1],
              [-275, 57, 60, 0, 0.82],
              [-268, 53, 55, 0, 0.91],
              [-257, 58, 62, 0, 1.12],
              [-237, 59, 65, 0, 0.93],
              [-216, 56, 60, 0, 0.95],
              [-199, 60, 64, 0, 1.05],
              [-175, 59, 65, 0, 0.92],
              [-143, 60, 64, 0, 0.96],
            ]) as [number, number, number, number, number][]),
        [-109, 60, 68],
        [-73, 62, 72],
        [-42, 65, 77],
        [-14, 66, 80],
        [6, 62, 78],
        [23, 55, 71],
        [36, 45, 60],
        [47, 32, 47],
        [55, 19, 29],
        [59, 6, 14],
        [60, 0, 0],
      ],
      16,
    )
    const pos = g.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      const line = Math.min(1, Math.max(0, (y + 0.06) / 0.12))
      pos.setX(i, x - 0.052 * line * line + Math.min(0.032, -y * 0.111))
      pos.setY(i, y - 0.014 * line + Math.cos(z * 53 + x * 37) * Math.max(0, Math.sin(-y * 14 - 1)) * 0.006)
    }
    g.computeVertexNormals()
    return g
  })
}
function forearm(short: boolean) {
  return short
    ? loft(
        'bare',
        [
          [-262, 28, 24],
          [-222, 30, 28],
          [-182, 31, 33],
          [-103, 42, 42],
          [-65, 45, 46],
          [-27, 44, 45],
          [0, 40, 42],
          [17, 34, 37],
          [31, 23, 25],
          [40, 4, 4],
        ],
        14,
      )
    : loft(
        'fabric',
        [
          [-255, 39, 37, 0, 0.68],
          [-249, 43, 41],
          [-220, 44, 42],
          [-214, 43, 40, 0, 0.87],
          [-208, 49, 49, 0, 0.92],
          [-198, 53, 53, 0, 1.04],
          [-180, 52, 52],
          [-168, 50, 50, 0, 0.87],
          [-155, 54, 55],
          [-103, 56, 56],
          [-66, 55, 56, 0, 0.92],
          [-58, 60, 60, 0, 1.04],
          [-43, 59, 59],
          [-33, 54, 54, 0, 0.9],
          [-21, 57, 57],
          [0, 55, 54],
          [21, 48, 46],
          [39, 36, 34],
          [52, 14, 13],
          [53, 1, 1],
        ],
        16,
      )
}
function handGeometry(side: number): THREE.BufferGeometry {
  return cachedGeometry(`limb:hand:${side < 0 ? 'left' : 'right'}`, () => {
    const builder = new GeometryBuilder()
    // Palm is elongated and joined to the finger roots; it is not a separate ball primitive.
    appendTube(
      builder,
      [
        [0, 0.008, 0],
        [0, -0.018, 0.002],
        [0, -0.058, 0.006],
        [0, -0.088, 0.008],
      ],
      [
        [0.032, 0.023],
        [0.041, 0.027],
        [0.043, 0.027],
        [0.032, 0.021],
      ],
      18,
      0.99,
      0.35,
    )

    const fingerX = [-0.03, -0.01, 0.01, 0.03]
    for (let i = 0; i < fingerX.length; i++) {
      const x = fingerX[i]
      const length = i === 0 || i === 3 ? 0.062 : 0.071
      appendTube(
        builder,
        [
          [x, -0.063, 0.008],
          [x * 0.98, -0.092, 0.01],
          [x * 0.96, -0.122, 0.012],
          [x * 0.92, -0.063 - length, 0.011],
        ],
        [
          [0.011, 0.012],
          [0.011, 0.011],
          [0.009, 0.009],
          [0.006, 0.006],
        ],
        10,
        0.98 - i * 0.012,
        0.5 + i,
      )
    }

    // Thumb projects outward and slightly forward (+Z) from the palm, with its own joints.
    const thumb =
      side < 0
        ? ([
            [-0.029, -0.034, 0.015],
            [-0.052, -0.055, 0.026],
            [-0.064, -0.083, 0.031],
          ] as Point[])
        : ([
            [0.029, -0.034, 0.015],
            [0.052, -0.055, 0.026],
            [0.064, -0.083, 0.031],
          ] as Point[])
    appendTube(
      builder,
      thumb,
      [
        [0.017, 0.015],
        [0.014, 0.013],
        [0.009, 0.009],
      ],
      12,
      1.0,
      2.8,
    )
    return builder.finish()
  })
}

/**
 * Build one leg.  The hip joint is exactly x = ±.089 and the ankle is the origin of the
 * shoe's y = -.055 sole.  Thigh and shin both retain the original .44 m animation reach.
 */
export function makeLeg(
  parent: THREE.Group,
  side: number,
  hipHeight: number,
  pants: number,
  skin: number,
  shoes: number,
  runner: boolean,
  teacher: boolean,
): LimbPair {
  const hip = new THREE.Group()
  hip.position.set(side < 0 ? -0.089 : 0.089, hipHeight, 0)

  if (runner) {
    addMesh(hip, runnerShorts(), pants)
    addMesh(hip, runnerThighSkin(), skin)
  } else {
    addMesh(hip, pantsThigh(teacher), pants)
  }

  const knee = new THREE.Group()
  // A tiny outward set keeps the knees from visually kissing at idle without changing the y reach.
  knee.position.set((side < 0 ? -1 : 1) * 0.004, -0.44, 0.001)
  addMesh(knee, runner ? runnerShinSkin() : pantsShin(teacher), runner ? skin : pants)

  addMesh(
    knee,
    runner
      ? loft(
          'bareKnee',
          [
            [-56, 2, 4],
            [-33, 47, 57],
            [0, 59, 72],
            [31, 51, 62],
            [56, 4, 4],
          ],
          14,
        )
      : loft(
          'trousersKnee',
          [
            [-66, 1, 2],
            [-42, 54, 67],
            [0, 64, 78],
            [42, 54, 67],
            [66, 1, 2],
          ],
          14,
        ),
    runner ? skin : pants,
  )
  const ankle = new THREE.Group()
  ankle.position.y = -0.44
  addMesh(ankle, shoeGeometry(teacher), shoes)

  knee.add(ankle)
  hip.add(knee)
  parent.add(hip)
  return { hip, knee }
}

/**
 * Build one arm with a gently open resting line.  The shoulder joint is exactly
 * (side*.196, .488, 0), and the shoulder dome reaches y=.55 without a mirrored scale.
 */
export function makeArm(parent: THREE.Group, side: number, skin: number, sleeve: number, short: boolean): ArmRig {
  const sign = side < 0 ? -1 : 1
  const shoulder = new THREE.Group()
  shoulder.position.set(sign * 0.196, 0.488, 0)

  const upperMesh = addMesh(shoulder, sleeveShell(short), sleeve)
  if (sign < 0) upperMesh.rotation.y = Math.PI
  if (short) {
    const bare = addMesh(
      shoulder,
      loft(
        'bicep',
        [
          [-340, 3, 4],
          [-332, 24, 24],
          [-315, 38, 38],
          [-290, 43, 43],
          [-247, 44, 45],
          [-191, 47, 51],
          [-117, 49, 52],
        ],
        14,
      ),
      skin,
    )
    bare.position.x = sign * 0.027
  }
  const elbow = new THREE.Group()
  elbow.position.set(sign * 0.03, -0.295, 0.006)
  addMesh(elbow, forearm(short), short ? skin : sleeve)

  const hand = new THREE.Group()
  hand.position.set(sign * -0.004, -0.25, 0.008)
  addMesh(hand, handGeometry(sign), skin)

  elbow.add(hand)
  shoulder.add(elbow)
  parent.add(shoulder)
  return { shoulder, elbow, hand }
}
