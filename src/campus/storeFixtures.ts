import * as THREE from 'three'
import { SHOP_SHELF_FOOTPRINTS } from './shopDisplay'
import { shopLocal, SHOP_Y } from './shopWalk'
import type { StoreSlot } from './storeGoods'

// Only the shop portion of these *shared* survey meshes is superseded. The burger
// shop, wall and ceiling, pillars and floor belong to the original campus, not this fit-out.
export function removeOldStock(scene: THREE.Scene) {
  const zones = SHOP_SHELF_FOOTPRINTS.map(({u0,u1,v0,v1}) => [u0-.075,u1+.075,v0-.07,v1+.07])
  zones.push([19.23,21.90,-2.78,2.32], [15.47,21.94,-12.04,-11.19], [21.15,21.94,-11.29,-2.76], [10.61,13.78,-12.04,-11.30])
  for (const id of [22,24,26]) {
    const mesh = scene.getObjectByName(`STUDIO/i_food/${id}`) as THREE.Mesh | undefined
    if (!mesh?.geometry.index) continue
    const g = mesh.geometry, pos = g.getAttribute('position'), ids = g.index!, keep: number[] = []
    const point = new THREE.Vector3()
    const inShop = Array.from({length:pos.count}, (_,i) => {
      point.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrix)
      const {u,v} = shopLocal(point.x, point.z)
      return {u,v,y:point.y-SHOP_Y}
    })
    for (let i=0;i<ids.count;i+=3) {
      const a = ids.getX(i), b = ids.getX(i+1), c = ids.getX(i+2)
      const p=inShop[a], q=inShop[b], r=inShop[c]
      const u=(p.u+q.u+r.u)/3, v=(p.v+q.v+r.v)/3, h=(p.y+q.y+r.y)/3
      // The 2.30 m drop ceiling shares mesh 22 with the racks, and its recessed
      // lights (2.296 m) share atlas 24 with products. Keep all faces reaching
      // the ceiling, including vertical trim whose centroid is below it.
      if (Math.max(p.y,q.y,r.y)>=2.25) { keep.push(a,b,c); continue }
      if (id===24 && u>10.55 && v<2.42) continue
      if (h>=-.04 && zones.some(([l,t,s,f])=>u>l && u<t && v>s && v<f)) continue
      keep.push(a,b,c)
    }
    g.setIndex(keep)
  }
}

// Every visible can, bottle and numeral is modelled. The fridges and register use just
// a few instanced meshes, independent of how many products are currently for sale.
export function makeFixtures() {
  const root=new THREE.Group()
  root.name='seven:counter-and-coolers'
  const cube=new THREE.BoxGeometry(), cylinder=new THREE.CylinderGeometry(.5,.5,1,10)
  const temp=new THREE.Object3D(), ink=new THREE.Color()
  type Part = { matrix:THREE.Matrix4;color:number }
  const boxes:Part[]=[], rounds:Part[]=[], slots:StoreSlot[]=[], groups:Part[][]=[]
  const teal=0x105954, cream=0xfdf1da, orange=0xf39b36, dark=0x162b32, mint=0x65d6be
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number, round=false, tilt=0) {
    temp.position.set(x,y,z);temp.rotation.z=tilt;temp.scale.set(w,h,d);temp.updateMatrix()
    const part={matrix:temp.matrix.clone(),color};(round?rounds:boxes).push(part);return part
  }
  // Leave the staff exit open at v=-2.73. Long counter faces -u.
  box(19.91,.47,-.22,.89,.94,4.82,teal)
  box(19.9,.965,-.22,1.02,.07,4.92,0xffedd1)
  box(19.425,.12,-.22,.09,.23,4.78,dark)
  for(let i=0;i<42;i++) box(19.45,.51,-2.56+i*.114,.045,.59,.076,0x20716c)
  box(19.397,.871,-.22,.07,.076,4.82,orange)
  box(19.396,.786,-.22,.07,.05,4.82,cream)
  box(19.39,.486,-.36,.06,.445,1.18,dark)
  for (const v of [-.51,-.22]) {
    box(19.35,.616,v,.023,.052,.211,cream)
    box(19.35,.478,v+.046,.024,.277,.054,cream,false,0)
  }
  // POS register, second screen, paper roll, card reader and scanning window.
  for(const v of [-1.67,.62]) {
    box(19.95,1.04,v,.38,.08,.48,dark);box(19.95,1.18,v,.067,.26,.085,dark)
    box(19.928,1.32,v,.078,.303,.488,dark,false,.13)
    box(19.882,1.32,v,.016,.258,.431,0x25484b,false,.13)
    box(19.86,1.409,v,.027,.022,.39,mint,false,.13)
    box(19.72,1.036,v+.43,.261,.072,.216,dark,false,.16)
    box(19.705,1.075,v+.43,.158,.013,.163,mint,false,.16)
    box(20.13,1.071,v-.43,.27,.142,.22,dark);box(20.127,1.14,v-.43,.1,.032,.14,cream)
    box(19.656,1.013,v-.41,.36,.025,.42,0x344850);box(19.656,1.028,v-.41,.19,.009,.32,0x86a6a5)
    box(19.656,1.034,v-.41,.016,.006,.29,0xd14a38)
  }
  // Back wall, ledges and bags behind the cashier.
  box(21.817,1.46,-.24,.13,2.92,5.14,0xf4dfb7)
  box(21.74,2.12,-.24,.06,.4,5.11,teal);box(21.735,1.87,-.24,.09,.064,5.11,orange)
  for(const v of [-1.69,1.15]) {
    box(21.51,.53,v,.5,1.05,1.54,0x916847);box(21.51,1.074,v,.56,.043,1.58,cream)
    box(21.48,1.382,v,.49,.59,.5,dark);box(21.231,1.477,v,.02,.18,.36,0x63a4a5)
    box(21.22,1.29,v,.07,.1,.065,0xbbc5bf);box(21.18,1.163,v,.22,.141,.13,cream,true)
    for(let i=0;i<5;i++)box(21.46,1.239,v+.38+i*.07,.28,.31,.047,0xc29964)
  }
  function cooler(u:number,v:number,side:boolean,width:number,sections:number) {
    // The open face is +v on the back wall and -u on the east wall.
    const rect=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,round=false)=>side?
      box(u-z,y,v+x,d,h,w,color,round):box(u+x,y,v+z,w,h,d,color,round)
    rect(0,1,-.49,width,2,.08,0xabc5be);rect(0,.128,-.24,width,.25,.55,teal)
    rect(0,1.972,-.24,width,.207,.58,teal);rect(0,1.92,.058,width,.03,.022,mint)
    for(let i=0;i<=sections;i++)rect(-width/2+i*width/sections,1,-.245,.041,2,.57,0xc9dad8)
    for(let j=0;j<5;j++) {
      const base=.303+.319*j
      rect(0,base-.015,-.232,width,.03,.559,cream);rect(0,base-.015,.051,width,.046,.018,0x315753)
      for(let s=0;s<sections;s++){
        const n=Math.floor(width/sections/.15),sku=[3,1,0,3,1][(j+s)%5]
        for(let i=0;i<n;i++) {
          const x=-width/2+width/sections*(s+(i+.5)/n),z=-.089
          const can=sku===3, tall=can?.163:.205, color=can?0x603629:sku?0xa0af49:0x81c5e4
          groups.push([rect(x,base+tall*.5,z,.105,tall,.105,color,true),
            rect(x,base+tall*.46,z,.108,.072,.108,can?0xf1bd6c:sku?0x1e6b49:0xf3fbf9,true),
            rect(x,base+tall+.01,z,can?.11:.076,.022,can?.11:.076,can?0xc9c8bd:color,true),
            rect(x,base+tall+.028,z,can?.041:.048,can?.008:.036,can?.041:.048,can?0x636668:sku?0x184b3a:0x28679d,true)])
          slots.push({u:side?u-z:u+x,v:side?v+x:v+z,y:base+.108,rack:side?6:5,side:1,sku})
        }
      }
    }
  }
  cooler(18.683,-11.35,false,6.23,4);cooler(12.2,-11.47,false,3,2);cooler(21.29,-7.024,true,8.35,6)
  const build=(list:Part[],geo:THREE.BufferGeometry,name:string)=>{
    const mat=new THREE.MeshLambertMaterial({color:0xffffff,emissive:0x111111})
    const mesh=new THREE.InstancedMesh(geo,mat,list.length);mesh.name='seven:'+name
    list.forEach(({matrix,color},i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,ink.setHex(color))})
    mesh.computeBoundingSphere();root.add(mesh);return mesh
  }
  build(boxes,cube,'pos');const drinks=build(rounds,cylinder,'drinks')
  const ids=new Map(rounds.map((p,i)=>[p,i])), hidden=new THREE.Matrix4().makeScale(0,0,0)
  const setVisible=(id:number,show:boolean)=>{
    for (const part of groups[id]) drinks.setMatrixAt(ids.get(part)!,show?part.matrix:hidden)
    drinks.instanceMatrix.needsUpdate=true
  }
  // Seven-segment LED customer display on both tills, driven by the actual subtotal.
  const led=new THREE.InstancedMesh(cube,new THREE.MeshBasicMaterial({color:0xbaffd4}),42)
  led.frustumCulled=false;root.add(led);let last=-1, lastCustomer=-1
  function total(amount:number,customer=0) {
    if(last===amount && lastCustomer===customer)return
    last=amount;lastCustomer=customer;led.count=0
    for (const [v,digits] of [[-1.67,String(customer).padStart(3,' ')],[.62,String(amount).padStart(3,' ')]] as const) for (let i=0;i<3;i++) {
      if(digits[i]===' ')continue
      const mask=[63,6,91,79,102,109,125,7,127,111][+digits[i]]
      ;[[0,2],[1,1],[1,-1],[0,-2],[-1,-1],[-1,1],[0,0]].forEach(([x,y],k)=>{
        if(!(mask&(1<<k)))return
        temp.position.set(19.864-y*.0039,1.306+y*.03,v+(i-1)*.102+x*.03)
        temp.rotation.z=.13;temp.scale.set(.009,x?.052:.01,x?.01:.053);temp.updateMatrix()
        led.setMatrixAt(led.count++,temp.matrix)
      })
    }
    led.instanceMatrix.needsUpdate=true
  }
  total(0)
  return { root, slots, setVisible, total }
}
