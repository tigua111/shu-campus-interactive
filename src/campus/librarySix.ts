import * as THREE from 'three'
import { gunzipSync } from 'three/examples/jsm/libs/fflate.module.js'
import grid from './librarySixGrid.json'
import type { CampusWorld } from './world'
import type { Landing } from './accessWalk'

// p_library / i_library2 share a rotated origin. The dark entrance with the
// opening-hours decal is on F2; i_library4 is the auditorium on F4, NOT F6.
const angle = Math.atan2(16.6, 30.7), c = Math.cos(angle), s = Math.sin(angle)
export const librarySixFloor = 54.4 // F6 (46.55) + west survey datum (7.85)
export const libraryPoint = (u: number, v: number, y = librarySixFloor, yaw = angle): Landing => ({
  x: -111.7 + c*u + s*v, z: -50.3 - s*u + c*v, y, yaw,
})
export function libraryLocal(x: number, z: number) {
  const dx = x + 111.7, dz = z + 50.3
  return { u: c*dx - s*dz, v: s*dx + c*dz }
}
export const libraryDoor = libraryPoint(-.85, -1.08, 38.05, angle - Math.PI/2)
export const libraryOutside = libraryPoint(-.82, -.62, 38.05, angle + Math.PI)
export const libraryInside = libraryPoint(17.4, -19.1)
export const libraryExit = libraryPoint(7.2, -16.8)
export const libraryExits = [libraryExit, libraryPoint(27.65, -16.6)]

// 10 cm samples of the F6 slab (i_library2/8), excluding every triangle
// intersecting the body from 14 cm to 1.98 m above it, including instances.
// u = 0..35 m, v = -42..-10 m. A zero is a wall, furnishing or missing floor.
const cells = gunzipSync(Uint8Array.from(atob(grid.cells), ch => ch.charCodeAt(0)))
function clear(u: number, v: number) {
  const i = Math.floor(u * 10), j = Math.floor((v + 42) * 10)
  return i >= 0 && i < grid.nx && j >= 0 && j < grid.nz && cells[j*grid.nx+i] === 1
}
export function libraryFloor(x: number, z: number, feet?: number) {
  if (feet !== undefined && Math.abs(feet-librarySixFloor) > .75) return
  const {u,v} = libraryLocal(x,z)
  return clear(u,v) ? librarySixFloor : undefined
}
export function libraryBlocked(x: number, z: number, feet: number, radius: number) {
  if (Math.abs(feet-librarySixFloor) < .75) {
    const {u,v} = libraryLocal(x,z)
    if (!clear(u,v)) return true
    const n = Math.ceil(radius * 10)
    for (let i=-n; i<=n; i++) for (let j=-n; j<=n; j++) {
      if (i*i+j*j <= n*n && !clear(u+i/10, v+j/10)) return true
    }
  } else if (Math.abs(feet-38.05) < .95 && x < -100 && z < -34) {
    const {u,v} = libraryLocal(x,z)
    // Glass at u=0, marble returns at v=-1.90. The red mat is outside.
    if (v >= -2.2-radius && v <= 1.15 && u >= -1.9-radius && u < 1.2) {
      return u > -.1-radius || u < -1.55+radius || v < -1.90+radius
    }
    if (v >= 1.15 && v < 16.9 && u >= -1.5 && u <= .8 && u > .45-radius) return true
    if (u >= -.1-radius && u < 35 && v < .3 && v > -41) return true
  }
  return false
}

/** 只保留六樓與最高一段樓梯。共用材質不動，其他樓層不加入場景。 */
function trimInterior(mesh: THREE.Mesh) {
  if (mesh.name.startsWith('L/i_library4/')) return false
  const min = mesh.name.startsWith('L1/i_library/') ? 53.55 : 54.32
  const offset = mesh.matrix.elements[13]
  if (mesh instanceof THREE.InstancedMesh) {
    const matrix = new THREE.Matrix4(), color = new THREE.Color()
    let kept = 0
    for (let i=0; i<mesh.count; i++) {
      mesh.getMatrixAt(i,matrix)
      if (matrix.elements[13]+offset < min) continue
      mesh.setMatrixAt(kept,matrix)
      if (mesh.instanceColor) { mesh.getColorAt(i,color); mesh.setColorAt(kept,color) }
      kept++
    }
    mesh.count = kept
    if (kept) mesh.computeBoundingSphere()
    return kept > 0
  }
  const g=mesh.geometry, index=g.index!, p=g.getAttribute('position')
  const keep: number[] = []
  for (let i=0; i<index.count; i+=3) {
    const a=index.getX(i), b=index.getX(i+1), d=index.getX(i+2)
    if (Math.min(p.getY(a),p.getY(b),p.getY(d))+offset >= min) keep.push(a,b,d)
  }
  if (keep.length && keep.length !== index.count) g.setIndex(keep)
  return keep.length > 0
}

let room: THREE.Group | undefined
export function finishLibrarySix(world: CampusWorld) {
  const west = world.scene.getObjectByName('survey:west')
  if (!west) return
  room = new THREE.Group()
  room.name = 'library-six'
  room.visible = false
  for (const mesh of west.children.slice()) {
    if (!(mesh instanceof THREE.Mesh) || !/^L1?\/i_library[24]?\//.test(mesh.name)) continue
    if (trimInterior(mesh)) room.add(mesh)
    else mesh.removeFromParent()
  }
  // Close the cut at the foot of the retained flight without reintroducing F5.
  const lining = new THREE.MeshLambertMaterial({color:0x918c80, emissive:0x191714})
  const shaft = new THREE.Group()
  shaft.name = 'library-six-stair-linings'
  shaft.position.set(-111.7,0,-50.3)
  shaft.rotation.y=angle
  for (const [u,dir] of [[6.7,-1],[28.2,1]]) {
    const panel = (x:number,y:number,z:number,w:number,h:number,d:number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),lining)
      m.position.set(x,y,z); shaft.add(m)
    }
    panel(u+dir*2.3,53.39,-15.8,5.4,.14,5.6)
    panel(u+dir*4.53,54.08,-15.8,.12,1.43,5.6)
    for (const z of [-18.08,-13.56]) panel(u+dir*2.3,54.02,z,4.65,1.24,.12)
  }
  room.add(shaft)
  // A sign above each actual stair landing faces the main reading hall.
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = 512; canvas.height = 128
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#126553'; ctx.fillRect(0,0,512,128)
    ctx.fillStyle = '#fff'; ctx.font = 'bold 68px sans-serif'; ctx.textAlign = 'center'
    ctx.fillText('樓梯  EXIT  ↓',256,89)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const mat = new THREE.SpriteMaterial({ map: texture, toneMapped: false })
    for (const p of libraryExits) {
      const sign = new THREE.Sprite(mat)
      sign.name = 'library-six-exit-sign'
      const shift=p===libraryExit ? -1.45 : 1.45
      sign.position.set(p.x+c*shift,p.y+2.34,p.z-s*shift)
      sign.scale.set(1.65,.413,1)
      room.add(sign)
    }
  }
  world.scene.add(room)
  world.scene.userData.librarySix = { door: libraryDoor, inside: libraryInside, outside: libraryOutside, exits: libraryExits }
}
export function setLibraryInside(active: boolean) { if (room) room.visible = active }
