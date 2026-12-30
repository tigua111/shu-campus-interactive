import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { loft, piping, part, reuse, Surface, type Ring } from './crowdSurface'
import fit from './crowdFit.json'
import type { CampusRole } from './crowdActor'

/** 以玩家 1.65 m 視高為基準，整體等比縮小約 9%，避免只壓扁身高。 */
export const ADULT_STATURE_SCALE = 0.91

export function appearance(id: number, role: CampusRole, seed: number) {
  const teacher = role === 'teacher',
    runner = role === 'runner'
  const face = teacher ? 8 + ((id * 3) % 4) : [0, 5, 3, 4, 1, 7, 2, 6][(id + Math.floor(id / 8) * 3) % 8]
  const female = (face >= 4 && face < 8) || face >= 10
  const top = teacher ? (female ? 4 : 3) : runner ? 5 : id < 2 ? id : (seed >>> 10) % 3
  const dyes = [
    [0xffffff, 0xbdd2ff, 0xffc3c5, 0xd5efce],
    [0xfffdf9, 0xaecde6, 0xfad3bc, 0xbbd4c5, 0xe8c792, 0xd4c8ed, 0xf7dce4, 0xbac4d4],
    [0xffffff, 0xabb4be, 0xe5eff9, 0xcab4a2],
    [0xe1eeff, 0xfbebe0, 0xf8fafc],
    [0xffebe5, 0xbedfff, 0xedd2da],
    [0xfe9079, 0x5ee1cd, 0xfdd85c, 0xbacfff],
  ][top]
  const dye = id < 2 ? 0xffffff : dyes[(seed >>> 7) % dyes.length]
  const sleeve = new THREE.Color(fit.sleeves[top]).multiply(new THREE.Color(dye)).getHex()
  const pants = teacher ? [0x32353b, 0x35333a, 0x51473e, 0x27303a] : [0x33465b, 0x313337, 0x495968, 0x7b7160, 0x253043, 0x28282b]
  const shoes = teacher ? 0x332c29 : [0xe8e5da, 0x363a40, 0x6e7370, 0xd3cfc2][(seed >>> 14) % 4]
  const height = ((female ? 0.947 : 1.006) + (((seed >>> 18) % 9) - 4) * 0.009) * ADULT_STATURE_SCALE
  const width = ((female ? 0.922 : 1.01) + (((seed >>> 4) % 9) - 4) * 0.015) * ADULT_STATURE_SCALE
  return {
    face,
    female,
    top,
    dye,
    sleeve,
    skin: fit.skin[face],
    pants: pants[(seed >>> 8) % pants.length],
    shoes,
    teacher,
    runner,
    height,
    width,
  }
}
type Outfit = ReturnType<typeof appearance>
function clothing(top: number) {
  return reuse('torso' + top, () => {
    const s = new Surface(),
      n = 20
    const hem = top === 3 ? -32 : top === 5 ? 16 : -13
    const rows: Ring[] = [
      [hem - 1, 132, 75, 0, 0.55],
      [hem, 179, 125, -3, 0.68],
      [hem + 9, 181, 125, -4, 0.94],
      [hem + 43, 178, 122, -2, 0.91],
      [hem + 52, 179, 122, -3, 0.84],
      [hem + 69, 179, 118, -2, 1.04],
      [hem + 83, 176, 116, 0, 0.98],
      [144, 168, 112, 1, 0.89],
      [160, 175, 116, 0, 1],
      [186, 168, 111, 1, 0.96],
      [210, 174, 114, 2, 1.04],
      [254, 169, 112, 3],
      [325, 177, 118, 4],
      [398, 187, 123, 2],
      [448, 191, 120, -3],
      [488, 201, 108, -5],
      [516, 183, 96, -6],
      [534, 162, 88, -6],
      [550, 109, 75, -4],
      [565, 76, 69, -1],
      [568, 49, 51, -2, 0.74],
    ]
    for (const front of [true, false]) {
      rows.forEach(([y, w, d, z = 0, l = 1], j) => {
        for (let i = 0; i <= n; i++) {
          const a = (i / n - 0.5) * Math.PI + (front ? 0 : Math.PI),
            sn = Math.sin(a),
            cs = Math.cos(a)
          const grain = Math.sin(5 * a + 0.037 * y) * Math.sin(3 * a - 0.024 * y) * (y < 258 && y > 80 ? 3 : 1.1)
          const dy = grain * 1.5 - (y > 490 && y < 560 ? Math.abs(sn) * 6 : 0)
          const u = front ? 0.5 + 0.47 * sn * Math.min(1, w / 156) : 0.078 + 0.043 * Math.cos(2 * a + 0.5)
          const v = Math.max(0.015, Math.min(0.988, (566 - y) / (566 - hem)))
          const v2 = v + 0.037 * (1 - v) + Math.max(0, (y - 490) / 76) * 0.075 * Math.abs(sn)
          const k = s.v(
            sn * (w + grain) * 0.001,
            (y + dy) * 0.001,
            (z + cs * (d + grain)) * 0.001,
            l * (0.79 + 0.21 * Math.abs(cs)),
            ((top % 3) + u) / 3,
            1 - (Math.floor(top / 3) + v2) / 2,
          )
          if (j && i) s.quad(k - n - 2, k - n - 1, k, k - 1)
        }
      })
    }
    return s.bake('wear')
  })
}
function pack(upper: THREE.Group, colour: number) {
  const body = part(
    upper,
    reuse('bag', () => new RoundedBoxGeometry(0.3, 0.386, 0.15, 2, 0.055)),
    colour,
  )
  body.position.set(0, 0.276, -0.172)
  body.rotation.x = 0.023
  const pocket = part(
    upper,
    reuse('pocket', () => new RoundedBoxGeometry(0.267, 0.169, 0.064, 2, 0.034)),
    colour,
  )
  pocket.position.set(0, 0.202, -0.25)
  part(
    upper,
    piping(
      'zip',
      [
        [-114, 239, -276],
        [0, 241, -284],
        [114, 239, -276],
      ],
      2.5,
    ),
    0x2c2b29,
  )
  part(
    upper,
    piping(
      'handle',
      [
        [-47, 449, -163],
        [-33, 493, -155],
        [37, 493, -155],
        [49, 449, -163],
      ],
      8,
    ),
    colour,
  )
  for (const sign of [-1, 1]) {
    const strap = part(
      upper,
      piping(
        'bretelle' + sign,
        [
          [98, 429, -142],
          [128, 534, -71],
          [129, 548, 25],
          [118, 499, 90],
          [115, 417, 111],
          [133, 335, 97],
          [171, 220, 49],
          [168, 159, -62],
          [132, 134, -132],
        ].map(([x, y, z]) => [sign * x, y, z]),
        15,
        8,
      ),
      colour,
    )
    strap.scale.x = 1.06
    const adjust = part(
      upper,
      reuse('clip', () => new THREE.BoxGeometry(0.036, 0.044, 0.013)),
      0x303238,
    )
    adjust.position.set(sign * 0.14, 0.334, 0.109)
    adjust.rotation.z = sign * 0.24
  }
}
export function dress(rig: THREE.Group, upper: THREE.Group, o: Outfit, id: number, seed: number) {
  const { skin, top, dye, sleeve, pants, teacher, runner } = o
  const pelvis = part(
    rig,
    loft('waist', [
      [-88, 3, 5, -19, 0.5],
      [-60, 117, 86, -12, 0.66],
      [-33, 162, 107, -6, 0.82],
      [12, 169, 111, -4],
      [92, 158, 102, 0, 0.85],
    ]),
    pants,
  )
  pelvis.position.y = 0.88
  const shirt = part(upper, clothing(top), dye)
  part(
    upper,
    loft('neck', [
      [512, 87, 70, -6, 0.67],
      [558, 61, 59, -5, 0.81],
      [591, 56, 55, -6, 0.81],
      [639, 53, 55, -7, 0.74],
      [687, 48, 53, -3, 0.55],
    ]),
    skin,
  )
  if (top === 0) {
    part(
      upper,
      loft('hood', [
        [422, 22, 15, -121, 0.58],
        [444, 89, 38, -120, 0.77],
        [477, 123, 59, -108],
        [512, 133, 82, -81, 0.91],
        [542, 118, 102, -41, 0.8],
        [561, 107, 100, -40],
        [573, 101, 90, -39, 1.07],
        [581, 88, 76, -32, 0.92],
        [574, 71, 58, -19, 0.7],
        [551, 56, 54, -5, 0.5],
      ]),
      sleeve,
    )
  } else {
    part(
      upper,
      loft('collar', [
        [546, 64, 53, 0, 0.77],
        [556, 68, 63, 1],
        [571, 64, 60, 0],
        [571, 59, 58, 0, 0.7],
      ]),
      [2, 3, 4].includes(top) ? 0xe5ded3 : sleeve,
    )
  }
  if (teacher) {
    for (const k of [-1, 1])
      part(
        upper,
        piping(
          'staff' + k,
          [
            [k * 65, 558, 48],
            [k * 62, 501, 104],
            [k * 45, 411, 128],
            [k * 10, 311, 133],
          ],
          4,
        ),
        0x394f64,
      )
    const badge = part(
      upper,
      reuse('idcard', () => new RoundedBoxGeometry(0.075, 0.093, 0.006, 1, 0.003)),
      0xe4e3dc,
    )
    badge.position.set(0, 0.267, 0.134)
    const strip = part(
      upper,
      reuse('stripe', () => new THREE.BoxGeometry(0.076, 0.021, 0.008)),
      0x8e3541,
    )
    strip.position.set(0, 0.298, 0.135)
  } else if (!runner && id !== 0 && ((seed >>> 6) % 3 !== 0 || id === 1))
    pack(upper, [0x30353b, 0x454c50, 0x806c59, 0x303b4d][(seed >>> 20) % 4])
  return shirt
}
