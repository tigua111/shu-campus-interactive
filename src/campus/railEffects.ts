import * as THREE from 'three'
import { RAIL_SPOTS } from './backGateBreak'

// 一次繪製所有近景煙絲；每一縷保留出生時的世界座標，手放下時不會把煙拉回去。
const TRAIL = 11
const interval = .125
class Trail {
  last = -Infinity
  samples = Array.from({ length: TRAIL }, () => new THREE.Vector3())
}

export class RailEffects {
  private wisps = new Map<number, Trail>()
  private planes = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 st;
      varying float alpha;
      void main(){
        st=uv*2.-1.;
        alpha=instanceMatrix[1][1];
        vec4 center=modelViewMatrix*instanceMatrix[3];
        center.xy+=position.xy*vec2(1.,1.32)*instanceMatrix[0][0];
        gl_Position=projectionMatrix*center;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <logdepthbuf_pars_fragment>
      varying vec2 st;
      varying float alpha;
      void main(){
        float radial=max(0.,1.-dot(st,st));
        gl_FragColor=vec4(.88,.90,.94,alpha*radial*radial);
        #include <logdepthbuf_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), RAIL_SPOTS.length * (TRAIL + 6))
  private matrix = new THREE.Matrix4()
  private origin = new THREE.Vector3()
  private mouth = new THREE.Vector3()
  private puff = new THREE.Vector3()
  private cutAt = -Infinity
  private blades = new THREE.Group()
  private tip = new THREE.Group()
  private tipFloor = 0
  private readonly group = new THREE.Group()
  constructor(parent: THREE.Group) {
    this.planes.frustumCulled = false
    this.planes.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.group.add(this.planes, this.blades, this.tip)
    this.blades.visible = this.tip.visible = false
    parent.add(this.group)
  }
  begin(time: number) {
    this.planes.count = 0
    const t = time - this.cutAt
    this.blades.visible = t >= 0 && t < .42
    this.tip.visible = t >= 0 && t < .74
    if (this.blades.visible) {
      const close = THREE.MathUtils.smoothstep(t, .02, .115)
      const retreat = THREE.MathUtils.smoothstep(t, .24, .42)
      for (const [i, blade] of this.blades.children.entries())
        blade.rotation.z = (i ? -1 : 1) * (.43 - .4 * close + .13 * retreat)
      this.blades.scale.setScalar(1.22 * (1 - retreat))
    }
    if (this.tip.visible) {
      const fall = Math.max(0, t - .1)
      this.tip.position.copy(this.origin)
      this.tip.position.y = Math.max(this.tipFloor, this.origin.y + .26 * fall - 4.9 * fall * fall)
      this.tip.position.x += Math.sin(this.tip.rotation.y) * .19 * fall
      this.tip.position.z += Math.cos(this.tip.rotation.y) * .19 * fall
      this.tip.rotation.x = 1.57 + fall * 10
      this.tip.scale.setScalar(1 - THREE.MathUtils.smoothstep(t, .54, .74))
      this.tip.children[1].visible = t < .14
    }
  }
  trail(id: number, ember: THREE.Object3D, time: number) {
    let trail = this.wisps.get(id)
    if (!trail) this.wisps.set(id, trail = new Trail())
    const clock = time / interval + id * .387, frame = Math.floor(clock)
    if (trail.last > frame || frame - trail.last > 2) trail.last = frame - TRAIL
    while (trail.last < frame) trail.samples[++trail.last % TRAIL].setFromMatrixPosition(ember.matrixWorld)
    for (let i = 0; i < TRAIL; i++) {
      const p = trail.samples[(frame - i + TRAIL) % TRAIL]
      const a = (clock - frame + i) / TRAIL
      const sway = Math.sin(time * 3 + id * 3.2 - a * 7)
      this.matrix.makeScale(.065 + a * .24, .31 * (1 - a), 1)
      this.matrix.setPosition(p.x + a * (.18 + .085 * sway), p.y + a * .72, p.z + a * .08)
      this.planes.setMatrixAt(this.planes.count++, this.matrix)
    }
    // 放下手後才呼出一小團煙，離開吸菸動作立刻停止繪製。
    const breath = ember.parent!.userData.breath as number
    if (breath < 0 || breath > 1.8) return
    const torso = ember.parent!.parent!.matrixWorld
    this.mouth.set(0, .632, .15).applyMatrix4(torso)
    this.puff.set(-.22, 0, .37).transformDirection(torso).multiplyScalar(.43)
    for (let i = 0; i < 6; i++) {
      const a = breath - i * .115
      if (a <= 0 || a >= 1.2) continue
      this.matrix.makeScale(.082 + a * .33, .22 * Math.sin(a * 2.61), 1)
      this.matrix.setPosition(this.mouth.x + a * this.puff.x, this.mouth.y + a * a * .32, this.mouth.z + a * this.puff.z)
      this.planes.setMatrixAt(this.planes.count++, this.matrix)
    }
  }
  finish() {
    this.planes.visible = this.planes.count > 0
    if (this.planes.visible) this.planes.instanceMatrix.needsUpdate = true
    this.group.visible = this.planes.visible || this.tip.visible || this.blades.visible
  }
  cut(ember: THREE.Object3D, time: number, floor: number, yaw: number) {
    if (!this.blades.children.length) {
      const metal = new THREE.MeshStandardMaterial({ color: 0xdde8f2, metalness: .24, roughness: .33 })
      const grip = new THREE.MeshStandardMaterial({ color: 0xdf3825 })
      const edge = new THREE.BoxGeometry(.154, .014, .006)
      const loop = new THREE.TorusGeometry(.029, .0075, 6, 16)
      for (const side of [-1, 1]) {
        const arm = new THREE.Group()
        const blade = new THREE.Mesh(edge, metal), handle = new THREE.Mesh(loop, grip)
        blade.position.set(-.018, 0, .004 * side)
        handle.position.set(.076, -side * .032, 0)
        arm.add(blade, handle)
        this.blades.add(arm)
      }
      const paper = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .063, 8), new THREE.MeshBasicMaterial({color: 0xf6f2de}))
      const emberEnd = new THREE.Mesh(new THREE.SphereGeometry(.007, 6, 4), new THREE.MeshBasicMaterial({color: 0xff5511}))
      emberEnd.position.y = .031
      this.tip.add(paper, emberEnd)
    }
    this.cutAt = time
    this.tipFloor = floor + .02
    this.origin.setFromMatrixPosition(ember.matrixWorld)
    this.blades.position.copy(this.origin)
    this.blades.rotation.set(0, yaw, -.58, 'YXZ')
    this.blades.translateX(.086).translateZ(.185)
    this.tip.rotation.set(0, yaw, 0, 'YXZ')
  }
}
