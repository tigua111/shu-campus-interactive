import * as THREE from 'three'
import { walkHeight } from './data'
import { insideSolid } from './geometry'
import { floorAt, inWest } from './westWalk'
import { HeldView } from './heldView'
import { makeHeldModel } from './heldModels'
import type { CampusCrowd } from './crowd'
import type { Explorer } from './explorer'
import type { CampusStore } from './store'
import type { BikeEvent } from './bikeEvent'
import { GOODS, isDrink, local as l } from './storeCart'
import { sfx, unlockAudio } from './sfx'
import '../styles/carry.css'

const nextLabel = l('換一件','换一件','Next','持ち替え')
const throwLabel = l('投擲','投掷','Throw','投げる')
const eatLabel = l('吃','吃','Eat','食べる')
const drinkLabel = l('喝','喝','Drink','飲む')
type Action = 'Q' | 'G' | 'X'
interface Shot { root: THREE.Group; velocity: THREE.Vector3; floor: number; age: number }

/** One projectile per throw; short substeps keep fast objects from skipping narrow walls or pedestrians. */
export class Carry {
  readonly view: HeldView
  readonly controls = document.createElement('div')
  private readonly label = document.createElement('span')
  private readonly swap = document.createElement('button')
  private readonly consume = document.createElement('button')
  private readonly aim = document.createElement('i')
  private readonly previous = new THREE.Vector3()
  private readonly shots: Shot[] = []
  private windup?: { sku: number; remaining: number }
  private lastX = NaN
  private lastZ = NaN
  private active = false
  private lastLabel = ''
  hits = 0
  constructor(private scene: THREE.Scene, private e: Explorer, private ui: HTMLElement, private store: CampusStore,
    private crowd: CampusCrowd, private bike: BikeEvent, private blocked: () => boolean) {
    this.view = new HeldView(scene,e.camera)
    this.controls.className = 'carry'
    this.aim.className = 'carry-aim'
    this.aim.hidden = this.controls.hidden = true
    this.controls.append(this.label)
    ui.append(this.controls,this.aim)
    const button = (el: HTMLButtonElement, key: Action, text: string) => {
      el.type = 'button'; el.dataset.carry = key
      el.innerHTML = `<kbd>${key}</kbd><span>${text}</span>`
      el.addEventListener('click', () => this.act(key))
      this.controls.append(el)
    }
    button(this.consume,'Q',eatLabel)
    button(document.createElement('button'),'G',throwLabel)
    button(this.swap,'X',nextLabel)
    window.addEventListener('keydown', ev => {
      if (ev.defaultPrevented || ev.repeat || ev.ctrlKey || ev.metaKey || ev.altKey) return
      if ((ev.target as HTMLElement)?.closest?.('textarea,input,select,[contenteditable]')) return
      if (ev.code !== 'KeyG' && ev.code !== 'KeyQ' && ev.code !== 'KeyX') return
      if (this.act(ev.code.slice(3) as Action)) { ev.preventDefault(); ev.stopImmediatePropagation() }
    },true)
    crowd.usingItem = () => this.view.busy || !!this.windup
  }
  private act(key: Action) {
    const { cart } = this.store
    if (!this.active || this.blocked() || this.e.locked || this.e.mode !== 'walk' || this.crowd.swinging || this.view.busy || this.windup || cart.pending.length || !cart.owned.length) return false
    unlockAudio()
    if (key === 'X') {
      if (!cart.cycle()) return false
      sfx.blip()
    } else {
      const sku = cart.held!
      // Capture the current model even for a same-frame payment and use.
      this.view.update(0,sku,true,false)
      this.view.play(key === 'G' ? 'throw' : isDrink(sku) ? 'drink' : 'eat')
      cart.useHeld()
      if (key === 'G') { this.windup = { sku, remaining: .29 }; sfx.whoosh(false) }
      else sfx.blip()
    }
    return true
  }
  private launch(sku: number) {
    const camera = this.e.camera
    const root = makeHeldModel(sku)
    const velocity = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(16)
    velocity.y += 1.05
    root.position.set(.09,-.135,-.18).applyQuaternion(camera.quaternion).add(camera.position)
    root.quaternion.copy(camera.quaternion)
    this.scene.add(root)
    this.shots.push({root,velocity,floor:this.e.debugState().floor,age:0})
  }
  private fly(shot: Shot, dt: number) {
    const { root, velocity } = shot, p = root.position
    shot.age += dt
    if (shot.age > 3) return false
    root.rotateX(9*dt); root.rotateZ(4*dt)
    const count = Math.max(1,Math.ceil(velocity.length()*dt/.12)), step = dt/count
    for (let i=0;i<count;i++) {
      this.previous.copy(p)
      velocity.y -= 10.85*step
      p.addScaledVector(velocity,step)
      const west = inWest(p.x,p.z,shot.floor)
      const floor = west ? floorAt(p.x,p.z,shot.floor) : walkHeight(p.x,p.z,shot.floor)
      if (floor === undefined || p.y < floor+.075 || (!west && insideSolid(p,.04))) {
        sfx.thud(); return false
      }
      shot.floor = floor
      if (this.bike.hit(this.previous,p) || this.crowd.hitItem(this.previous,p)) {
        this.hits++
        return false
      }
    }
    return true
  }
  update(dt: number, active: boolean, paused: boolean) {
    const { cart } = this.store, {x,z} = this.e.pos
    const moved = Math.hypot(x-this.lastX,z-this.lastZ)
    this.lastX=x; this.lastZ=z
    this.active = active && !paused && !this.blocked()
    if (!active || moved > 3) {
      this.windup = undefined
      for (const shot of this.shots) this.scene.remove(shot.root)
      this.shots.length = 0
    }
    if (this.active && this.windup && (this.windup.remaining -= dt) <= 0) {
      this.launch(this.windup.sku); this.windup = undefined
    }
    for (let i=this.shots.length-1;i>=0;i--) {
      const shot=this.shots[i]
      if (this.active && !this.fly(shot,dt)) {
        this.scene.remove(shot.root); this.shots.splice(i,1)
      }
    }
    const sku = cart.held, show = this.active && !this.e.locked && !this.crowd.swinging
    this.view.update(paused ? 0 : dt,sku,show,moved>dt*.35 && moved<2)
    if (!show) this.view.setHidden()
    this.controls.hidden = !show || sku===null || !!cart.pending.length || this.view.busy || !!this.windup
    this.aim.hidden = this.controls.hidden || document.body.classList.contains('in-seven')
    if (this.controls.hidden || sku===null) return
    const host = document.body.classList.contains('in-seven') ? this.store.buttons : this.ui
    if (this.controls.parentElement !== host) host.append(this.controls)
    const label = `${GOODS[sku].name}${cart.owned.length>1?' · '+cart.owned.length:''}`
    if (label !== this.lastLabel) {
      this.lastLabel = label; this.label.textContent=label
      this.consume.lastElementChild!.textContent = isDrink(sku) ? drinkLabel : eatLabel
      this.swap.hidden = cart.owned.length < 2
    }
  }
}
