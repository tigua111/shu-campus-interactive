import * as THREE from 'three'
import { Surface, part, reuse, loft, piping } from './crowdSurface'
import fit from './crowdFit.json'

// 由原創正面材質的五官定位點對齊至平均臉，xyz 為 0.1 mm；共用拓撲，但分別取樣 4 x 3 的圖集。
type Expression = 'relaxed' | 'tense' | 'flinch'
function features(face: number, mood: Expression) {
  return reuse(`features:${face}:${mood}`, () => {
    const s = new Surface(),
      { xyz, tri, ring } = fit
    const jaw = [0.07, -0.07, 0.04, -0.025, -0.05, 0.01, 0.055, -0.06, 0.045, -0.04, 0.02, -0.02][face]
    for (let i = 0; i < xyz.length; i += 3) {
      const x = xyz[i] / 10,
        y = xyz[i + 1] / 10,
        z = xyz[i + 2] / 10
      const px = (x - 2.3 * (1 - y / 155)) * (1 + jaw * (1 - THREE.MathUtils.smoothstep(y, 22, 94))),
        side = Math.min(1, Math.max(0, (Math.abs(px) - 64) / 12))
      const pz = THREE.MathUtils.lerp(z, 18 + (y > 98 ? (y - 98) * 0.55 : 0), side * 0.8)
      // 同一組 UV，依表情移動眉頭、眼瞼與嘴角。每種表情只建立一次網格。
      let py = y
      if (mood !== 'relaxed') {
        const a = Math.abs(px), flinch = mood === 'flinch'
        const weight = (cx: number, cy: number, w: number, h: number) => Math.exp(-(((a - cx) / w) ** 2 + ((y - cy) / h) ** 2))
        py -= (flinch ? 4 : 6) * weight(19, 124, 16, 10)
        py -= (y - 105) * (flinch ? 0.92 : 0.27) * weight(32, 105, 19, 11)
        py -= (flinch ? 6 : 4) * weight(25, 45, 12, 12)
        if (flinch) py -= 4 * weight(0, 25, 25, 16)
      }
      s.v(
        px * 0.001,
        py * 0.001,
        pz * 0.001,
        1.06,
        ((face % 4) + (x + 89) / 178) / 4,
        1 - (Math.floor(face / 4) + (212 - y) / 222) / 3,
      )
    }
    s.t.push(...tri)
    // 延伸下顎到耳後和頭頂，近看側面也有連續的皮膚。
    // 側顏另起一圈取樣，避免邊界的 UV 穿越眼睛或嘴唇。
    let last = ring.map((k) =>
      s.v(s.p[3 * k], s.p[3 * k + 1], s.p[3 * k + 2], 0.92, ((face % 4) + 0.295) / 4, 1 - (Math.floor(face / 4) + 0.63) / 3),
    )
    for (const [rx, ry, z, q] of [
      [1.035, 1.02, 0, 0.85],
      [1.01, 0.97, -37, 0.74],
      [0.81, 0.79, -70, 0.63],
      [0.52, 0.49, -91, 0.55],
      [0, 0, -96, 0.5],
    ]) {
      const next = ring.map((k) => {
        const x = s.p[k * 3],
          y = s.p[k * 3 + 1],
          front = s.p[k * 3 + 2]
        const upper = Math.max(0, (y - 0.093) / 0.063),
          lower = Math.max(0, (0.078 - y) / 0.078)
        return s.v(
          x * rx,
          0.1 + (y - 0.1) * ry + (upper * 0.023 + lower * 0.022) * rx,
          z * 0.001 + front * (upper * 0.68 + lower * 0.27) * Math.max(0, 1 + z / 50),
          q,
          ((face % 4) + 0.295) / 4,
          1 - (Math.floor(face / 4) + 0.63) / 3,
        )
      })
      last.forEach((p, i) => {
        const j = (i + 1) % last.length
        s.quad(last[j], p, next[i], next[j])
      })
      last = next
    }
    const shape = s.bake('face')
    const normal = shape.getAttribute('normal')
    ring.forEach((k, i) => {
      const j = i + xyz.length / 3
      const blended = new THREE.Vector3()
        .fromBufferAttribute(normal, k)
        .add(new THREE.Vector3().fromBufferAttribute(normal, j))
        .normalize()
      normal.setXYZ(k, blended.x, blended.y, blended.z)
      normal.setXYZ(j, blended.x, blended.y, blended.z)
    })
    return shape
  })
}
// 髮際起點沿前額、鬢角及頸後變化，向髮旋聚攏，頂點明度模擬成束髮流。
function haircut(style: number) {
  return reuse('hair' + style, () => {
    const s = new Surface(),
      n = 80,
      rows = 13
    const long = style === 3 || style === 4,
      crop = style === 2,
      partAt = style === 1 ? -0.36 : style === 0 ? 0.3 : 0.02
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      for (let i = 0; i < n; i++) {
        const a = (i / n - 0.5) * Math.PI * 2,
          abs = Math.abs(a),
          front = Math.max(0, Math.cos(a)),
          parting = Math.exp(-Math.pow((a - partAt) * 6, 2))
        const stray = Math.sin(21 * a) + Math.cos(33 * a) * 0.52 + Math.sin(39 * a) * 0.24
        const edge =
          abs < 1.28
            ? THREE.MathUtils.lerp(
                (crop ? 167 : long ? 151 : style === 1 ? 147 : 136) +
                  parting * (crop ? 4 : 14) +
                  Math.sin(a * 4 + style) * 5 +
                  stray * (crop ? 1.3 : 4.4),
                long ? 55 : 91,
                Math.pow(abs / 1.28, 3.8),
              )
            : THREE.MathUtils.lerp(long ? 55 : 91, 30, Math.min(1, (abs - 1.28) * 1.8))
        const bottom = Math.acos((edge - 115) / 122)
        const phi = bottom * (1 - t),
          wobble = 1 + 0.018 * stray + 0.022 * Math.sin(8 * a + 4 * t) - 0.016 * parting
        const sweep = Math.sin(t * Math.PI) * front * (style === 0 ? 0.65 : style === 1 ? -0.74 : 0.22),
          heading = a + sweep
        const width = (long ? 99 : crop ? 91 : 95) * wobble,
          depth = (crop ? 117 : 119) * wobble
        const x = Math.sin(phi) * Math.sin(heading) * width
        const y =
          115 +
          (Math.cos(phi) < 0 ? Math.cos(phi) * 122 : Math.pow(Math.cos(phi), 0.79) * (crop ? 100 : 112)) +
          Math.sin(t * Math.PI) * (stray * 1.1 - 3 * parting)
        const z = -10 + Math.sin(phi) * Math.cos(heading) * depth + front * front * 6
        const shade =
          (0.84 + 0.125 * stray + 0.17 * Math.sin(13 * a + 1.5 * t) + 0.26 * Math.sin(43 * a)) *
          (0.78 + 0.42 * Math.sin(t * Math.PI))
        const k = s.v(x * 0.001, y * 0.001, z * 0.001, Math.max(0.31, shade))
        const prev = i ? k - 1 : k + n - 1
        if (j) s.quad(prev - n, k - n, k, prev)
      }
    }
    // 髮梢內緣收進額頭，不留單薄的懸空切面。
    for (let i = 0; i < n; i++) {
      const k = s.v(s.p[3 * i] * 0.8, s.p[3 * i + 1] + 0.01, s.p[3 * i + 2] * 0.76, 0.45)
      const b = i ? k - 1 : k + n - 1
      s.quad(b, k, i, (i + n - 1) % n)
    }
    return s.bake()
  })
}
function locks(style: number) {
  return reuse('locks' + style, () => {
    const s = new Surface(),
      n = 54,
      rows = 12
    for (let j = 0; j <= rows; j++) {
      const t = j / rows
      for (let i = 0; i <= n; i++) {
        const a = 1.05 + (i / n) * (Math.PI * 2 - 2.1),
          h = style === 4 ? 166 : 53
        const noise = Math.cos(a * 21) + 0.75 * Math.sin(a * 13 + 3 * t)
        const radius = 92 + Math.sin(t * Math.PI) * 8 + noise * 2.3
        const k = s.v(
          Math.sin(a) * radius * 0.001,
          (0.122 + h * 0.001) * (t - 1) + 0.122 + (0.005 * noise + 0.024 * Math.cos(a)) * (1 - t),
          (0.109 * Math.cos(a) - 0.012 - 0.026 * (1 - t)) * (0.98 + 0.04 * noise),
          0.79 + 0.25 * noise,
        )
        if (i && j) s.quad(k - n - 2, k - n - 1, k, k - 1)
      }
    }
    const m = s.p.length / 3
    for (let i = 0; i < m; i++) s.v(s.p[3 * i] * 0.78, s.p[3 * i + 1] + 0.005, s.p[3 * i + 2] * 0.81, 0.52)
    const l = s.t.length
    for (let i = 0; i < l; i += 3) s.t.push(m + s.t[i], m + s.t[i + 2], m + s.t[i + 1])
    for (let i = 0; i < n; i++) s.quad(m + i, m + i + 1, i + 1, i)
    for (let i = 0; i < rows * (n + 1); i += n + 1) {
      s.quad(i, i + n + 1, i + m + n + 1, i + m)
      s.quad(i + n + m, i + n + m + n + 1, i + n + n + 1, i + n)
    }
    return s.bake()
  })
}
function glasses(head: THREE.Group) {
  const frame = 0x312b29
  for (const sign of [-1, 1]) {
    const rim = part(
      head,
      reuse('rim', () => new THREE.TorusGeometry(0.025, 0.00165, 5, 26)),
      frame,
    )
    rim.position.set(0.033 * sign, 0.105, 0.098)
    rim.scale.y = 0.77
    rim.rotation.y = sign * 0.21
    part(
      head,
      piping(
        'temple' + sign,
        [
          [sign * 57, 108, 94],
          [sign * 73, 110, 67],
          [sign * 82, 114, 9],
          [sign * 81, 102, -10],
        ],
        1.55,
      ),
      frame,
    )
  }
  part(
    head,
    piping(
      'bridge',
      [
        [-9, 109, 104],
        [0, 112, 106],
        [9, 109, 104],
      ],
      1.45,
    ),
    frame,
  )
}
export function addHead(parent: THREE.Group, face: number, female: boolean, teacher: boolean, runner: boolean, seed: number) {
  const head = new THREE.Group()
  parent.add(head)
  head.position.set(0, 0.595, 0.019)
  head.scale.set(0.975 + 0.021 * (face % 4), 0.981 + 0.013 * (face % 3), 1)
  const skin = part(head, features(face, 'relaxed'), 0xffffff)
  let expression: Expression = 'relaxed'
  const emote = (next: Expression) => {
    if (next === expression) return
    skin.geometry = features(face, next)
    expression = next
  }
  const style = female ? (runner ? 5 : teacher ? 3 : 3 + ((seed >>> 12) % 3)) : teacher ? 2 : (seed >>> 13) % 3
  const hair = face === 8 ? 0x494645 : face === 11 ? 0x353133 : [0x221e1e, 0x302420, 0x1d1c21, 0x382824][(seed >>> 11) % 4]
  part(head, haircut(style), hair)
  if (style === 3 || style === 4) part(head, locks(style), hair)
  if (style === 5) {
    const tail = part(
      head,
      loft('pony', [
        [-97, 5, 4, -151, 0.7],
        [-60, 28, 21, -143],
        [6, 39, 23, -131],
        [58, 36, 31, -132],
        [101, 39, 36, -121],
        [139, 26, 22, -105],
        [149, 1, 1, -102],
      ]),
      hair,
    )
    tail.rotation.x = 0.1
    const tie = part(
      head,
      reuse('hairtie', () => new THREE.TorusGeometry(0.027, 0.005, 5, 12)),
      0x15161e,
    )
    tie.position.set(0, 0.132, -0.103)
  }
  for (const side of [-1, 1]) {
    const ear = part(
      head,
      loft(
        'ear',
        [
          [56, 2, 3, 6, 0.86],
          [65, 9, 10, 5, 0.93],
          [83, 13, 15, 2, 0.83],
          [107, 11, 14, -3],
          [116, 7, 11, -4],
          [118, 2, 4, -3],
        ],
        12,
      ),
      fit.skin[face],
    )
    ear.position.set(side * 0.077, 0, 0.005)
    ear.rotation.z = -side * 0.078
    const concha = part(
      head,
      reuse('concha', () => new THREE.SphereGeometry(0.008, 8, 6)),
      new THREE.Color(fit.skin[face]).multiplyScalar(0.62).getHex(),
    )
    concha.position.set(side * 0.091, 0.088, 0.012)
    concha.scale.set(0.6, 2.1, 0.83)
  }
  if ((teacher && face !== 9) || (!runner && (seed >>> 9) % 6 === 2)) glasses(head)
  return { head, emote }
}
