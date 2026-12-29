import { it, expect } from 'vitest'
import * as THREE from 'three'
import { walkHeight } from '../src/campus/data'
import { audRails } from '../src/campus/audWay'
import { meetNorthGround } from '../src/campus/audSteps'
import { resample, resolveMove } from '../src/campus/geometry'
import { RailIndex } from '../src/campus/railCollision'
import { surveyRails } from '../src/campus/surveyRails'
import { packScene } from './packScene'

const scene=packScene('east',['A/p_hall/4','A/p_hall/6','A/p_hall/10'])
const group=new THREE.Group()
group.add(...scene.children.slice())
meetNorthGround(group)
group.updateMatrixWorld(true)
const rails=new RailIndex([...audRails,...surveyRails.east])
for (const foot of [100.99,139.7]) it(`北面 ${foot} 起梯到「世新大學」門口可來回`,()=>{
  const turn={x:119,z:foot<119?-53.95:-51.95}, top={x:119,z:-45.8}, start={x:foot,z:turn.z}
  let p=start, h=walkHeight(p.x,p.z), peak=0
  const ray=new THREE.Raycaster()
  for (const q of resample([start,turn,top,turn,start],.095)) {
    const dest=resolveMove(p,rails.move(p,q,h),.9,[],undefined,h)
    if(Math.hypot(dest.x-q.x,dest.z-q.z)>.001) throw Error(`blocked at ${q.x}, ${q.z} → ${dest.x}, ${dest.z}`)
    const y=walkHeight(q.x,q.z,h)
    peak=Math.max(peak,Math.abs(y-h))
    if(q.x>=101.08&&q.x<=139.59) {
      ray.set(new THREE.Vector3(q.x,y+.3,q.z),new THREE.Vector3(0,-1,0))
      const hit=ray.intersectObjects(group.children,false)[0]
      if(!hit || Math.abs(hit.point.y-y)>.013) throw Error(`tread ${q.x},${q.z}: mesh ${hit?.point.y}, foot ${y}`)
    }
    h=y;p=q
  }
  expect(peak).toBeLessThan(.24)
})
it('北面上層與下層分開，平台邊緣欄杆有碰撞',()=>{
  expect(walkHeight(119,-46,26.8)).toBeCloseTo(26.86)
  expect(walkHeight(119,-46,22.69)).toBeLessThan(23)
  expect(rails.contains({x:119,z:-55.16},25.21)).toBe(true)
  expect(rails.contains({x:119,z:-50.7},25.21)).toBe(false)
})
it('北面底層紅磚梯、入口、斜坡與門前廊道保持連通',()=>{
  const path=[{x:109,z:-46},{x:137,z:-46},{x:137,z:-49},{x:109,z:-49}]
  let p=path[0], h=walkHeight(p.x,p.z)
  const ray=new THREE.Raycaster()
  for (const q of resample([...path,...path.slice(0,-1).reverse()],.105)) {
    const dest=resolveMove(p,rails.move(p,q,h),.9,[],undefined,h)
    if(Math.hypot(dest.x-q.x,dest.z-q.z)>.001) throw Error(`blocked at ${q.x}, ${q.z}`)
    const y=walkHeight(q.x,q.z,h)
    if(Math.abs(y-h)>.22) throw Error(`fall at ${q.x},${q.z}: ${y} from ${h}`)
    if(q.z===-46 && q.x>110.45 && q.x<136.58) {
      ray.set(new THREE.Vector3(q.x,y+.3,q.z),new THREE.Vector3(0,-1,0))
      const hit=ray.intersectObjects(group.children,false)[0]
      if(!hit || Math.abs(hit.point.y-y)>.013) throw Error(`lower tread ${q.x}: ${hit?.point.y}, feet ${y}`)
    }
    h=y;p=q
  }
})
