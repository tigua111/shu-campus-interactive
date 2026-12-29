import * as THREE from 'three'
import { stairLocal } from './libraryRoute'

// Local axes along and across the library bridge. Both flights meet at v=-.42.
function bridgeLocal(x:number,z:number) {
  const dx=x+111.253, dz=z+46.677
  return {along:.475675*dx+.879621*dz, across:.879621*dx-.475675*dz}
}

// The orange frame in p_library/2 is baked into the same mesh as the roof,
// lift and stairs. Only remove the last diagonal, its foot and the post that
// stands in the middle of the up flight next to the red entrance mat.
export function openLibraryStairhead(frame:THREE.Mesh) {
  const g=frame.geometry, index=g.index, pos=g.getAttribute('position')
  if (!index) return
  const local=(i:number)=>bridgeLocal(pos.getX(i)+frame.position.x,pos.getZ(i)+frame.position.z)
  const inBay=(i:number)=>{
    const h=pos.getY(i)+frame.position.y
    if (h<37.98 || h>40.47) return false
    const {along:a,across:b}=local(i)
    return a> -4.45 && a< -.55 && b> -.38 && b< -.02
  }
  const keep:number[]=[]
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
    if (inBay(a) && inBay(b) && inBay(c)) {
      // Preserve the bridge-side post's vertical face and its roof haunch.
      const us=[local(a).along,local(b).along,local(c).along]
      const h=Math.min(pos.getY(a),pos.getY(b),pos.getY(c))+frame.position.y
      const endFace=us.every(u=>Math.abs(u+.59)<.002) && h>=38.09 && Math.max(pos.getY(a),pos.getY(b),pos.getY(c))+frame.position.y>40
      if (!endFace && (Math.min(...us)< -1 || h<40)) continue
    }
    keep.push(a,b,c)
  }
  g.setIndex(keep)
  // End the raised sill at the retained post. The original tiled platform
  // and the full supporting slab are already underneath it.
  for(let i=0;i<pos.count;i++) {
    const h=pos.getY(i)+frame.position.y
    if (Math.abs(h-37.3)>.002 && Math.abs(h-38.1)>.002) continue
    const {along:a,across:b}=local(i)
    if (Math.abs(a+5.30)>.002 || Math.min(Math.abs(b+.37),Math.abs(b+.03))>.002) continue
    pos.setXYZ(i,pos.getX(i)+4.71*.475675,pos.getY(i),pos.getZ(i)+4.71*.879621)
  }
  pos.needsUpdate=true
  g.computeBoundingSphere()
}

function stairheadFixture(id:number,x:number,y:number,z:number) {
  if (y<37.69 || y>39.3) return false
  const {along:a,across:b}=bridgeLocal(x,z)
  if (b< -.47 || b> -.08 || a< -4.46 || a> -.77) return false
  if (id===12) return Math.abs(y-38.21)<.01 || Math.abs(y-39.25)<.01 || Math.abs(y-37.70)<.01
  // Keep the red stair handrail's round end cap above the flower heads.
  return (id===18 || id===20) && y>38.3 && y<38.8
}

// The first two canopy posts straddle the path, not the stair drop. The low
// glass has one quad per bay; the four steel bars instead span the entire run.
export function openLibraryPassage(scene:THREE.Scene) {
  const get=(id:number)=>scene.getObjectByName(`L/p_library/${id}`)
  const frame=get(2) as THREE.Mesh|undefined
  if (frame) openLibraryStairhead(frame)
  const glass=get(10) as THREE.Mesh|undefined
  if (!glass?.geometry.index) return
  const pos=glass.geometry.getAttribute('position'), index=glass.geometry.index
  const lowerPane=(i:number)=>{
    const h=pos.getY(i)+glass.position.y
    if (h<32.21 || h>32.76) return false
    const {u,v}=stairLocal(pos.getX(i)+glass.position.x,pos.getZ(i)+glass.position.z)
    return u> -1.76 && u<.51 && v> -1.45 && v< -1.37
  }
  const keep:number[]=[]
  for(let i=0;i<index.count;i+=3) {
    const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2)
    if (!(lowerPane(a)&&lowerPane(b)&&lowerPane(c))) keep.push(a,b,c)
  }
  glass.geometry.setIndex(keep)

  const m=new THREE.Matrix4(), world=new THREE.Matrix4(), rgb=new THREE.Color()
  for (const id of [12,13,18,20]) {
    const mesh=get(id) as THREE.InstancedMesh|undefined
    if (!mesh?.isInstancedMesh) continue
    let count=0
    for(let i=0;i<mesh.count;i++) {
      mesh.getMatrixAt(i,m)
      world.multiplyMatrices(mesh.matrix,m)
      const [x,y,z]=world.elements.slice(12,15)
      if (stairheadFixture(id,x,y,z)) continue
      const {u,v}=stairLocal(x,z)
      // Remove only the seat in the opening, including legs and end fittings.
      if (u> -1.4 && u<.2 && v> -2.25 && v< -1.54 && y>31.93 && y<32.85) continue
      if (id===12 && Math.abs(x+108.513)<.01 && Math.abs(z+33.21)<.01 && y>32.18 && y<33.10) {
        // Unit boxes, local X along the rail. Hold the far end fixed.
        const cut=2.4/Math.hypot(world.elements[0],world.elements[2])
        for(let k=0;k<3;k++) {
          m.elements[12+k]+=m.elements[k]*cut/2
          m.elements[k]*=1-cut
        }
      }
      mesh.setMatrixAt(count,m)
      if (mesh.instanceColor && count!==i) {
        mesh.getColorAt(i,rgb)
        mesh.setColorAt(count,rgb)
      }
      count++
    }
    mesh.count=count
    mesh.instanceMatrix.needsUpdate=true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true
    mesh.computeBoundingSphere()
  }
}
