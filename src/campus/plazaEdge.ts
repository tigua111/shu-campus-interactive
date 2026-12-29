import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { deckEnd, deckFront, plazaPoint, terrace } from './plazaWalk'
import type { Rail } from './railCollision'

// Continue zone_c/8 and /10 only along the two exposed sides of the slab.
// Shared centreline for rendering and swept collision, not across the exit.
const edge = [[31.652,deckFront+.10],[deckEnd,deckFront+.10],[deckEnd,-3.99]]
const top = terrace+1.24
export const plazaRails: Rail[] = edge.slice(1).map(([u,v],i) => {
  const a = plazaPoint(edge[i][0],edge[i][1]), b = plazaPoint(u,v)
  return [a.x,top,a.z,b.x,top,b.z,.11]
})

export function finishPlazaEdge(scene: THREE.Scene) {
  const source = (id:number) => scene.getObjectByName(`PLAZA/zone_c/${id}`) as THREE.Mesh | undefined
  const brick = source(8), stone = source(10), steel = source(59)
  if (!brick || !stone || !steel || scene.getObjectByName('plaza:landing-edge')) return
  const group = new THREE.Group()
  group.name = 'plaza:landing-edge'
  const batches = new Map<THREE.Mesh,THREE.BufferGeometry[]>()
  function add(mesh:THREE.Mesh, g:THREE.BufferGeometry) {
    const list = batches.get(mesh) ?? []
    list.push(g)
    batches.set(mesh,list)
  }
  for (const [i,[x,,z,X,,Z]] of plazaRails.entries()) {
    const a = new THREE.Vector3(x,top,z), b = new THREE.Vector3(X,top,Z)
    const length = a.distanceTo(b), mid = a.clone().lerp(b,.5)
    const angle = Math.atan2(z-Z,X-x)
    function panel(mesh:THREE.Mesh, bottom:number, height:number, width:number) {
      const span = length+(i===0 ? width/2 : -width/2)
      const g = new THREE.BoxGeometry(span,height,width)
      const uv = g.getAttribute('uv')
      for (let j=0; j<uv.count; j++) {
        const face = Math.floor(j/4)
        uv.setXY(j,130.06+uv.getX(j)*(face<2 ? width : span),bottom-7.85+uv.getY(j)*(face===2 || face===3 ? width : height))
      }
      g.translate(width/4,0,0).rotateY(angle).translate(mid.x,bottom+height/2,mid.z)
      add(mesh,g)
    }
    panel(brick,22.85,4.32,.20)
    panel(stone,27.17,.10,.30)
    add(steel,new THREE.CylinderGeometry(.035,.035,length+.05,12).rotateZ(Math.PI/2).rotateY(angle).translate(mid.x,top,mid.z))
    const count = Math.ceil(length/1.42)
    for (let j=1; j<=count; j++) {
      const p = a.clone().lerp(b,j/count)
      add(steel,new THREE.CylinderGeometry(.02,.02,.19,10).translate(p.x,top-.095,p.z))
    }
  }
  for (const [source,parts] of batches) {
    const g = mergeGeometries(parts)
    const n = g.getAttribute('position').count
    g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(3*n).fill(1),3))
    const mesh = new THREE.Mesh(g,source.material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    for (const part of parts) part.dispose()
  }
  brick.parent?.add(group)
}
