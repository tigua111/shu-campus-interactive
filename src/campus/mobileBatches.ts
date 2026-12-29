import * as THREE from 'three'

// Coarse visibility on a single campus-wide mesh is almost always true. Keep one
// draw per original material, but upload just the visible blocks of that draw.
// Nothing here owns dynamic actors, transparent geometry or collision records.
type Cell = { box: THREE.Box3; ids: number[]; active: boolean }
type Update = (frustum: THREE.Frustum | null) => void

function partition(mesh: THREE.Mesh): Update | undefined {
  const g = mesh.geometry, index = g.index
  if (!index || g.groups.length || g.drawRange.start || g.drawRange.count !== Infinity ||
      Array.isArray(mesh.material) || mesh.material.transparent) return
  const instances = mesh instanceof THREE.InstancedMesh ? mesh : undefined
  const size = instances ? instances.count : index.count/3
  if (instances ? (size < 150 || size*index.count < 18000) : size < 25000) return
  const cells = new Map<number, Cell>()
  const point = new THREE.Vector3(), box = new THREE.Box3(), matrix = new THREE.Matrix4()
  if (!g.boundingBox) g.computeBoundingBox()
  if (!g.boundingSphere) g.computeBoundingSphere()
  const pos = g.getAttribute('position'), grid = mesh.name === 'terrain' ? 32 : 14
  for (let i=0; i<size; i++) {
    if (instances) {
      instances.getMatrixAt(i,matrix)
      box.copy(g.boundingBox!).applyMatrix4(matrix.premultiply(mesh.matrixWorld))
    } else {
      box.makeEmpty()
      for(let j=0; j<3; j++) {
        point.fromBufferAttribute(pos,index.getX(3*i+j)).applyMatrix4(mesh.matrixWorld)
        box.expandByPoint(point)
      }
    }
    box.getCenter(point)
    const key=Math.floor(point.x/grid)*65536+Math.floor(point.z/grid)
    let cell=cells.get(key)
    if (!cell) { cell={box:new THREE.Box3(),ids:[],active:true}; cells.set(key,cell) }
    cell.box.union(box); cell.ids.push(i)
  }
  if (cells.size<3) return
  const blocks=Array.from(cells.values())
  const attributes:THREE.BufferAttribute[]=instances ? [instances.instanceMatrix] : [index]
  if (instances?.instanceColor) attributes.push(instances.instanceColor)
  if (instances && !instances.boundingSphere) instances.computeBoundingSphere()
  const buffers=attributes.map(attr=>{
    const stride=instances ? attr.itemSize : 3
    const source=attr.array.slice()
    attr.setUsage(THREE.DynamicDrawUsage)
    const chunks=blocks.map(cell=>{
      const data=source.slice(0,cell.ids.length*stride)
      for(let i=0;i<cell.ids.length;i++) for(let k=0;k<stride;k++) data[i*stride+k]=source[cell.ids[i]*stride+k]
      return data
    })
    return {attr,stride,source,chunks}
  })
  for(const cell of blocks) { cell.ids=[]; cell.box.expandByScalar(.35) }
  let modified=false
  return frustum=>{
    if (frustum && !mesh.visible) return
    if (!frustum && !modified) return
    let changed=!frustum
    for(const cell of blocks) {
      const active=!frustum || frustum.intersectsBox(cell.box)
      if (active!==cell.active) { changed=true; cell.active=active }
    }
    if (!changed) return
    modified=!!frustum
    let count=0
    for (const {attr,stride,source,chunks} of buffers) {
      let offset=0
      if (!frustum) { attr.array.set(source); offset=source.length }
      else for (let i=0;i<blocks.length;i++) if (blocks[i].active) {
        attr.array.set(chunks[i],offset); offset+=chunks[i].length
      }
      count=offset/stride
      attr.clearUpdateRanges()
      if (offset) { attr.addUpdateRange(0,offset); attr.needsUpdate=true }
    }
    if (instances) instances.count=frustum ? count : size
    else g.setDrawRange(0,frustum ? count*3 : Infinity)
  }
}

export function mobileBatches(scene:THREE.Scene) {
  const updates:Update[]=[]
  const f=new THREE.Frustum(),clip=new THREE.Matrix4()
  scene.updateMatrixWorld(true)
  for (const root of scene.children) {
    const survey=root.name.startsWith('survey:')
    if (!survey && !['terrain','tree-leaf','tree-trunk'].includes(root.name)) continue
    for(const o of survey ? root.children : [root]) {
      if (!(o instanceof THREE.Mesh) || !o.visible) continue
      const update=partition(o)
      if(update) updates.push(update)
    }
  }
  return (camera:THREE.PerspectiveCamera,walking:boolean)=>{
    // The visibility pass just updated the world and inverse camera matrices.
    if (walking) f.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const update of updates) update(walking ? f : null)
  }
}
