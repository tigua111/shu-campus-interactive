import type * as THREE from 'three'
import { meetNorthGround, northRails } from './audSteps'
import type { Rail } from './railCollision'

// Teacher's p_n1/4 → zone_e/0,1 → zone_e/2,8. The former east pack
// aligned the hall to its 2F doors and the track to its running surface.
// Interpolate the two vertical datums, not the old DEM across this narrow lane.
export const audOutline = [[91.57,-4.18],[102.64,-4.18],[102.64,16],[138,16],[138,-40.7],[144,-40.7],[144,-2],[151,-2],[146,19.6],[143,21],[91.57,21]]
const clamp = (u:number) => Math.max(0,Math.min(1,u))
function datum(x:number) {
  return 7.55 - .19*clamp((x-92)/6) + .15*clamp((x-98)/5) - 2.47*clamp((x-103)/34) - .15*clamp((x-137)/3)
}
// Keep the adjoining terrain below the brickwork, including at the old road ribbon.
export function audBase(x:number,z:number,h:number) {
  if (x<89 || x>153 || z< -43 || z>24) return h
  const west = Math.min(x-90,105-x,z+6.3,23-z)
  const south = Math.min(x-97,145-x,z-11,23-z)
  const east = Math.min(x-134,147-x,z+42.5,23-z)
  const join = Math.min(x-141,153-x,z+3,21-z)
  const mix = clamp(Math.max(west,south,east,join)/1.9)
  const base = 13.38 - .31*clamp((x-94)/16) + .26*clamp((x-131)/7) + datum(x) - .17
  return h + (base-h)*mix
}

// Query the actual imported triangle under a foot, including the raised ramp.
// A 2 m index keeps this independent of the number of campus meshes and NPCs.
type Face = { x:number; z:number; y:number; ux:number; uz:number; uy:number; vx:number; vz:number; vy:number }
const cells = new Map<number,Face[]>()
const key = (i:number,j:number) => i*128+j
export function audFloor(x:number,z:number) {
  if (x<91.5 || x>154 || z< -41 || z>23) return
  const faces = cells.get(key(Math.floor(x/2), Math.floor(z/2)))
  if (!faces) return
  let best = -Infinity
  for (const f of faces) {
    const dx=x-f.x, dz=z-f.z, u=dx*f.ux+dz*f.uz, v=dx*f.vx+dz*f.vz
    if (u>=-1e-5 && v>=-1e-5 && u+v<=1.00001) best=Math.max(best,f.y+u*f.uy+v*f.vy)
  }
  return Number.isFinite(best) ? best : undefined
}
function baseOffset(x:number,y:number,z:number,net:boolean) {
  const edge=Math.max(clamp((z-5)/9),clamp((x-132)/3)*clamp((z+43)/10),clamp((104-x)/3)*clamp((z+5)/5))
  const taper=net || (x>138.8 && z>-5 && y<25.3) ? 1 : clamp((26.2-y)/3.8)
  return (datum(x)-7.91)*edge*taper
}
export function fitAudWay(east:THREE.Group) {
  cells.clear()
  for (const mesh of east.children as THREE.Mesh[]) {
    const g=mesh.geometry, p=g.getAttribute('position')
    if (mesh.name.startsWith('A/p_hall/') && 'isInstancedMesh' in mesh) {
      const inst=mesh as THREE.InstancedMesh, m=inst.instanceMatrix.array
      // Fence rails, stair elements and low plants are separate instances in east.bin.
      for (let i=0;i<inst.count;i++) {
        const k=i*16+12, x=m[k]*mesh.scale.x+mesh.position.x, z=m[k+2]*mesh.scale.z+mesh.position.z
        m[k+1]+=baseOffset(x,m[k+1]+mesh.position.y,z,false)
      }
      inst.instanceMatrix.needsUpdate=true
      inst.computeBoundingSphere()
    } else if (mesh.name.startsWith('A/p_hall/')) {
      // Lower only the hanging foundations, service stairs and mesh fence;
      // retain the front terrace, north crossing, high windows and roof.
      for (let i=0;i<p.count;i++) {
        const x=p.getX(i)*mesh.scale.x+mesh.position.x, z=p.getZ(i)*mesh.scale.z+mesh.position.z
        const y=p.getY(i)+mesh.position.y
        const dy=baseOffset(x,y,z,mesh.name==='A/p_hall/7')
        if (dy) p.setY(i,p.getY(i)+dy)
      }
      p.needsUpdate=true
      g.computeBoundingSphere()
    }
    if (!/^AUDWAY\/(zone_e\/(0|1|2|8)|p_n1\/4)$/.test(mesh.name)) continue
    const index=g.index!
    for (let k=0;k<index.count;k+=3) {
      const a=index.getX(k), b=index.getX(k+1), c=index.getX(k+2)
      const x=p.getX(a), y=p.getY(a), z=p.getZ(a)
      const bx=p.getX(b)-x,bz=p.getZ(b)-z,cx=p.getX(c)-x,cz=p.getZ(c)-z
      const det=bx*cz-bz*cx, uy=p.getY(b)-y,vy=p.getY(c)-y
      if (Math.abs(det)<1e-7 || Math.abs(uy*cz-vy*bz)>.45*Math.abs(det) || Math.abs(vy*bx-uy*cx)>.45*Math.abs(det)) continue
      const f={x,y,z,ux:cz/det,uz:-cx/det,uy,vx:-bz/det,vz:bx/det,vy}
      for (let i=Math.floor((x+Math.min(0,bx,cx))/2);i<=Math.floor((x+Math.max(0,bx,cx))/2);i++) {
        for (let j=Math.floor((z+Math.min(0,bz,cz))/2);j<=Math.floor((z+Math.max(0,bz,cz))/2);j++) {
          const id=key(i,j)
          if (!cells.has(id)) cells.set(id,[])
          cells.get(id)!.push(f)
        }
      }
    }
  }
  meetNorthGround(east)
}

// Corresponding p_hall ground solids. Stair plinths project past the OSM wall.
export const audSolids = [
  [100.15,15.9,111.05,18.32],[115.6,16.1,122.65,17.67],[127,16,138.75,18.4],
  [134.9,-26.1,139.92,16.55],[134.9,-43.9,137.48,-26],[137.45,-33.6,139.58,-26],
]
export const audRails: Rail[] = [
  ...northRails,
  // zone_e/34: top landing opens to the east, with a separate lower passage to the west.
  [141.827,19.72,-2.065,143.59,19.72,-2.065,.025],
  [141.827,19.72,-2.065,141.827,19.72,-.205,.025],
  [141.827,19.72,-.205,141.827,19.07,14.16,.025],
  [143.615,19.72,.04,143.615,19.07,14.16,.025],
  [143.709,19.72,14.6,143.709,19.72,20.38,.025],
  [141.239,19.1,20.165,143.709,19.72,20.38,.025],
  // Outer wall and wire screen, p_walls/1,5. Follow the bends rather than a bounding box.
  [87.7,22.05,18.76,91.25,21.98,21.21,.2],
  [91.25,21.98,21.21,96.17,21.8,21.005,.2],
  [96.17,21.8,21.005,114.4,20.82,20.85,.2],
  [114.4,20.82,20.85,118.27,20.5,22.37,.2],
  [118.27,20.5,22.37,118.27,20.5,21.635,.08],
  [118.27,20.5,21.635,139.2,19.2,21.635,.08],
  [143.3,19.2,14.39,143.24,19.2,19.74,.13],
]
