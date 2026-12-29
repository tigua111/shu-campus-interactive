import * as THREE from 'three'
import { plazaPoint, brickEnds, brickLevel } from './plazaWalk'

// Extend both cut edges of the radial apron to the adjacent brick walls. Keep
// the original local survey frame: zone_c/41's shader uses position.xz directly.
export function finishBrickFoot(scene: THREE.Scene) {
  const source = scene.getObjectByName('PLAZA/zone_c/41') as THREE.Mesh | undefined
  if (!source || scene.getObjectByName('plaza:brick-feet')) return
  const points: number[] = []
  const inv = source.matrix.clone().invert()
  for (const {foot, rim, edge, grade} of brickEnds) {
    const dir = Math.sign(rim-foot)
    const near = foot - dir*.04, far = rim + dir*.19
    const faces = [[near,-.08],[near,edge+.025],[far,.29],[far,-.08]]
    for (const i of dir > 0 ? [0,1,2,0,2,3] : [0,2,1,0,3,2]) {
      const [u,v] = faces[i]
      const {x,z} = plazaPoint(u,v)
      const h = brickLevel(u,rim,grade)
      points.push(...new THREE.Vector3(x,h,z).applyMatrix4(inv).toArray())
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(new Float32Array(points.length).fill(1),3))
  g.computeVertexNormals()
  const mesh = new THREE.Mesh(g,source.material)
  mesh.name = 'plaza:brick-feet'
  mesh.receiveShadow = true
  mesh.applyMatrix4(source.matrix)
  source.parent?.add(mesh)
}
