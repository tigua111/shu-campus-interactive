import * as THREE from 'three'
import type { CampusWorld } from './world'
import type { Landing } from './accessWalk'

export type CampusLiftStop = Landing & { label: string; doorX: number; doorZ: number; radius: number }
export interface CampusLift { name: string; stops: CampusLiftStop[] }

// Orient the player towards the landing, not back into the shaft. The two
// glass lifts have opposite doors at their top and bottom stations.
function stop(label:string, doorX:number, doorZ:number, y:number, yaw:number, gap=1.35): CampusLiftStop {
  return { label, doorX, doorZ, y, yaw, x:doorX-Math.sin(yaw)*gap, z:doorZ-Math.cos(yaw)*gap, radius:2.75 }
}
export const campusLifts: CampusLift[] = [
  { name: '圖書館電梯', stops: [
    // p_plaza3/13: the black door opens onto the tiled General Studies plaza.
    stop('1F',-102.615,-32.495,26.2,Math.atan2(.642,1.061)-Math.PI),
    stop('2F',-103.63,-34.74,31.95,.496),
    stop('3F',-103.63,-34.74,38.05,.496),
  ] },
  { name: '宿舍・翠谷餐廳電梯', stops: [
    stop('1F',-134.72,16.54,26.33,.577),
    stop('2F',-133.5,18.46,36.5,.577-Math.PI),
  ] },
  { name: '校園地圖電梯', stops: [
    stop('1F',-101.17,-14.88,23.47,.657-Math.PI),
    // p_tower/1 includes a 2.24 m enclosed vestibule beyond the inner door.
    stop('2F',-104.256,-19.233,32.85,.628),
  ] },
]
export const liftCabin = { x:250, y:40, z:250, yaw:0 }
const stops = campusLifts.flatMap(l => l.stops)

// p_tower/12: the green-roofed gallery from the 2F landing to the dorm.
// It has no cells in the old two-storey grid. Keep its outline inside the
// rail line, and never let the 1F shop street snap onto it.
const terrace = [[-134.32,19.55],[-132.3,18.23],[-129.4,19.67],[-128.5,19.15],[-127.9,18.87],[-126.6,18.65],[-125.2,18.53],[-123.7,18.74],[-121.8,19.22],[-119.83,19.89],[-119.43,23.05],[-125.48,24.94],[-127.23,22.5],[-133.49,26.86],[-134.2,25.65],[-132.49,24.5],[-134.15,22.1]]
function dormDeck(x:number,z:number) {
  const a=x+133.58, b=z-23.4
  const along=-.822*a+.569*b, across=.569*a+.822*b
  if (along>-.9 && along<16.15 && Math.abs(across)<.94) return true
  let inside=false
  for (let i=0,j=terrace.length-1;i<terrace.length;j=i++) {
    const [x0,z0]=terrace[i], [x1,z1]=terrace[j]
    if ((z0>z)!==(z1>z) && x<x0+(x1-x0)*(z-z0)/(z1-z0)) inside=!inside
  }
  return inside
}
export function liftFloor(x:number,z:number,feet?:number): number|undefined {
  if (feet===undefined) return
  if (Math.abs(x-liftCabin.x)<1.3 && Math.abs(z-liftCabin.z)<1.3) return liftCabin.y
  if (x< -97 && x> -151 && z> -39 && z<35) {
    if (Math.abs(feet-36.5)<1.25 && z>17 && x< -118 && dormDeck(x,z)) return 36.5
    for (const p of stops) {
      if (Math.abs(p.y-feet)>1.1 || Math.abs(p.doorX-x)>2.8 || Math.abs(p.doorZ-z)>2.8) continue
      const dx=x-p.doorX, dz=z-p.doorZ, a=Math.sin(p.yaw), b=Math.cos(p.yaw)
      const depth=-a*dx-b*dz, side=b*dx-a*dz
      if (Math.abs(side)<.91 && depth>.31 && depth<(p===campusLifts[1].stops[0]?2.62:1.82)) return p.y
    }
  }
}
export function liftBlocked(x:number,z:number,feet:number,radius:number) {
  if (x< -97 && x> -151 && z> -39 && z<35) {
    for (const p of stops) {
      if (Math.abs(p.y-feet)>1.1 || Math.abs(p.doorX-x)>4 || Math.abs(p.doorZ-z)>4) continue
      const dx=x-p.doorX, dz=z-p.doorZ, a=Math.sin(p.yaw), b=Math.cos(p.yaw)
      const depth=-a*dx-b*dz, side=b*dx-a*dz
      if (p===campusLifts[2].stops[1] && depth<radius && depth> -2.35 && Math.abs(side)<1.24+radius) return true
      if (depth<radius && depth> -1.35 && Math.abs(side)<1.1+radius) return true
    }
  }
  return false
}

let cabin: THREE.Group | undefined
export function setCabinVisible(active:boolean) { if (cabin) cabin.visible=active }
export function finishCampusLifts(world:CampusWorld) {
  if (cabin?.parent===world.scene) return
  const group=new THREE.Group()
  group.name='campus-lifts/shared-cabin'
  group.position.set(liftCabin.x,liftCabin.y,liftCabin.z)
  const steel=new THREE.MeshStandardMaterial({ color:0xb4bec2,roughness:.38,metalness:.22 })
  const doors=new THREE.MeshStandardMaterial({ color:0x7d9497,roughness:.42,metalness:.26 })
  const dark=new THREE.MeshLambertMaterial({ color:0x223039 })
  const light=new THREE.MeshBasicMaterial({color:0xfff6dd})
  const box=(mat:THREE.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat)
    mesh.position.set(x,y,z);group.add(mesh)
  }
  box(dark,0,-.04,0,2.6,.08,3.4)
  box(steel,0,2.52,0,2.6,.08,3.4)
  box(light,0,2.46,-.84,2.2,.03,.6)
  box(dark,0,1.25,-1.7,2.6,2.5,.1)
  box(steel,0,1.25,1.65,2.6,2.5,.1)
  for(const side of [-1,1]) {
    box(steel,side*1.28,1.25,0,.08,2.5,3.4)
    box(dark,side*1.20,.91,0,.1,.075,3.1)
    box(steel,side*1.04,1.25,-1.62,.49,2.5,.1)
    box(doors,side*.397,1.06,-1.605,.779,2.12,.06)
    box(light,side*.846,1.23,-1.55,.021,2.38,.025)
  }
  box(steel,0,2.32,-1.625,1.6,.36,.06)
  box(dark,0,2.3,-1.58,.56,.195,.05)
  box(light,0,2.3,-1.549,.23,.021,.02)
  box(dark,-1.04,1.44,-1.548,.18,.53,.02)
  for (const y of [1.33,1.53]) box(light,-1.04,y,-1.53,.072,.072,.016)
  group.visible=false
  world.scene.add(group)
  world.scene.userData.campusLifts=campusLifts
  cabin=group
}
