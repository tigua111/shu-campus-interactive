import * as THREE from 'three'
import type { Rail } from './railCollision'
import type { CampusWorld } from './world'
import canopy from './yardCanopy.json'

// p_yard/4,13,14 from the original survey, in mm. The court pack included
// only the statue portion of p_yard and missed the two connected barrel roofs.
function underRoof(x:number,z:number,margin:number) {
  const u=.974*(x+46.86)-.226*(z+51.81), v=.226*(x+46.86)+.974*(z+51.81)
  return u> -margin && u<24.5+margin && v> -margin && v<2.72+margin ||
    u>13.3-margin && u<18.4+margin && v>2.6-margin && v<8.9+margin
}
function trimYard(world:CampusWorld) {
  const m=new THREE.Matrix4(),color=new THREE.Color()
  for(const obj of world.scene.children) {
    if(obj.name!=='tree-trunk' && obj.name!=='tree-leaf') continue
    const trees=obj as THREE.InstancedMesh
    let n=0
    for(let i=0;i<trees.count;i++) {
      trees.getMatrixAt(i,m)
      const x=m.elements[12],z=m.elements[14]
      if(underRoof(x,z,1.85)) {
        if(obj.name==='tree-trunk') {
          const index=world.obstacles.findIndex(o=>Math.hypot(o.x-x,o.z-z)<.01)
          if(index>=0) world.obstacles.splice(index,1)
        }
        continue
      }
      if(i!==n) {
        trees.setMatrixAt(n,m)
        if(trees.instanceColor) { trees.getColorAt(i,color); trees.setColorAt(n,color) }
      }
      n++
    }
    if(n===trees.count) continue
    trees.count=n
    trees.instanceMatrix.needsUpdate=true
    if(trees.instanceColor) trees.instanceColor.needsUpdate=true
    trees.computeBoundingSphere()
  }
  // The grassy wedge and the underlying bank share a crest but not vertices.
  for(const j of [8,33]) {
    const mesh=world.scene.getObjectByName(`SE/zone_d/${j}`) as THREE.Mesh
    if(!mesh) continue
    const p=mesh.geometry.attributes.position,col=mesh.geometry.attributes.color
    const v=new THREE.Vector3(),inverse=mesh.matrix.clone().invert()
    const riser=new Uint8Array(p.count)
    for(let i=0;i<p.count;i++) {
      v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrix)
      if(j===8 && v.x>27 && v.x<36.6 && v.z> -48 && v.z< -27 && v.y>=22.17 && v.y<22.51) {
        riser[i]=1
        continue
      }
      if(v.x< -51 || v.x> -20 || v.z> -48.85 || v.z< -66 || v.y<22.32 || v.y>31) continue
      if(j===8 && col.getY(i)<=col.getX(i)*1.2) continue
      const behind=-.226*(v.x+46.86)-.974*(v.z+51.81)
      v.y=Math.min(v.y,22.24+.64*Math.max(0,behind-1.6))
      v.applyMatrix4(inverse)
      p.setXYZ(i,v.x,v.y,v.z)
    }
    const index=mesh.geometry.index
    if(j===8 && index) {
      const keep:number[]=[]
      for(let i=0;i<index.count;i+=3) {
        const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2)
        if(!(riser[a] && riser[b] && riser[c])) keep.push(a,b,c)
      }
      mesh.geometry.setIndex(keep)
    }
    p.needsUpdate=true
    mesh.geometry.computeBoundingSphere()
  }
  // p_yard and zone_d were surveyed against different banks. Keep the top
  // of each trunk fixed and anchor its lower end behind the canopy edge.
  const stems=world.scene.getObjectByName('SE/zone_d/43') as THREE.InstancedMesh
  if(stems?.isInstancedMesh) {
    const inv=stems.matrix.clone().invert()
    for(let i=0;i<stems.count;i++) {
      stems.getMatrixAt(i,m)
      m.premultiply(stems.matrix)
      const a=m.elements
      const x=a[12]-.5*a[4],y=a[13]-.5*a[5],z=a[14]-.5*a[6]
      if(x< -51 || x> -20 || z> -49 || z< -66 || y>30 || Math.hypot(a[0],a[1],a[2])<.18) continue
      const setback=Math.max(0,2+.226*(x+46.86)+.974*(z+51.81))
      const depth=Math.max(0,y-22.05)
      a[5]+=depth; a[13]-=depth/2
      a[6]+=setback; a[14]-=setback/2
      stems.setMatrixAt(i,m.premultiply(inv))
    }
    stems.instanceMatrix.needsUpdate=true
    stems.computeBoundingSphere()
  }
  const strips=world.scene.getObjectByName('SE/zone_d/37') as THREE.InstancedMesh
  if(strips?.isInstancedMesh) {
    const inverse=strips.matrix.clone().invert()
    for(let i=0;i<strips.count;i++) {
      strips.getMatrixAt(i,m)
      m.premultiply(strips.matrix)
      const [x,y,z]=m.elements.slice(12,15)
      if(Math.abs(x-26.746)<.01 && z> -32 && z< -27 && y<22.6) {
        strips.setMatrixAt(i,m.makeScale(0,0,0).setPosition(x,21,z).premultiply(inverse))
      }
    }
    strips.instanceMatrix.needsUpdate=true
  }
}
export function finishYard(world:CampusWorld,rails:Rail[]) {
  const scene=world.scene
  // The three floating white courses and parking markings belong to a second
  // terrace at y=22.19..22.49. Keep the draped brick courtyard underneath.
  for(const j of [34,35,36]) scene.getObjectByName(`SE/zone_d/${j}`)?.removeFromParent()
  trimYard(world)
  const g=new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(canopy.points.map(x=>x*.001),3))
  g.setIndex(canopy.indices)
  g.computeVertexNormals()
  const cover=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:0xf1f1e9,roughness:.87,side:THREE.DoubleSide}))
  cover.name='yard:canopy'
  cover.castShadow=cover.receiveShadow=true
  scene.add(cover)
  const mat=new THREE.MeshStandardMaterial({color:0xe6e9e5,roughness:.55,metalness:.16})
  function frame(geometry:THREE.BufferGeometry,rows:number[][],name:string) {
    const mesh=new THREE.InstancedMesh(geometry,mat,rows.length)
    const m=new THREE.Matrix4()
    rows.forEach((row,i)=>{
      const [a,b,c,x,d,e,f,y,h,k,l,z]=row.map(t=>t*.001)
      const post=e>2
      // Extend just the bottom of a support to meet the fitted ground.
      m.set(a,b,c,x,d,post?e+.65:e,f,post?y-.325:y,h,k,l,z,0,0,0,1)
      mesh.setMatrixAt(i,m)
      if(post) rails.push([x-.01,23.5,z,x+.01,23.5,z,.11])
    })
    mesh.name=name
    mesh.castShadow=mesh.receiveShadow=true
    scene.add(mesh)
  }
  frame(new THREE.BoxGeometry(),canopy.beams,'yard:beams')
  frame(new THREE.CylinderGeometry(1,1,1,7),canopy.ribs,'yard:ribs')
}
