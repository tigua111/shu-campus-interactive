import * as THREE from 'three'
import { SHOP_X, SHOP_Z, SHOP_Y, COS, SIN, shopLocal } from './shopWalk'
import { trimShopHedges } from './shopHedges'
import { addShopDisplays } from './shopDisplay'
import { removeOldStock } from './storeFixtures'

export function finishShops(scene: THREE.Scene) {
  scene.getObjectByName('shop:interiors')?.removeFromParent()
  removeOldStock(scene)
  trimShopHedges(scene)
  const apron = scene.getObjectByName('SHOPS/p_shops2/8') as THREE.Mesh | undefined
  if (apron) {
    // The imported western half of the apron faces down. Keep its original UVs and sloped drain edge.
    const material = (apron.material as THREE.Material).clone()
    material.side = THREE.DoubleSide
    apron.material = material
    // The apron continues beneath i_food/27 at precisely the same height.
    // Lower its level section only; keep the tile, furniture and decals in place.
    const p=apron.geometry.getAttribute('position')
    for(let i=0;i<p.count;i++) {
      const y=p.getY(i)*apron.scale.y+apron.position.y
      if(Math.abs(y-SHOP_Y)<.001) p.setY(i,p.getY(i)-.012/apron.scale.y)
    }
    p.needsUpdate=true
  }
  // Mirrored scenery and the opaque black contact cards (30) from the guide.
  for (const id of [23,25,29,30,32,34]) scene.getObjectByName(`STUDIO/i_food/${id}`)?.removeFromParent()
  const glass = scene.getObjectByName('STUDIO/i_food/26') as THREE.Mesh | undefined
  if (glass) {
    // Slide one panel behind the neighbouring fixed pane, leaving both jambs in place.
    const pos = glass.geometry.getAttribute('position')
    const inv = glass.matrix.clone().invert()
    const p = new THREE.Vector3()
    for (let i=0; i<pos.count; i++) {
      p.fromBufferAttribute(pos,i).applyMatrix4(glass.matrix)
      const { u, v } = shopLocal(p.x,p.z)
      if (Math.abs(v+1.6) > 0.015 || u<7.58 || u>8.72 || p.y>SHOP_Y+2.1) continue
      p.x -= COS*1.20 + SIN*0.055
      p.z += SIN*1.20 - COS*0.055
      p.applyMatrix4(inv)
      pos.setXYZ(i,p.x,p.y,p.z)
    }
    pos.needsUpdate = true
    glass.geometry.computeBoundingSphere()
  }
  const group = new THREE.Group()
  group.name = 'shop:interiors'
  group.position.set(SHOP_X,SHOP_Y,SHOP_Z)
  group.rotation.y = Math.atan2(SIN,COS)
  scene.add(group)
  const cube = new THREE.BoxGeometry(1,1,1)
  const finishes = new Map<number,THREE.MeshStandardMaterial>()
  function box(name:string, u:number, h:number, v:number, w:number, height:number, depth:number, color:number) {
    let mat = finishes.get(color)
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({ color, roughness:0.78 })
      finishes.set(color,mat)
    }
    const part = new THREE.Mesh(cube,mat)
    part.name = 'shop:'+name
    part.position.set(u,h,v)
    part.scale.set(w,height,depth)
    part.castShadow = part.receiveShadow = true
    group.add(part)
    return part
  }
  box('apron-slab',-6.77,-0.32,2.15,13.62,0.60,2.55,0x827d74)
  box('apron-base',-6.8,-0.61,3.85,13.7,0.52,1.02,0x837f79)
  box('lobby-slab',11.42,-0.17,2.45,22.89,0.3,4.54,0x79756d)
  box('store-slab',16.1,-0.17,-4.78,11.9,0.31,14.72,0xc2b9ab)
  box('burger-slab',6.98,-0.135,-3.1,6.4,0.25,3.05,0xc7a784)
  box('checkout-back',22.02,1.84,-0.12,0.14,3.72,5.7,0xe6dfcf)
  box('checkout-return',21.19,1.65,2.49,1.75,3.32,0.13,0xd2c3a9)
  // Keep the model's pale wood counter. Add a worktop, plinth and till facing the customer area.
  box('counter',4.7,0.53,-3.6,0.75,1.06,1.84,0xc39a72)
  box('counter-top',4.7,1.153,-3.6,0.85,0.045,1.94,0xf1e4cf)
  box('skirting',5.085,0.064,-3.6,0.032,0.128,1.86,0x74533a)
  box('register-base',4.73,1.195,-3.03,0.27,0.04,0.32,0x2e3032)
  box('register-arm',4.71,1.29,-3.03,0.06,0.18,0.058,0x272726)
  box('register',4.73,1.43,-3.03,0.055,0.236,0.37,0x252426).rotation.z = -0.11
  box('display',4.763,1.43,-3.03,0.012,0.197,0.33,0x365955).rotation.z = -0.11
  box('tray',4.87,1.197,-3.88,0.29,0.037,0.44,0x62332a)
  addShopDisplays(scene)
}
