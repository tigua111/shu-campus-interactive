import * as THREE from 'three'
import { floorAt } from './westWalk'

// The west survey was cut from a much larger hillside. Its upper soil and
// the tunnel planting strip overlap, but the local terrain continues beyond
// both. Only grade the exposed outer band, not the walkable terraces.
const smooth = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t*t*(3-2*t) }
export function joinSlope(x: number, z: number, y: number, base: number) {
  if (y <= base || (z > -10 && z < 44 && x > -181 && x < -145)) return y
  let weight = 1
  if (z < -6) {
    const north = smooth((z + 115) / 18)
    const west = smooth((x + 182) / 29)
    const east = smooth((-47 - x) / 15)
    weight = Math.min(north, east, 1 - (1 - west) * smooth((-z - 6) / 16))
    // A terrace at the back of the library has a hard stone plinth.
    if (x > -143 && x < -80 && z < -90) weight = Math.max(weight,
      smooth((z + 115) / 5) * smooth((x + 143) / 12) * smooth((-80 - x) / 10))
  }
  if (x < -182) weight = Math.min(weight, smooth((x + 216) / 15))
  if (z > 43) {
    const south = smooth((70 - z) / 17)
    weight = Math.min(weight, south, smooth((-35 - x) / 12))
    // Narrow end of the dormitory wing extends beyond the 70 m tile.
    if (x < -133 && x > -164) weight = Math.max(weight, smooth((70 - z) / 4) * smooth((x + 164) / 6) * smooth((-133 - x) / 6))
  }
  return base + (y - base) * weight
}

// Both soil sources have a one metre lattice. Track the highest visible surface
// once per lattice point, not once per triangle, and never use roof heights.
const width = 201, originX = -222, originZ = -122, size = width * 206
const key = (x: number, z: number) => (z - originZ) * width + x - originX
const groundNames = ['LAND/ground0/1', 'LAND/ground0/2', 'LAND/ground0/7', 'LAND/ground0/8', 'EXIT/zone_b/9']
const structures = /^(D2\/p_dorm\/[06]|L\/p_library\/[02]|G\/p_general2\/[04]|ADM\/p_admin2\/[013]|B\/p_broadcast\/[234]|SHOPS\/p_shops2\/0|EXIT\/zone_b\/1[234]|PLAZA\/zone_c\/[07])$/

function blockFootprint(mesh: THREE.Mesh, blocked: Uint8Array) {
  const p = mesh.geometry.getAttribute('position'), idx = mesh.geometry.index!
  const [a,b,c] = [new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()]
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(p, idx.getX(i)).applyMatrix4(mesh.matrix)
    b.fromBufferAttribute(p, idx.getX(i + 1)).applyMatrix4(mesh.matrix)
    c.fromBufferAttribute(p, idx.getX(i + 2)).applyMatrix4(mesh.matrix)
    const bx = b.x-a.x, bz = b.z-a.z, cx = c.x-a.x, cz = c.z-a.z
    const det = bx*cz - bz*cx
    if (Math.abs(det) < .001) continue
    for (let z = Math.ceil(Math.min(a.z,b.z,c.z)); z <= Math.max(a.z,b.z,c.z); z++) {
      for (let x = Math.ceil(Math.min(a.x,b.x,c.x)); x <= Math.max(a.x,b.x,c.x); x++) {
        const u = ((x-a.x)*cz - (z-a.z)*cx) / det, v = ((z-a.z)*bx - (x-a.x)*bz) / det
        if (u >= 0 && v >= 0 && u + v <= 1) blocked[key(x,z)] = 1
      }
    }
  }
}

// Read the actual rendered terrain, including the grid's original tunnel cut.
function baseSampler(terrain: THREE.PlaneGeometry) {
  const { widthSegments: nx, heightSegments: nz } = terrain.parameters
  const pos = terrain.getAttribute('position'), stride = nx + 1
  const x0 = pos.getX(0), z0 = pos.getZ(0)
  const dx = (pos.getX(nx) - x0) / nx, dz = (pos.getZ(nz * stride) - z0) / nz
  return (x: number, z: number) => {
    const fx = (x-x0)/dx, fz = (z-z0)/dz, i = Math.floor(fx), j = Math.floor(fz)
    const k = i + stride*j, u = fx-i, v = fz-j
    return u+v <= 1 ? pos.getY(k)*(1-u-v) + pos.getY(k+1)*u + pos.getY(k+stride)*v
      : pos.getY(k+stride+1)*(u+v-1) + pos.getY(k+1)*(1-v) + pos.getY(k+stride)*(1-u)
  }
}

export function finishWestForest(scene: THREE.Scene) {
  const group = scene.getObjectByName('survey:west')
  const terrain = scene.getObjectByName('terrain') as THREE.Mesh<THREE.PlaneGeometry>
  const trunk = scene.getObjectByName('tree-trunk') as THREE.InstancedMesh
  const crown = scene.getObjectByName('tree-leaf') as THREE.InstancedMesh
  if (!group || !terrain || !trunk || !crown) return
  const base = baseSampler(terrain.geometry)
  const soil = new Float32Array(size), blocked = new Uint8Array(size)
  for (const obj of group.children) if (structures.test(obj.name)) blockFootprint(obj as THREE.Mesh, blocked)
  for (const name of groundNames) {
    const mesh = group.getObjectByName(name) as THREE.Mesh
    if (!mesh) continue
    const g = mesh.geometry, p = g.getAttribute('position'), color = g.getAttribute('color')
    const exit = name === 'EXIT/zone_b/9'
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + mesh.position.x, z = p.getZ(i) + mesh.position.z
      const y = p.getY(i) + mesh.position.y
      const green = exit || color.getY(i) > color.getX(i) * 1.2
      // Keep original paving, stair heads, and the arch over the straight tunnel.
      if (!green || (x > -181 && x < -143 && z > 10 && z < 43) || (x > -140 && z > -45 && z < 19)) continue
      const h = base(x,z)
      const top = joinSlope(x, z, y, h - .18)
      p.setY(i, top - mesh.position.y)
      const u = Math.round(x), v = Math.round(z)
      if (Math.abs(u-x) + Math.abs(v-z) > .002 || top < 29 || top < h - .3) continue
      const k = key(u,v)
      soil[k] = Math.max(soil[k], top, h)
    }
    p.needsUpdate = true
    g.computeVertexNormals()
    g.computeBoundingSphere()
  }

  // Use deterministic jitter. Reuse the original geometry, maps, shading and
  // cell batching. These inaccessible banks are not new walk surfaces.
  let seed = 81663
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) >>> 0) / 4294967296
  const cells = new Map<string, { x:number; y:number; z:number; s:number }[]>()
  const roots = new Uint8Array(size)
  for (let z = -115; z <= 76; z++) for (let x = -215; x <= -35; x++) {
    const k = key(x,z), y = soil[k]
    if (!y || blocked[k] || rand() > .14) continue
    if (x < -183 && z < 43 || z > 16 && z < 43 && x < -140 || z > 7 && z < 20 && x > -157) continue
    if (floorAt(x,z) !== undefined) continue
    let clear = 64, crowded = false
    for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
      const d2 = dx*dx + dz*dz, n = k + dx + dz*width
      if (blocked[n]) clear = Math.min(clear, d2)
      if (d2 < 11 && roots[n]) crowded = true
    }
    if (crowded || clear < 6) continue
    const s = Math.min(1.52 + rand() * .88, Math.sqrt(clear) / 3.1)
    const id = `${Math.floor(x / 65)}:${Math.floor(z / 65)}`
    if (!cells.has(id)) cells.set(id, [])
    cells.get(id)!.push({x,y,z,s})
    roots[k] = 1
  }
  const matrix = new THREE.Matrix4(), rot = new THREE.Quaternion(), up = new THREE.Vector3(0,1,0)
  const pos = new THREE.Vector3(), scale = new THREE.Vector3(), color = new THREE.Color()
  for (const sites of cells.values()) {
    const stems = new THREE.InstancedMesh(trunk.geometry, trunk.material, sites.length)
    const leaves = new THREE.InstancedMesh(crown.geometry, crown.material, sites.length)
    stems.name = 'west-slope-trunk'; leaves.name = 'west-slope-leaf'
    let i=0
    sites.forEach(({x,y,z,s}) => {
      const sy = s * (.93 + rand() * .32), stem = s * (.8 + rand() * .18)
      rot.setFromAxisAngle(up, rand() * Math.PI * 2)
      const light = .54 + rand() * .28
      color.setRGB(light*(.84+rand()*.16), light, light*(.91+rand()*.1))
      // Preserve the random sequence even for crowns clipped by p_tower/12.
      if (x>=-138 && x<=-115 && z<=29 && z>=18 && z<=(x< -129?29:27)) return
      stems.setMatrixAt(i, matrix.compose(pos.set(x, y - .28 + 1.5 * stem, z), rot, scale.set(s,stem,s)))
      leaves.setMatrixAt(i, matrix.compose(pos.set(x, y - .28 + 3 * stem + 1.6 * sy, z), rot, scale.set(1.1*s,sy,1.1*s)))
      leaves.setColorAt(i++,color)
    })
    for (const batch of [stems,leaves]) {
      batch.count=i
      batch.castShadow = batch.receiveShadow = true
      batch.computeBoundingSphere()
      group.add(batch)
    }
  }
}
