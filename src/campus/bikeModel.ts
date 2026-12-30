import * as THREE from 'three'

export type BikePose = 'ride' | 'knocked' | 'recover'

export interface BikeModel {
  readonly root: THREE.Group
  readonly riderHitCenter: THREE.Vector3
  readonly bikeHitCenter: THREE.Vector3
  setPose(pose: BikePose, time: number, dt: number, progress?: number, side?: number): void
}

const yellow = new THREE.MeshLambertMaterial({ color: 0xf4c542 })
const yellowDark = new THREE.MeshLambertMaterial({ color: 0xc28f1a })
const white = new THREE.MeshLambertMaterial({ color: 0xf7f3dc })
const tire = new THREE.MeshLambertMaterial({ color: 0x202225 })
const metal = new THREE.MeshPhongMaterial({ color: 0xc5c9c8, shininess: 55 })
const skin = new THREE.MeshLambertMaterial({ color: 0xb96f4f })
const shirt = new THREE.MeshLambertMaterial({ color: 0x1c5670 })
const pants = new THREE.MeshLambertMaterial({ color: 0x263342 })
const hair = new THREE.MeshLambertMaterial({ color: 0x252323 })

function rod(parent: THREE.Object3D, material: THREE.Material, a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.Mesh {
  const delta = b.clone().sub(a)
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 8), material)
  mesh.position.copy(a).add(b).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
  parent.add(mesh)
  return mesh
}

function box(parent: THREE.Object3D, material: THREE.Material, size: [number, number, number], position: [number, number, number]): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.position.set(...position)
  parent.add(mesh)
  return mesh
}

function wheel(parent: THREE.Object3D, z: number): THREE.Group {
  const out = new THREE.Group()
  out.position.set(0, 0.43, z)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.045, 8, 24), tire)
  rim.rotation.y = Math.PI / 2
  out.add(rim)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    rod(out, metal, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, Math.cos(a) * 0.34, Math.sin(a) * 0.34), 0.008)
  }
  parent.add(out)
  return out
}

/**
 * A deliberately small, hand-built prop: a yellow/white Taiwan-style public bike,
 * front basket, turning wheels and an adult male stranger. One instance only is
 * created by BikeEvent, so it does not join the crowd's batched draw path.
 */
export function makeBikeModel(): BikeModel {
  const root = new THREE.Group()
  root.name = 'bike-event-yellow-white-ubike'
  const bike = new THREE.Group()
  bike.name = 'bike'
  root.add(bike)

  const rear = wheel(bike, -0.73)
  const front = wheel(bike, 0.73)
  const crank = new THREE.Group()
  crank.position.set(0, 0.45, 0)
  bike.add(crank)
  const pedalArm = rod(crank, metal, new THREE.Vector3(0, -0.18, 0), new THREE.Vector3(0, 0.18, 0), 0.018)
  const pedalL = box(crank, blackMaterial(), [0.13, 0.025, 0.04], [-.15, .18, 0])
  const pedalR = box(crank, blackMaterial(), [0.13, 0.025, 0.04], [.15, -.18, 0])
  pedalArm.castShadow = pedalL.castShadow = pedalR.castShadow = true

  for (const side of [-1,1]) rod(crank,metal,new THREE.Vector3(0,side*.18,0),new THREE.Vector3(-side*.15,side*.18,0),.016)
  const post = (a: number[],b: number[],r:number,m:THREE.Material=yellow) => rod(bike,m,new THREE.Vector3(...a),new THREE.Vector3(...b),r)
  post([0,.43,-.73],[0,.45,0],.035)
  post([0,.43,-.73],[0,.90,-.22],.026)
  post([0,.45,0],[0,1.01,-.26],.043,yellowDark)
  box(bike,tire,[.28,.08,.32],[0,1,-.26])
  post([0,.45,0],[0,.65,.31],.07)
  post([0,.65,.31],[0,1.02,.56],.07)
  post([0,.43,.73],[0,1.20,.51],.036,metal)
  post([0,1.20,.51],[0,1.28,.40],.03,metal)
  post([-.28,1.28,.40],[.28,1.28,.40],.025,metal)
  for (const side of [-1,1]) post([side*.18,1.28,.40],[side*.32,1.28,.40],.038,tire)
  box(bike,yellow,[.19,.17,.52],[0,.79,-.67])
  box(bike,white,[.20,.105,.42],[0,.8,-.68])
  box(bike,white,[.48,.038,.36],[0,.94,.77])
  for (const side of [-1,1]) {
    box(bike,white,[.038,.24,.36],[.22*side,1.06,.77])
    box(bike,white,[.44,.24,.035],[0,1.06,.77+.17*side])
    box(bike,yellow,[.044,.044,.38],[.225*side,1.19,.77])
    box(bike,yellow,[.46,.044,.044],[0,1.19,.77+.17*side])
    for (let i=0;i<4;i++) box(bike,metal,[.012,.16,.018],[side*.24,1.06,.65+i*.078])
  }
  const rider = new THREE.Group()
  rider.name = 'adult-male-rider'
  rider.position.set(0, 0.02, -0.18)
  root.add(rider)
  const torso = box(rider, shirt, [0.44, 0.64, 0.3], [0, 1.43, -.018])
  torso.rotation.x = .36
  box(rider,pants,[.39,.19,.30],[0,1.10,-.14])
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 8), skin)
  neck.position.set(0, 1.77, .11)
  rider.add(neck)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skin)
  head.scale.set(1, 1.1, 0.94)
  head.position.set(0, 1.98, .145)
  rider.add(head)
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.185, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hair)
  hairCap.position.set(0, 2.04, .135)
  rider.add(hairCap)
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), yellow)
  helmet.scale.set(1.06, 0.42, 1.06)
  helmet.position.set(0, 2.105, .14)
  rider.add(helmet)

  const leftArm = new THREE.Group(), rightArm = new THREE.Group()
  leftArm.position.set(-0.2, 1.65, .065)
  rightArm.position.set(0.2, 1.65, .065)
  rider.add(leftArm, rightArm)
  for (const side of [-1,1]) {
    const arm=side<0?leftArm:rightArm
    rod(arm,shirt,new THREE.Vector3(),new THREE.Vector3(side*.053,-.22,.135),.085)
    rod(arm,skin,new THREE.Vector3(side*.053,-.22,.135),new THREE.Vector3(side*.06,-.37,.51),.055)
    box(arm,skin,[.106,.105,.105],[side*.06,-.37,.51])
    box(rider,hair,[.043,.022,.025],[.069*side,1.99,.301])
    box(rider,skin,[.04,.085,.059],[.18*side,1.955,.115])
  }
  box(rider,skin,[.038,.047,.036],[0,1.945,.315])
  box(rider,hair,[.076,.011,.012],[0,1.9,.299])
  box(rider,yellow,[.31,.042,.163],[0,2.09,.313])
  const yAxis = new THREE.Vector3(0,1,0)
  const legs = [-1,1].map(side => {
    const hip = new THREE.Vector3(.15*side,1.11,-.125)
    const knee = new THREE.Vector3(), foot = new THREE.Vector3()
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(.091,.083,1,9),pants)
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(.08,.058,1,9),pants)
    rider.add(upper,lower)
    const shoe = box(rider,white,[.135,.09,.25],[0,0,0])
    const delta = new THREE.Vector3()
    const line = (node:THREE.Mesh, a:THREE.Vector3,b:THREE.Vector3) => {
      node.position.lerpVectors(a,b,.5); delta.subVectors(b,a)
      node.scale.y=delta.length()+.06; node.quaternion.setFromUnitVectors(yAxis,delta.normalize())
    }
    return (angle:number) => {
      foot.set(.15*side,.50-side*.18*Math.cos(angle),.18-side*.18*Math.sin(angle))
      knee.lerpVectors(hip,foot,.5)
      const d=Math.max(.01,hip.distanceTo(foot)), range=Math.sqrt(Math.max(0,.455**2-d*d*.25))
      knee.y += (foot.z-hip.z)*range/d; knee.z += (hip.y-foot.y)*range/d
      line(upper,hip,knee);line(lower,knee,foot);shoe.position.copy(foot)
    }
  })
  root.scale.setScalar(.86)
  root.userData.profile = { gender: 'male', age: 'adult', vehicle: 'Taiwan shared bike', basket: true }
  root.traverse((object) => {
    object.castShadow = true
    object.receiveShadow = true
  })

  let wheelSpin = 0
  const pose = (mode: BikePose, time: number, dt: number, progress = 0, side = 1): void => {
    const frameDt = Math.min(0.1, Math.max(0, dt))
    if (mode === 'ride') {
      wheelSpin += frameDt * 5.8
      rear.rotation.x = wheelSpin
      front.rotation.x = wheelSpin
      crank.rotation.x = time * 5.2
      for (const leg of legs) leg(crank.rotation.x)
      rider.rotation.set(0,0,0); rider.position.set(0,.02,-.18)
      bike.rotation.z=0; bike.position.y=0
      return
    }
    const phase = THREE.MathUtils.clamp(progress, 0, 1)
    const t = mode==='knocked' ? Math.min(1,phase*1.6) : 1-phase
    rider.rotation.z = side * 1.49*t
    rider.rotation.x = -.13*t
    rider.position.set(-side*.43*t,.02+.17*t+Math.sin(Math.PI*t)*.22,-.18-.25*t)
    bike.rotation.z = -side * 1.32*t
    bike.position.y = .11*t
  }

  return {
    root,
    riderHitCenter: new THREE.Vector3(0, 1.48, -0.18),
    bikeHitCenter: new THREE.Vector3(0, 0.56, 0),
    setPose: pose,
  }
}

function blackMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ color: 0x252525 })
}
