import * as THREE from 'three'
import { heightAt, lower, middle, pierEdge, returnEdge, stairLocal, stairPoint, turnEdge } from './libraryRoute'

type P = [number,number,number] // u, v, altitude
const name = 'library:outer-return'

// Batch the replacement faces by existing survey finish. Horizontal faces use
// the original world projection, vertical tile courses stay level across steps.
class Faces {
  pos:number[]=[]
  uv:number[]=[]
  quad(a:P,b:P,c:P,d:P,vertical=false) {
    const du=b[0]-a[0], dv=b[1]-a[1], len=Math.hypot(du,dv)||1
    for (const [u,v,h] of [a,b,c,a,c,d]) {
      const {x,z}=stairPoint(u,v)
      this.pos.push(x,h,z)
      if (vertical) this.uv.push((u*du+v*dv)/len,h-7.85)
      else this.uv.push(x+172,40-z)
    }
  }
  wall(u:number,v:number,U:number,V:number,base:number,top:number,end=top) {
    this.quad([u,v,base],[U,V,base],[U,V,end],[u,v,top],true)
  }
  build(group:THREE.Group,source:THREE.Mesh,label:string) {
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.pos,3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute(this.uv,2))
    g.computeVertexNormals()
    const material=(source.material as THREE.MeshStandardMaterial).clone()
    material.side=THREE.DoubleSide
    material.vertexColors=false
    const mesh=new THREE.Mesh(g,material)
    mesh.name=label
    mesh.castShadow=mesh.receiveShadow=true
    group.add(mesh)
  }
}

function buildReturn(group:THREE.Group,stone:THREE.Mesh,tile:THREE.Mesh) {
  const steps=new Faces(), walls=new Faces()
  // Match the existing elevator threshold. The imported platform stops at the
  // shaft corner instead of continuing across the full width of the upper run.
  steps.quad([4.39,-.84,29.79],[4.39,.207,29.79],[5.398,.475,29.79],[5.398,-.84,29.79])
  walls.wall(5.398,-.84,5.398,.475,25.86,29.79)
  walls.wall(4.39,-.84,5.398,-.84,25.86,29.79)
  walls.wall(4.37,-.84,4.37,.3,25.86,29.77)
  // Fill the triangular gap between the last landing and the return stair.
  steps.quad([3.8,.97,29.79],[3.8,returnEdge(3.8),29.79],[4.218,2.683,29.79],[4.437,.894,29.79])
  // Inner spine under the suspended upper stair, recessed behind its tiled edge.
  walls.wall(-1.48,.974,.012,.974,25.82,31.88)
  walls.wall(.012,.974,4.435,.974,25.82,31.88,29.63)
  walls.wall(-1.48,.974,-1.48,1.9,25.82,31.87)
  walls.wall(-2.59,1.89,-1.46,1.89,25.82,31.83)
  walls.wall(-2.59,1.89,-2.51,4.13,25.82,31.83)
  walls.wall(-1.46,1.89,-1.46,3.62,31.57,31.89)
  // The old parapet touches the lower wall but does not contain any treads.
  // Match the sloping edge, keeping the landing below the existing handrail.
  for (let i=0;i<middle.count;i++) {
    const u=middle.start+(middle.end-middle.start)*i/middle.count
    const U=middle.start+(middle.end-middle.start)*(i+1)/middle.count
    const h=heightAt(middle,i+1)
    steps.quad([u,.963,h],[U,.963,h],[U,returnEdge(U)+.035,h],[u,returnEdge(u)+.035,h])
    steps.wall(u,.963,u,returnEdge(u)+.035,h,heightAt(middle,i))
  }
  const h=middle.bottom
  steps.quad([-1.48,.963,h],[-1.48,3.72,h],[.051,returnEdge(.05)+.04,h],[.051,.963,h])
  steps.quad([-2.56,1.87,h],[-2.56,3.71,h],[-1.47,3.71,h],[-1.47,1.87,h])
  steps.quad([-1.52,3.53,h],[-1.52,3.702,h],[-.39,3.702,h],[-.39,3.53,h])
  for(let i=0;i<lower.count;i++) {
    const v=lower.start+(lower.end-lower.start)*i/lower.count
    const V=lower.start+(lower.end-lower.start)*(i+1)/lower.count
    const y=heightAt(lower,i+1)
    steps.quad([pierEdge(v)-.03,v,y],[pierEdge(V)-.03,V,y],[turnEdge(V)+.05,V,y],[turnEdge(v)+.05,v,y])
    steps.wall(pierEdge(v)-.03,v,turnEdge(v)+.05,v,y,heightAt(lower,i))
  }
  // Close the return against the lower flight's solid stringer and grille.
  walls.wall(pierEdge(3.69),3.69,pierEdge(6.88),6.88,25.85,31.63)
  walls.wall(pierEdge(6.88),6.88,-2.03,8.28,25.85,31.63)
  steps.quad([-2.27,6.83,26.84],[-2.13,8.26,26.84],[-2.04,8.26,26.84],[-2.0,6.83,26.84])
  steps.build(group,stone,'library:stair-treads')
  walls.build(group,tile,'library:tiled-supports')
}

// The screen wall and the short pier are part of a shared baked mesh. Only
// move their original corner vertices, including the matching coping piece.
function adjustCorners(mesh:THREE.Mesh,cap:boolean) {
  const attr=mesh.geometry.getAttribute('position')
  const c=3.7/Math.hypot(3.7,3.3),s=3.3/Math.hypot(3.7,3.3)
  for(let i=0;i<attr.count;i++) {
    const x=attr.getX(i)+mesh.position.x, y=attr.getY(i)+mesh.position.y, z=attr.getZ(i)+mesh.position.z
    const a=-(x+111.34)*c-(z+32.667)*s, b=(x+111.34)*s-(z+32.667)*c
    if (a>-.07 && a<.02 && b>-.25 && b<.07 && y>=31.84 && y<34.43) {
      attr.setXYZ(i,attr.getX(i)-c*1.45,attr.getY(i),attr.getZ(i)-s*1.45)
    } else if (!cap && y<31.67 && y>26.12) {
      const {u,v}=stairLocal(x,z)
      if (Math.abs(u+1.962)<.003 && Math.abs(v-4.082)<.003 || Math.abs(u+1.716)<.003 && Math.abs(v-6.77)<.003) {
        const pt=stairPoint(pierEdge(v)-.03,v)
        attr.setXYZ(i,pt.x-mesh.position.x,attr.getY(i),pt.z-mesh.position.z)
      }
    }
  }
  attr.needsUpdate=true
  mesh.geometry.computeBoundingSphere()
}

function guide(group:THREE.Group,sign:THREE.Mesh,stone:THREE.Mesh) {
  const board=new THREE.Group()
  const len=Math.hypot(3.7,3.3)
  board.position.set(-111.34,31.95,-32.667)
  board.rotation.y=Math.atan2(3.3,-3.7)
  group.add(board)
  const frame=new THREE.MeshStandardMaterial({color:0x3e423e,metalness:.4,roughness:.55})
  const trim=new THREE.MeshStandardMaterial({color:0xc1af8b,metalness:.3,roughness:.6})
  const base=(stone.material as THREE.MeshStandardMaterial).clone();base.vertexColors=false
  function box(x:number,y:number,z:number,w:number,h:number,d:number,mat:THREE.Material) {
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat)
    m.position.set(x,y,z);m.castShadow=m.receiveShadow=true;board.add(m)
  }
  const center=(len+1.45)/2
  box(center,.12,.01,len-1.45,.25,.072,base)
  box(center,1.37,.034,2.94,1.55,.076,frame)
  box(center,2.155,.063,3.03,.038,.172,trim)
  box(center,.585,.063,3.01,.038,.14,trim)
  const ink=(sign.material as THREE.MeshStandardMaterial).clone()
  ink.vertexColors=false;ink.roughness=.67
  // The original library atlas contains the bilingual directory and notices.
  function poster(x:number,w:number,left:number,top:number,right:number,bottom:number) {
    const g=new THREE.PlaneGeometry(w,1.406)
    const uv=g.getAttribute('uv')
    for(let i=0;i<uv.count;i++) uv.setXY(i,(uv.getX(i)?right:left)/370,1-(uv.getY(i)?top:bottom)/370)
    const panel=new THREE.Mesh(g,ink)
    panel.position.set(x,1.37,.075);panel.receiveShadow=true;board.add(panel)
  }
  poster(center-.602,1.59,1,1,197,169)
  poster(center+.817,1.16,201,1,367,181)
}

export function finishLibrary(scene:THREE.Scene) {
  if(scene.getObjectByName(name))return
  const get=(id:number)=>scene.getObjectByName(`PLAZA/zone_c/${id}`) as THREE.Mesh|undefined
  const shell=get(0),stone=get(24),tile=get(30),sign=scene.getObjectByName('L/p_library/5') as THREE.Mesh|undefined
  if(!shell||!stone||!tile)return
  const group=new THREE.Group();group.name=name
  adjustCorners(shell,false);adjustCorners(stone,true)
  buildReturn(group,stone,tile)
  if(sign)guide(group,sign,stone)
  scene.add(group)
}
