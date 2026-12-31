import * as THREE from 'three'
import '../styles/store.css'
import welcome from '../assets/clerk-welcome.mp3'
import paid from '../assets/clerk-paid.mp3'
import chase from '../assets/clerk-chase.mp3'
import down from '../assets/clerk-down.mp3'
import type { Explorer } from './explorer'
import type { CampusCrowd } from './crowd'
import { COS, SIN, SHOP_X, SHOP_Y, SHOP_Z, shopPoint, shopLocal } from './shopWalk'
import { StoreCart, local as l } from './storeCart'
import { createStoreGoods, type StoreSlot } from './storeGoods'
import { makeFixtures } from './storeFixtures'
import { makeStoreClerk } from './storeClerk'
import { TILL, atTill, inside, crossedExit, ClerkRoute, dist, selectStock, type Spot } from './storeRoute'
import { ChaseClock, formatRun } from './chaseRank'
import { ShopperSim } from './shopperSim'
import { ShopperScene } from './shopperScene'
import { sfx, unlockAudio, voiceBus } from './sfx'

const rotation=Math.atan2(SIN,COS)
const lines={
  welcome:[welcome,l('歡迎光臨，結帳這邊喔！','欢迎光临，结账这边哦！','Welcome! Check out over here!','いらっしゃいませ！お会計はこちらです。'),2.2],
  paid:[paid,l('謝謝！祝你抽到發票，選到課！','谢谢！祝你抽到发票，选到课！','Thanks! Good luck with the receipt lottery and course registration!','レシートくじも履修抽選も当たりますように！'),3.45],
  chase:[chase,l('欸！同學，你還沒結帳啦！','喂！同学，你还没结账啦！','Hey! You haven’t paid yet!','ちょっと！お会計がまだだよ！'),2.4],
  down:[down,l('早八怎麼沒看你跑這麼快？','早八怎么没看你跑这么快？','Why don’t you run this fast to your 8 a.m. class?','朝イチの授業にもその速さで走れば？'),4.6],
} as const
const labels={
  till:l('收銀台','收银台','Checkout','レジ'), pay:l('結帳','结账','Pay','支払う'),
  take:l('拿取','拿取','Take','取る'),back:l('放回','放回','Return','戻す'),
  balance:l('錢包','钱包','Wallet','残高'), basket:l('未結帳','未结账','Unpaid','未会計'),
  clerk:l('店員','店员','Clerk','店員'), bought:l('已付款','已付款','Paid','会計済み'),
  down:l('被店員撂倒！商品已收回','被店员撂倒！商品已收回','Knocked down! Items recovered.','店員に倒された！商品は回収された'),
  chase:l('店員追來了！','店员追来了！','Clerk in pursuit!','店員が追ってきた！'),
  wait:l('店員正在回來','店员正在回来','Clerk coming back','店員が戻っています'),
  low:l('餘額不足，請先放回商品','余额不足，请先放回商品','Not enough cash. Return an item.','残高不足。商品を戻してください'),
  full:l('購物籃已滿','购物篮已满','Basket full','かごがいっぱいです'),
  shelves:l('靠近貨架，對準商品','靠近货架，对准商品','Face an item on the shelf','棚の商品に照準を合わせる'),
  warning:l('離店前請先結帳','离店前请先结账','Pay before leaving','お会計をお忘れなく'),
}
function setText(node:HTMLElement,str:string){if(node.textContent!==str)node.textContent=str}
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x))
const smooth=(v:number)=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)}

export function startInShop(e:Explorer) {
  e.arriveAt({...shopPoint(11.69,.46),y:SHOP_Y,yaw:rotation-.81})
  e.pitch=-.13
}

export class CampusStore {
  readonly route=new ClerkRoute()
  private root=new THREE.Group()
  private goods=createStoreGoods()
  private fixtures=makeFixtures()
  private clerk=makeStoreClerk()
  readonly slots:StoreSlot[]=[...this.goods.slots,...this.fixtures.slots]
  readonly cart=new StoreCart(this.slots,(i,visible)=>{
    const n=this.goods.slots.length
    if(i<n)this.goods.setVisible(i,visible);else this.fixtures.setVisible(i-n,visible)
  })
  readonly shoppers = new ShopperSim(this.slots,this.cart)
  private visitors?: ShopperScene
  private hud=document.createElement('section')
  private money=document.createElement('div')
  private subtotal=document.createElement('strong')
  private note=document.createElement('div')
  private aim=document.createElement('i')
  private receipt=document.createElement('div')
  private use=document.createElement('button')
  private undo=document.createElement('button')
  private message=document.createElement('div')
  private arrow=document.createElement('i')
  private point=new THREE.Vector3()
  private previous?:Spot
  private time=0
  private saying=0
  private hintUntil=0
  private hint=''
  private receiptUntil=0
  private greetingAfter=0
  private activeVoice?:AudioBufferSourceNode
  private sounds=new Map<string,Promise<AudioBuffer>>()
  private serial=0
  private locked=false
  private target=-1
  private action:'take'|'pay'|null=null
  readonly clock=new ChaseClock()
  private timer=document.createElement('div')
  private readout=document.createElement('b')
  private clockLabel=document.createElement('span')
  readonly buttons=document.createElement('div')
  private active=false
  constructor(scene:THREE.Scene,private e:Explorer,private crowd:CampusCrowd,private ui:HTMLElement,private blocked:()=>boolean,private voiceEnabled:()=>boolean) {
    this.root.position.set(SHOP_X,SHOP_Y,SHOP_Z);this.root.rotation.y=rotation
    this.root.name='seven:store';this.root.add(this.goods.root,this.fixtures.root);this.root.visible=false
    scene.add(this.root);this.clerk.root.visible=false;crowd.setClerk(this.clerk.root)
    this.hud.className='seven';this.hud.hidden=true;this.hud.setAttribute('aria-label','SEVEN SEVEN')
    this.money.className='seven-money';this.note.className='seven-note';this.message.className='seven-say'
    this.receipt.className='seven-receipt';this.aim.className='seven-aim';this.arrow.className='seven-arrow'
    this.message.setAttribute('role','status');this.receipt.setAttribute('role','status')
    const bar=document.createElement('div');bar.className='seven-bar'
    const logo=document.createElement('b');logo.textContent='SEVEN SEVEN'
    bar.append(logo,this.money,this.subtotal)
    this.timer.className='seven-time';this.timer.hidden=true;this.timer.setAttribute('role','timer')
    this.timer.append(this.clockLabel,this.readout);this.hud.append(this.timer)
    const buttons=this.buttons;buttons.className='seven-buttons'
    for (const [button,key] of [[this.use,'F'],[this.undo,'Q']] as const) {
      button.type='button';button.dataset.store=key;button.innerHTML=`<kbd>${key}</kbd><span></span>`
      button.onclick=()=>this.act(key);buttons.append(button)
    }
    this.hud.append(bar,this.aim,this.note,this.arrow,this.message,this.receipt,buttons);ui.append(this.hud)
    window.addEventListener('keydown',event=>{
      if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.repeat||this.hud.hidden||this.blocked())return
      if((event.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]'))return
      if(event.code==='KeyF'&&this.action||event.code==='KeyQ'&&!this.undo.hidden){
        event.preventDefault();event.stopImmediatePropagation();this.act(event.code==='KeyF'?'F':'Q')
      }
    },true)
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stopVoice()})
  }
  private stopVoice(){this.serial++;this.activeVoice?.stop();this.activeVoice=undefined}
  private say(which:keyof typeof lines, ambient=false) {
    this.stopVoice()
    const [url,text,length]=lines[which]
    const until=this.time+length
    if(!ambient){this.saying=until;setText(this.message,`${labels.clerk}　${text}`)}
    const bus=voiceBus(), serial=this.serial
    if(!bus||!this.voiceEnabled()||document.hidden)return
    let request=this.sounds.get(url)
    if(!request){request=fetch(url).then(r=>r.arrayBuffer()).then(data=>bus.context.decodeAudioData(data));this.sounds.set(url,request)}
    request.then(buffer=>{
      if(this.serial!==serial||!this.voiceEnabled()||this.time>=until)return
      const source=bus.context.createBufferSource();source.buffer=buffer;source.connect(bus);source.start()
      this.activeVoice=source;source.onended=()=>{if(this.activeVoice===source)this.activeVoice=undefined}
    }).catch(()=>this.sounds.delete(url))
  }
  private locate():Spot {return {...shopLocal(this.e.pos.x,this.e.pos.z),y:this.e.debugState().floor}}
  private pick(p:Spot) {
    const e=this.e
    if(!inside(p)||e.seated||e.airborne||e.locked||this.route.phase!=='till')return -1
    return selectStock(this.slots,this.cart.absent,p,e.camera.position.y-SHOP_Y,e.yaw-rotation,e.pitch)
  }
  private tip(text:string,sec=1.4){this.hint=text;this.hintUntil=this.time+sec}
  private act(key:string) {
    const {cart,e}=this,p=this.locate()
    if(!this.active||this.blocked()||e.mode!=='walk'||e.locked||e.airborne||e.seated||this.route.phase!=='till')return
    unlockAudio()
    if(key==='Q') {
      if(cart.pending.length&&inside(p)){
        const item=cart.putBack()!
        this.tip(`${labels.back} ${item.name}`);sfx.blip()
      }
    } else if(this.action==='pay'&&atTill(p)&&cart.pending.length){
      const items=cart.pending.map(i=>cart.product(i)), amount=cart.total
      if(!cart.pay()){this.tip(labels.low,2);return}
      sfx.ding();this.say('paid');this.hintUntil=0
      const list=[...new Set(items)].map(it=>`${it.name} × ${items.filter(a=>a===it).length}`)
      this.receipt.textContent=`${labels.bought}　NT$${amount}\n${list.join('  ·  ')}`
      this.receiptUntil=this.time+4.1
    }else if(this.action==='take'&&this.target>=0&&this.pick(p)===this.target){
      if(!cart.take(this.target)){this.tip(labels.full);return}
      this.tip(`+ ${cart.product(this.target).name}　$${cart.product(this.target).price}`,1)
      this.receiptUntil=0;sfx.blip()
    }
    this.renderHud(p)
  }
  private renderHud(p:Spot){
    const {cart,e,route}=this,phase=route.phase, n=cart.pending.length, total=cart.total
    this.fixtures.total(total,this.shoppers.registerTotal)
    const inStore=inside(p),fighting=phase==='chase'||phase==='punch'||phase==='down'
    const shopping=inStore||fighting||this.saying>this.time||this.receiptUntil>this.time
    if(!shopping&&!this.active)return
    this.active=shopping
    this.hud.hidden=!shopping
    document.body.classList.toggle('in-seven',shopping)
    if(!shopping){this.action=null;this.target=-1;return}
    this.hud.classList.toggle('seven-alert',fighting)
    this.hud.classList.toggle('seven-fall',phase==='down')
    setText(this.money,`${labels.balance} $${cart.cash}`)
    setText(this.subtotal,n?`${labels.basket} ${n} · $${total}`:cart.owned.length?`${labels.bought} × ${cart.owned.length}`:'')
    this.subtotal.hidden=!n&&!cart.owned.length
    this.message.hidden=this.time>=this.saying
    this.receipt.hidden=this.time>=this.receiptUntil
    const can=inStore&&phase==='till'&&!e.airborne&&!e.seated&&!e.locked
    this.target=can?this.pick(p):-1
    this.action=can&&atTill(p)&&n?'pay':this.target>=0?'take':null
    this.use.hidden=!this.action
    this.undo.hidden=!(can&&n)
    if(!this.undo.hidden) setText(this.undo.lastElementChild as HTMLElement,`${labels.back} ${cart.product(cart.pending[n-1]).name}`)
    this.timer.hidden=!fighting
    if(fighting) {
      setText(this.clockLabel,phase==='chase'?l('逃跑中','逃跑中','On the run','逃走中'):l('被抓到了','被抓到了','Caught','捕まった'))
      setText(this.readout,formatRun(this.clock.ms))
    }
    this.aim.hidden=this.target<0
    if(this.target>=0) {
      const s=this.slots[this.target], it=cart.product(this.target), q=shopPoint(s.u,s.v)
      e.camera.updateMatrixWorld();const pt=this.point.set(q.x,SHOP_Y+s.y,q.z).project(e.camera)
      this.aim.style.left=`${50+pt.x*50}%`;this.aim.style.top=`${50-pt.y*50}%`
      setText(this.use.lastElementChild as HTMLElement,`${labels.take} ${it.name}　$${it.price}`)
    }else if(this.action==='pay')setText(this.use.lastElementChild as HTMLElement,`${labels.pay}　NT$${total}`)
    const close=atTill(p)
    const hint=phase==='down'?labels.down:fighting?labels.chase:phase==='return'?labels.wait:
      !inStore?'':n&&p.u<11.95&&p.v>-.5?labels.warning:this.time<this.hintUntil?this.hint:
      this.action?'':n?`${labels.till}　${Math.round(dist(p,TILL))} m`:this.receipt.hidden?labels.shelves:''
    setText(this.note,hint);this.note.hidden=!hint
    this.arrow.hidden=!can||!n||close||this.action!==null||this.time<this.hintUntil||hint===labels.warning
    if(!this.arrow.hidden) {
      const angle=Math.atan2(p.u-TILL.u,p.v-TILL.v)
      this.arrow.style.transform=`rotate(${e.yaw-rotation-angle}rad)`
    }
  }
  private release(){
    if(!this.locked)return
    this.locked=false;this.e.locked=false;this.e.camFx.dy=0;this.e.camFx.roll=0
  }
  private clear(){
    this.release();this.stopVoice();this.clock.cancel();this.route.reset();this.cart.reclaim();this.fixtures.total(0)
    this.saying=this.receiptUntil=this.hintUntil=0;this.active=false;this.hud.hidden=true
    document.body.classList.remove('in-seven');this.previous=undefined
  }
  private pursue(dt:number,p:Spot) {
    const {e,route}=this,old=route.phase
    if(old==='chase')this.clock.step(dt)
    route.update(dt,p)
    const phase=route.phase,t=route.timer
    if(phase==='punch') {
      if(old!=='punch'){
        this.clock.caught()
        e.stand();e.releaseControls();e.locked=true;this.locked=true;sfx.whoosh(true)
      }
      if(!e.reducedMotion){
        const face=rotation+Math.atan2(p.u-route.pos.u,p.v-route.pos.v)
        e.yaw+=wrap(face-e.yaw)*Math.min(1,dt*14);e.pitch+=(-.17-e.pitch)*Math.min(1,dt*14)
      }
    }else if(phase==='down'){
      if(old!=='down'){
        this.cart.reclaim();sfx.punchHit(1.2);sfx.thud();this.say('down')
        if(!e.reducedMotion){e.camFx.shake=.064;navigator.vibrate?.(40)}
      }
      const fall=smooth(t/.36)*(1-smooth((t-1.52)/.83))
      e.camFx.dy=-1.28*fall;e.camFx.roll=e.reducedMotion?0:.99*fall
    }else if(old==='down')this.release()
    const actor=this.clerk, q=shopPoint(route.pos.u,route.pos.v)
    actor.root.position.set(q.x,route.pos.y+actor.root.userData.profile.groundOffset+.012,q.z)
    actor.root.rotation.y=rotation+route.yaw
    const pose=phase==='punch'?'punch':phase==='down'?(t<.28?'punch':'angry'):route.speed?'jog':this.saying>this.time?'talk':dist(route.pos,p)<3?'listen':'idle'
    actor.animate(pose,this.time,Math.min(4.4,route.speed),route.distance*.55,0,dt,phase==='punch'?t*.48/.43:phase==='down'?Math.min(1,.48+t*.52/.28):0)
  }
  update(dt:number,walking:boolean,paused:boolean,backgroundOnly=false){
    const {route,cart}=this
    if(!walking){
      this.visitors?.hide()
      if(this.previous||this.active||this.locked)this.clear()
      const cam=this.e.camera.position
      this.clerk.root.visible=false
      this.root.visible=Math.abs(cam.y-SHOP_Y)<10&&Math.abs(cam.x-SHOP_X)<48&&Math.abs(cam.z-SHOP_Z)<48
      return
    }
    if(paused||backgroundOnly||this.blocked()){
      if(!this.hud.hidden){this.hud.hidden=true;document.body.classList.remove('in-seven');this.stopVoice()}
      if(backgroundOnly&&!paused){
        // 校門問答時只更新顧客及其店員，不啟動玩家結帳、追逐或額外載入店面。
        const p=this.locate()
        if(this.visitors&&this.root.visible)this.visitors.update(dt,p,this.e.camera,true)
        else this.shoppers.update(dt,p)
      }
      return
    }
    const p=this.locate(),before=this.previous
    const near=Math.abs(p.y-SHOP_Y)<3&&Math.abs(p.u-16)<30&&Math.abs(p.v+4)<28
    this.root.visible=near
    if(before&&(dist(p,before)>3||Math.abs(p.y-before.y)>1.35))this.clear()
    if(!near)this.visitors?.hide()
    if(!near&&route.phase==='till'){
      if(this.previous)this.clear()
      this.clerk.root.visible=false;return
    }
    this.time+=dt
    this.clerk.root.visible=true
    if(this.previous&&cart.pending.length&&route.phase==='till'&&crossedExit(this.previous,p)) {
      route.trigger(p);this.clock.start();this.say('chase')
    }else if(inside(p)&&(!this.previous||!inside(this.previous))&&this.time>=this.greetingAfter&&route.phase==='till'){
      this.say('welcome');this.greetingAfter=this.time+12
    }
    this.previous=p
    this.pursue(dt,p)
    if(near){
      this.visitors??=new ShopperScene(this.shoppers,this.ui,(root,hooks)=>this.crowd.addActor(root,hooks),event=>this.say(event,true))
      this.visitors.update(dt,p,this.e.camera,route.phase!=='till'||this.time<this.saying||this.time<this.receiptUntil)
    }
    this.renderHud(p)
  }
}
