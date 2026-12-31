import * as THREE from 'three'
import { APRON_FALL, APRON_LENGTH, gateCos, gateSin, outsideDistance, SIDE_GATE } from './bikeRoute'

/** The survey's steel doors are an overlay on solid concrete, not a hole.
 * Separate only these indexed faces, leaving the original conduits, jambs,
 * other gates and the player's campus boundary intact. */
export function prepareBikeGate(scene: THREE.Scene) {
  const name = 'bike-side-gate'
  const existing = scene.getObjectByName(name)
  if (existing) return existing
  const parts = [1,15,19].map(id => scene.getObjectByName(`AUDWAY/p_walls/${id}`) as THREE.Mesh | undefined)
  if (parts.some(m => !m?.geometry.index)) return
  const slide = new THREE.Group()
  slide.name = name
  const frame = new THREE.Group()
  frame.name = 'bike-side-jambs'
  frame.position.set(SIDE_GATE.x, SIDE_GATE.y, SIDE_GATE.z)
  frame.rotation.y = SIDE_GATE.yaw
  for (const [part, mesh] of parts.entries()) {
    if (!mesh) continue
    const geo = mesh.geometry, ix = geo.index!, pos = geo.getAttribute('position')
    const keep: number[] = [], leaf: number[] = []
    for (let i=0; i<ix.count; i+=3) {
      const tri = [ix.getX(i),ix.getX(i+1),ix.getX(i+2)]
      let lo=Infinity, hi=-Infinity, low=Infinity, high=-Infinity, depth=0
      for (const id of tri) {
        const x=pos.getX(id), z=pos.getZ(id), y=pos.getY(id)-SIDE_GATE.y
        const u=(x-SIDE_GATE.x)*gateCos-(z-SIDE_GATE.z)*gateSin
        lo=Math.min(lo,u); hi=Math.max(hi,u); low=Math.min(low,y); high=Math.max(high,y)
        depth=Math.max(depth, Math.abs(outsideDistance(x,z)))
      }
      const door = part > 0 && lo > -1 && hi < 1 && depth < .18 && high < 2.13
      const backing = part === 0 && lo < .85 && hi > -.85 && depth < .61 && high > -.12 && low < 1.89
      if (door) leaf.push(...tri)
      else if (!backing) keep.push(...tri)
    }
    if (leaf.length) {
      const moving = new THREE.BufferGeometry()
      for (const [key, attr] of Object.entries(geo.attributes)) moving.setAttribute(key,attr)
      moving.setIndex(leaf)
      const door = new THREE.Mesh(moving,mesh.material)
      door.name = `bike-gate-${part}`
      door.castShadow = door.receiveShadow = true
      slide.add(door)
    }
    geo.setIndex(keep)
  }
  const concrete = new THREE.MeshStandardMaterial({color:0x534f48,roughness:.93})
  const edge = new THREE.MeshStandardMaterial({color:0x384346,roughness:.64})
  function block(w:number,h:number,d:number,x:number,y:number,z:number,mat=concrete) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat)
    part.position.set(x,y,z); part.receiveShadow = true
    frame.add(part)
    return part
  }
  for (const s of [-1,1]) block(.26,2.94,.64,s*1.012,.87,.23)
  block(2.15,.38,.66,0,2.16,.235)
  block(2.03,.11,.16,0,1.978,-.105,edge)
  block(2.15,1.04,.60,0,-.535,.245)
  const run = Math.hypot(APRON_LENGTH,APRON_FALL)
  const apron = block(2.02,.1,run,0,-APRON_FALL/2-.049,APRON_LENGTH/2,concrete)
  apron.rotation.x = Math.atan2(APRON_FALL,APRON_LENGTH)
  scene.add(frame,slide)
  return slide
}

export function slideBikeGate(door: THREE.Object3D | undefined, fraction: number) {
  if (!door) return
  const travel = fraction * 1.92
  const inset = -.12 - fraction*.05
  door.position.set(gateCos*travel + gateSin*inset, -.025*travel, -gateSin*travel + gateCos*inset)
}
