import * as THREE from 'three'
import { makeCrowdActor, type CampusPose } from './crowdActor'
import { makeHeldModel } from './heldModels'
import { COS, SIN, shopPoint } from './shopWalk'

export interface ShopperFrame {
  pos: { u: number; v: number; y: number }
  yaw: number
  speed: number
  distance: number
  time: number
  action: 'idle' | 'walk' | 'run' | 'pick' | 'pay' | 'eat' | 'drink' | 'fall' | 'rise' | 'talk' | 'phone' | 'look'
  progress: number
  sku: number | null
  shelfHeight?: number
  reaction?: number
}

const angle = Math.atan2(SIN, COS)
const poses: Record<ShopperFrame['action'], CampusPose> = {
  idle: 'idle', walk: 'walk', run: 'jog', pick: 'idle', pay: 'talk', eat: 'idle', drink: 'idle',
  fall: 'recoil', rise: 'idle', talk: 'talk', phone: 'phone', look: 'idle',
}

/** Same adult skeleton and wardrobe as pedestrians. Use the existing two-bone arm
 * solver so the hand reaches the shelf, reader or mouth, not a generic phone pose. */
export function makeShopperActor(id: number) {
  const role = id%5===0 ? 'teacher' : 'student'
  const { root, animate, hands } = makeCrowdActor(id, role)
  root.name = `crowd-shopper-${id}-${role}`
  root.userData.shopperRole = role
  const { right, grip, head, upper, rig, legs } = hands
  const models = new Map<number, THREE.Group>()
  const holder = new THREE.Group()
  right.add(holder)
  const handQ=new THREE.Quaternion(), upperQ=new THREE.Quaternion()
  const update = (frame:ShopperFrame,dt:number) => {
    const { pos, yaw, action, sku, progress:t }=frame
    const p=shopPoint(pos.u,pos.v)
    root.position.set(p.x,pos.y+root.userData.profile.groundOffset,p.z)
    root.rotation.y=angle+yaw
    const flinch = (frame.reaction??0)>0 && action!=='fall' && action!=='rise'
    const lookT=THREE.MathUtils.clamp(Number.isFinite(t)?t:0,0,1)
    const lookSweep=action==='look'&&!flinch?Math.sin((lookT-.5)*Math.PI):0
    animate(flinch ? 'recoil' : poses[action],frame.time,frame.speed,frame.distance,
      action==='look'&&!flinch ? .28*lookSweep : 0,dt,flinch ? 1-Math.min(1,frame.reaction!/.72) : t)
    if(action==='look'&&!flinch){
      const blend=1-Math.exp(-14*Math.min(Math.max(dt,0),.1))
      const priceFocus=Math.sin(Math.PI*lookT)
      head.rotation.x+=((.025+.14*priceFocus)-head.rotation.x)*blend
      head.rotation.z+=(-.035*lookSweep-head.rotation.z)*blend
    }
    if(hands.clipboard) hands.clipboard.visible=false
    if(hands.drink) hands.drink.visible=false
    if(action==='fall'||action==='rise') {
      const down=action==='fall'?THREE.MathUtils.smoothstep(t,.08,.93):1-THREE.MathUtils.smoothstep(t,.14,1)
      rig.position.y=-.792*down
      upper.rotation.x=-.27*down
      for(const leg of legs){
        leg.hip.rotation.x=-1.76*down
        leg.knee.rotation.x=.4*down+.86*Math.sin(Math.PI*down)
      }
    }
    const heldSku=action==='look'?null:sku
    holder.visible=heldSku!==null
    if(heldSku===null)for(const m of models.values())m.visible=false
    if(heldSku===null && action!=='pick' && action!=='pay') return
    const beat=Math.sin(Math.PI*t)
    const sip=action==='drink'||action==='eat' ? THREE.MathUtils.smoothstep(beat,0,.96):0
    const reach=action==='pick'?beat:action==='pay'?.8*beat:0
    const straw=heldSku!==null && heldSku>=8
    const height=action==='pick' ? THREE.MathUtils.clamp((frame.shelfHeight??1.22)/root.scale.y-.94,-.01,.59) : .34
    const y=.24+(height-.24)*reach+(straw?.20:.31)*sip
    const z=.28+.33*reach-(straw?.085:.077)*sip
    grip(.23-.195*sip-.13*reach,y,z,1)
    if(heldSku===null)return
    let model=models.get(heldSku)
    if(!model){
      model=makeHeldModel(heldSku)
      model.position.y=-.08
      holder.add(model);models.set(heldSku,model)
    }
    for(const m of models.values())m.visible=m===model
    // Counter-rotate the wrist: an upright cup must not tip with every stride.
    holder.position.set(0,-.068,0)
    right.getWorldQuaternion(handQ);upper.getWorldQuaternion(upperQ)
    holder.quaternion.copy(handQ.invert()).multiply(upperQ)
    holder.rotateX((straw?-.21:action==='drink'?-1.02:-.38)*sip)
    holder.rotateY(Math.PI)
    if(sip)head.rotation.x=.12*sip
  }
  return {root,update}
}
