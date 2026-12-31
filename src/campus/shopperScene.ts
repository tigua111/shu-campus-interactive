import * as THREE from 'three'
import { COS, SIN, lowerShop, shopPoint, shopLocal } from './shopWalk'
import { dist, type Spot } from './storeRoute'
import { GOODS } from './storeCart'
import { makeStoreClerk } from './storeClerk'
import { makeShopperActor } from './shopperActor'
import { ShopperSim, type Customer } from './shopperSim'
import { sfx } from './sfx'
import type { TaskHooks } from './taskBodies'

const angle=Math.atan2(SIN,COS)
const faces = [80,81,82,86,87,85,88,89,91,92,93]
const browsing = [
  ['我就看看，先不買。','等下節課再決定。','有沒有便宜一點的？','進來吹個冷氣。'],
  ['這排好像沒特價。','兩件打折，可是我只想買一件。','上週是不是比較便宜？','怎麼又換包裝了？'],
  ['算了，錢包說不行。','還是回去喝水好了。','沒看到想吃的，走吧。','省下來，晚餐加顆蛋。'],
]
const role=(a:Customer)=>faces[a.id]%5===0?'老師':'同學'
function remark(a:Customer) {
  if(a.reaction>0) return '欸！我還在買東西耶！'
  switch (a.phase) {
    case 'look': {
      if(!a.tour || a.age<.35 || a.age>3.4)return ''
      const line=a.stop===0 ? 0 : a.stop===a.tour.stops.length-1 ? 2 : 1
      return browsing[line][(a.id+a.visits+a.stop-line)%4]
    }
    case 'order':return a.sku===null?'微糖少冰，謝謝！':'我的飲料好了！'
    case 'browse':return ['上課前先補點咖啡因。','午餐就靠你了。','下節課在哪一棟啊？','這個有第二件六折嗎？'][a.id%4]
    case 'pay':return a.sku!==null ? `這個${GOODS[a.sku].name}，用載具。` : ''
    case 'snack':return a.action==='drink'?'活過來了。':'還好有買，餓死了。'
    case 'bolt':return a.speed && a.pos.u<13?'糟了，被發現了！':''
    case 'fall':return '我現在結帳還來得及嗎？'
    default:return ''
  }
}

/** The same instanced actor pass as the rest of campus. A single short line,
 * only for people in sight; no global mission banner or extra player controls. */
export class ShopperScene {
  private readonly cast: ReturnType<typeof makeShopperActor>[] = []
  private readonly clerk=makeStoreClerk(79)
  private readonly label=document.createElement('div')
  private readonly speaker=document.createElement('b')
  private readonly text=document.createElement('span')
  private readonly projected=new THREE.Vector3()
  constructor(readonly sim:ShopperSim,ui:HTMLElement,add:(root:THREE.Group,hooks?:TaskHooks)=>void,
    private readonly call:(event:'chase'|'down')=>void) {
    this.clerk.root.name='seven:second-register'
    this.clerk.root.visible=false
    add(this.clerk.root)
    for(const a of sim.people) {
      const actor=makeShopperActor(faces[a.id])
      this.cast.push(actor)
      actor.root.visible=false
      const stepAside: NonNullable<TaskHooks['yield']> = (from,goal) => {
        sim.yieldToPlayer(a,{...shopLocal(from.x,from.z),y:from.y},{...shopLocal(goal.x,goal.z),y:goal.y})
        const q=shopPoint(a.pos.u,a.pos.v)
        actor.root.position.set(q.x,a.pos.y+actor.root.userData.profile.groundOffset,q.z)
      }
      add(actor.root,{
        radius:.25, yield:stepAside,
        height:()=>a.phase==='fall'?1.03:1.81,
        hit: (from,kind)=>{
          if (a.phase==='fall'||a.phase==='rise'||a.reaction>0) return
          stepAside(from,actor.root.position)
          a.reaction=kind==='item'?.72:.61
        },
      })
    }
    this.label.className='npc-speech shopper-line';this.label.hidden=true
    this.label.append(this.speaker,this.text);ui.append(this.label)
  }
  hide() {
    this.label.hidden=true
    this.clerk.root.visible=false
    for(const actor of this.cast)actor.root.visible=false
  }
  private speech(camera:THREE.Camera,viewer:Spot) {
    const {sim,projected:p}=this
    let best=Infinity, name='',line='',x=0,y=0,upset=false
    camera.updateMatrixWorld()
    const speak=(pos:Spot,who:string,phrase:string,priority:number,height:number)=>{
      if(!phrase)return
      const d=dist(viewer,pos)
      if(d<1.15||d>8.5||d-priority>=best)return
      const q=shopPoint(pos.u,pos.v)
      p.set(q.x,pos.y+height,q.z).project(camera)
      if(Math.abs(p.x)>.91||p.y<-.87||p.y>.83||Math.abs(p.z)>1)return
      for(let k=.35;k<d-.28;k+=.24){
        const v=shopPoint(viewer.u+(pos.u-viewer.u)*k/d,viewer.v+(pos.v-viewer.v)*k/d)
        if(lowerShop(v.x,v.z)===null)return
      }
      best=d-priority;name=who;line=phrase;upset=priority>0
      x=(.5+.5*p.x)*innerWidth;y=(.5-.5*p.y)*innerHeight
    }
    if(sim.route.phase==='chase'||sim.route.phase==='punch')speak(sim.route.pos,'店員','同學，你還沒結帳啦！',20,1.95)
    for(const a of sim.people) speak(a.pos,role(a),remark(a),a.reaction>0?16:a===sim.runner?10:0,a.phase==='fall'?1.45:1.89)
    this.label.hidden=!line
    if(!line)return
    if(this.text.textContent!==line)this.text.textContent=line
    if(this.speaker.textContent!==name)this.speaker.textContent=name
    this.label.classList.toggle('upset',upset)
    const margin=Math.min(innerWidth*.43,116)
    this.label.style.left=`${Math.max(margin,Math.min(innerWidth-margin,x))}px`
    this.label.style.top=`${Math.max(innerHeight<=540?90:159,y)}px`
  }
  update(dt:number,p:Spot,camera:THREE.Camera,quiet:boolean) {
    const {sim,clerk}=this, r=sim.route, before=r.phase, paid=sim.totals.purchases, tea=sim.totals.drinks
    sim.update(dt,p)
    for(const a of sim.people) {
      const actor=this.cast[a.id], d=dist(a.pos,p)
      actor.root.visible=d<25
      if(actor.root.visible)actor.update(a,dt)
    }
    const d=dist(r.pos,p)
    clerk.root.visible=d<25
    if(clerk.root.visible){
      const w=shopPoint(r.pos.u,r.pos.v), t=r.timer
      clerk.root.position.set(w.x,r.pos.y+clerk.root.userData.profile.groundOffset+.012,w.z)
      clerk.root.rotation.y=angle+r.yaw
      const pose=r.phase==='punch'?'punch':r.phase==='down'?(t<.28?'punch':'angry'):r.speed?'jog':sim.line.length?'talk':'idle'
      clerk.animate(pose,sim.time,Math.min(4.4,r.speed),r.distance*.55,0,dt,
        r.phase==='punch'?t*.48/.43:r.phase==='down'?Math.min(1,.48+t*.52/.28):0)
    }
    if(quiet){this.label.hidden=true;return}
    if(paid!==sim.totals.purchases && d<5 || tea!==sim.totals.drinks && sim.people.some(a=>a.aisle==='tea' && dist(a.pos,p)<4))sfx.blip()
    if(before!==r.phase && (d<10||sim.runner && dist(sim.runner.pos,p)<8)){
      if(r.phase==='chase')this.call('chase')
      if(r.phase==='punch')sfx.whoosh(true)
      if(r.phase==='down'){sfx.punchHit(.6);this.call('down')}
    }
    this.speech(camera,p)
  }
}
