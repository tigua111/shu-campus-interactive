import * as THREE from 'three'
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js'
import { paveCampus } from './campusFinishes'
import { plazaTileOutline, plazaTileHeight } from './data'

// These points straddle the jagged ends of the she-terrace paving, the foot of
// the timber stair and the radial brick plaza beside the construction hoarding.
export function createPlazaTileGeometry(){
  const shape=new THREE.Shape(plazaTileOutline.map(({x,z})=>new THREE.Vector2(x,-z)))
  const flat=new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2)
  const g=new TessellateModifier(.68,14).modify(flat)
  flat.dispose()
  const p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i)
    p.setY(i,plazaTileHeight(x,z))
  }
  g.computeVertexNormals()
  return g
}
export function finishPlazaTiles(scene:THREE.Scene){
  if(scene.getObjectByName('plaza:tile-gap'))return
  const g=createPlazaTileGeometry(),mesh=new THREE.Mesh(g,paveCampus(g))
  mesh.name='plaza:tile-gap';mesh.receiveShadow=true;scene.add(mesh)
}
