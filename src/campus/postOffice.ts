import * as THREE from 'three'
import { Batch, canvasTex } from './audPlaza'
import { COS, SIN, SHOP_X, SHOP_Y, SHOP_Z, POST, postSlide, shopLocal } from './shopWalk'

// p_shops2 shares the ATM, shop dividers and post-office mock-up with the other
// stores. Cut only the old bay. Keep the original scalloped awning and street ironwork.
function clearOldFront(scene: THREE.Scene) {
  for (const id of ['1','3','5','9','10','signs']) {
    const mesh = scene.getObjectByName(id === 'signs' ? 'SIGNS/p_signs/0' : `SHOPS/p_shops2/${id}`) as THREE.Mesh | undefined
    if (!mesh?.geometry.index) continue
    const g = mesh.geometry, pos = g.getAttribute('position'), ix = g.index!
    const keep: number[] = [], p = new THREE.Vector3()
    const points = Array.from({ length: pos.count }, (_, i) => {
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix)
      return { ...shopLocal(p.x,p.z), h:p.y-SHOP_Y }
    })
    for (let i=0;i<ix.count;i+=3) {
      const a=ix.getX(i), b=ix.getX(i+1), c=ix.getX(i+2), l=points[a], m=points[b], r=points[c]
      const lo=Math.min(l.u,m.u,r.u), hi=Math.max(l.u,m.u,r.u), far=Math.max(l.v,m.v,r.v)
      const top = Math.max(l.h,m.h,r.h), bottom=Math.min(l.h,m.h,r.h)
      if (id==='1') {
        if (lo> -6.22 && hi< -4.38 && hi-lo>1 && Math.min(l.v,m.v,r.v)>2.73 && top<2.82) continue
      } else if (lo>=-11.805 && hi<=-4.39 && far<2.99 && Math.min(l.v,m.v,r.v)>-1.05 && bottom<2.79 && top<3.07) continue
      keep.push(a,b,c)
    }
    if (keep.length!==ix.count) g.setIndex(keep)
  }
}

// The thin, printed elements share a single texture. Windows, trim, equipment,
// postal lockers and the room behind the glass have actual depth.
const labels = [
  ['世 新 大 學 郵 局', 'Shih Hsin University Post Office', '#672f37','#fff1da'],
  ['中華郵政', '自動櫃員機  ATM', '#f6f6ed','#00694e'],
  ['世新大學郵局', 'Shih Hsin University Post Office', '#25292a','#fffbed'],
  ['郵 政 服 務','POSTAL SERVICE','#087256','#f6f9ec'],
  ['壽 險 業 務','LIFE INSURANCE','#164f8b','#f2f7fc'],
  ['儲 匯 業 務','BANKING SERVICE','#087256','#f6f9ec'],
  ['i 郵箱','寄件・取件','#f3f7e9','#12674b'],
  ['包 裹','國內快捷','#125172','#f4f0d7'],
  ['郵 局','POST','#f9f8f2','#006748'],
  ['壽險窗口','1     保險・諮詢','#fefbf4','#b63438'],
  ['儲匯窗口','2     存款・匯款','#fefbf4','#b63438'],
  ['ATM','郵政金融卡','#084e72','#efefde'],
  ['郵務窗口','3     掛號・包裹','#fefbf4','#b63438'],
] as const
function lettering() {
  return canvasTex(1024,1024,ctx=>{
    ctx.textAlign='center';ctx.textBaseline='middle'
    labels.forEach(([title,subtitle,bg,fg],i)=>{
      const x=i%2*512,y=Math.floor(i/2)*144
      ctx.fillStyle=bg;ctx.fillRect(x,y,512,144)
      if(i===8 || i===6 || i===7){
        ctx.save();ctx.translate(x,y);ctx.scale(512/144,1)
        if(i===8){
          ctx.strokeStyle='#154174';ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(72,24,26,19,0,0,7);ctx.stroke()
          ctx.fillStyle='#b62a34';ctx.font='bold 33px sans-serif';ctx.fillText('郵',72,24)
          ctx.fillStyle=fg;ctx.font='bold 48px sans-serif';ctx.fillText('郵',72,69);ctx.fillText('局',72,118)
        }else{
          ctx.fillStyle=i===6?'#accecc':'#215e88';ctx.fillRect(0,0,144,88)
          ctx.fillStyle=i===6?'#127a62':'#ffc873';ctx.beginPath();ctx.arc(105,32,24,0,7);ctx.fill()
          ctx.fillStyle=i===6?'#fcfff8':'#d9aa70';ctx.fillRect(28,24,81,54)
          ctx.lineWidth=3;ctx.strokeStyle=i===6?'#348573':'#926835';ctx.beginPath();ctx.moveTo(28,24);ctx.lineTo(69,i===6?54:24);ctx.lineTo(109,24);ctx.stroke()
          if(i===7){ctx.fillStyle='#ffdb97';ctx.fillRect(61,24,14,54)}
          ctx.fillStyle=fg;ctx.font='bold 25px sans-serif';ctx.fillText(title,72,105);ctx.font='bold 15px sans-serif';ctx.fillText(subtitle,72,130)
        }
        ctx.restore();return
      }
      ctx.fillStyle=i===0?'#221c20':fg;ctx.font=`800 ${i===0?63:68}px 'Noto Sans TC',sans-serif`;ctx.fillText(title,x+256,y+54,458)
      ctx.fillStyle=fg;ctx.font=`600 ${i===0?33:35}px 'Noto Sans TC',sans-serif`;ctx.fillText(subtitle,x+256,y+(i===2?99:112),455)
      if(i===2){ctx.font='24px sans-serif';ctx.fillText('郵遞區號  Zip Code : 116301',x+256,y+130)}
    })
  })
}
function logo() {
  return canvasTex(512,512,ctx=>{
    ctx.clearRect(0,0,512,512);ctx.strokeStyle='#183b80';ctx.lineWidth=22
    ctx.beginPath();ctx.arc(256,199,174,0,Math.PI*2);ctx.stroke()
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#be2334';ctx.font='900 255px sans-serif';ctx.fillText('郵',256,196)
    ctx.font='bold 98px Georgia,serif';ctx.fillStyle='#007739';ctx.fillText('◂POST▸',256,460)
  })
}

export function installPostOffice(scene: THREE.Scene) {
  clearOldFront(scene)
  const root=new THREE.Group(), {center:C, glass:V, left:L, right:R,leaf}=POST
  root.name='shop:post-office';root.rotation.y=Math.atan2(SIN,COS);root.position.set(SHOP_X,SHOP_Y,SHOP_Z)
  scene.add(root)
  const batch = new Batch(), plates = new THREE.MeshBasicMaterial({map:lettering(), toneMapped:false})
  const steel=0x888782, dark=0x383339, trim=0x544345, burgundy=0x652d36, ivory=0xe8e7db, white=0xfcf9ec, green=0x08734e
  // Bake the shop's diffuse interior fill and directional shading per face. One
  // instanced draw includes every tile, louvre, cabinet door and ATM keypad.
  const parts:{m:THREE.Matrix4;color:THREE.Color}[]=[]
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number) {
    parts.push({m:new THREE.Matrix4().makeScale(w,h,d).setPosition(x,y,z),color:new THREE.Color(color)})
  }
  function sign(i:number,x:number,y:number,z:number,w:number,h:number,angle=0) {
    const plane=new THREE.PlaneGeometry(w,h),uv=plane.getAttribute('uv')
    for(let k=0;k<uv.count;k++)uv.setXY(k,(i%2*512+3+uv.getX(k)*506)/1024,1-(Math.floor(i/2)*144+3+(1-uv.getY(k))*138)/1024)
    batch.add(plates,plane.rotateY(angle).translate(x,y,z))
  }
  const metal=new THREE.MeshStandardMaterial({color:0xb4b3ab,metalness:.32,roughness:.45})
  const light=new THREE.MeshBasicMaterial({color:0xfff7dc,toneMapped:false})
  const pane=new THREE.MeshBasicMaterial({color:0x82b6ba,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide})
  // Exterior: the left ATM is set in the existing grey ribbed wall. The right pier
  // ends at -4.4, the original tea-shop reveal, not in the tea queue.
  for(const [x,w] of [[-10.56,2.56],[-5.01,1.22]]) {
    box(x,1.47,2.66,w,3.06,.22,0x454047)
    for(let j=0;j<89;j++)box(x,.048+j*.033,2.778,w,.004,.015,j%15===0?0x201f21:0x615b5e)
    box(x,.09,2.775,w,.14,.04,0x312e32)
  }
  box(-5.09,1.76,2.815,.37,.62,.067,0x252629)
  sign(8,-5.09,1.76,2.852,.34,.46)
  const atm=-10.84
  box(atm,1.165,2.82,1.18,2.17,.115,0xb9b8ad)
  box(atm,1.14,2.887,.963,2.01,.04,0xeeeae0)
  box(atm,1.315,2.915,.755,.91,.035,0x747477)
  box(atm,1.465,2.942,.62,.45,.037,0x242628)
  sign(11,atm,1.47,2.963,.504,.316)
  box(atm,.982,2.983,.75,.072,.186,0xb2b1ae)
  box(atm,.685,2.92,.61,.24,.036,0x48494d)
  box(atm,.70,2.95,.51,.042,.035,0x18191c)
  box(atm+.21,1.14,2.953,.215,.037,.055,0x0c4639)
  for(let i=0;i<12;i++)box(atm-.229+(i%3)*.055,1.205-Math.floor(i/3)*.047,2.946,.043,.034,.029,0xd6d6ce)
  sign(1,atm,1.966,2.914,.9,.305)
  box(atm,2.32,2.865,1.29,.093,.18,0x272628)
  box(atm,2.309,2.963,1.06,.046,.026,white)
  sign(2,-9.77,2.05,2.80,.69,.31)
  box(-9.77,1.27,2.796,.64,1.14,.033,0xe1dbd2)
  box(-9.77,1.767,2.82,.62,.074,.02,green)
  box(-9.77,1.185,2.82,.62,.036,.02,0x225276)
  box(-9.77,.84,2.82,.47,.121,.02,white)
  for(let k=0;k<10;k++)box(-9.77,1.72-.091*k,2.819,.52-(k%3)*.053,.009,.015,0xa6a198)
  // Deep covered vestibule, stone reveals, grey entry tiles and two pendant shades.
  box(C,2.946,1.92,3.68,.22,1.83,0x665252)
  for(let i=0;i<29;i++)box(L+.067+i*.126,2.82,1.93,.116,.035,1.73,0xbcb1a9)
  box(C,2.565,1.146,3.66,.51,.38,burgundy)
  box(C,2.312,1.16,3.66,.045,.43,0x351b1c)
  sign(0,C,2.547,1.344,2.14,.435)
  for(const x of [L+.046,R-.046]) {
    box(x,1.43,1.842,.092,2.86,1.846,trim)
    box(x,2.62,1.95,.13,.37,1.62,burgundy)
  }
  for(const x of [C-1.04,C+1.04]) {
    batch.add(metal,new THREE.CylinderGeometry(.017,.017,.18,8).translate(x,2.73,2.16))
    batch.add(metal,new THREE.CylinderGeometry(.058,.185,.145,20).translate(x,2.594,2.16))
    batch.add(light,new THREE.CylinderGeometry(.18,.18,.012,20).translate(x,2.52,2.16))
  }
  box(C,-.047,.155,3.66,.155,5.96,0x584e4c)
  for(let i=0;i<8;i++) for(let j=0;j<13;j++) {
    const z=2.875-j*.455
    box(L+.22875+i*.4575,.035,z,.454,.014,.452,z>1.02?[0x706d6d,0x706d6d,0x636364,0x54565b,0x5a6065,0x606365,0x696969,0x69696a][i]:((i+j)%3===0?0xe2decf:0xdedbcd))
  }
  // Recessed post boxes line the left return, with individual locks, slots and numbered tabs.
  box(L+.105,1.11,1.94,.054,2.12,1.59,0x444546)
  for(let i=0;i<7;i++)for(let j=0;j<9;j++) {
    const z=1.257+i*.229,y=.2+j*.195
    box(L+.145,y,z,.03,.185,.217,(i+j)%3===0?0x968f7f:0xa09b8c)
    box(L+.166,y+.046,z,.011,.012,.15,0x353633)
    box(L+.166,y-.026,z+.054,.012,.026,.026,0x565558)
    box(L+.166,y-.024,z-.031,.012,.024,.063,ivory)
  }
  sign(7,R-.101,1.62,1.87,.62,.83,-Math.PI/2)
  sign(3,L+.15,1.992,1.93,1.47,.24,Math.PI/2)
  // Fluorescent counter hall and low partition with recessed service windows.
  box(C,1.41,-2.837,3.69,2.82,.14,ivory)
  box(C,2.745,-.927,3.67,.134,3.898,0xdddcd4)
  for(const s of [-1,1]) {
    box(C+s*1.8,1.39,-.93,.09,2.78,3.84,0xdfdfd2)
    box(C+s*1.74,2.164,-.93,.036,.234,3.82,green)
    for(const z of [-2.12,-.94,.25])box(C+s*.81,2.67,z,.94,.024,.29,white)
  }
  box(C,.533,-1.582,3.55,1,.68,0xcac6ba)
  box(C,1.047,-1.563,3.55,.061,.71,white)
  box(C,.99,-1.222,3.55,.078,.034,green)
  box(C,.16,-1.23,3.53,.115,.037,steel)
  for(let i=0;i<3;i++) {
    const x=C+(i-1)*1.147
    sign([4,5,3][i],x,2.122,-1.23,1.145,.29)
    box(x,2.357,-1.28,.022,.633,.022,steel)
    box(x,2.122,-1.27,1.14,.298,.074,0x496256)
    box(x-.26,1.975,-1.258,.012,.295,.012,steel)
    box(x,1.11,-1.483,.32,.053,.23,dark)
    box(x,1.24,-1.5,.049,.28,.054,steel)
    box(x,1.388,-1.484,.388,.247,.056,0x49494a)
    box(x,1.39,-1.449,.331,.201,.021,0x34393c)
    box(x,1.11,-2.644,1.07,1.95,.24,0xd4d8cf)
    for(let n=0;n<4;n++)box(x,.52+n*.389,-2.513,1.06,.014,.021,0xaaa89b)
    sign([9,10,12][i],x-.26,1.823,-1.216,.50,.168)
    if(i<2)box(x+.566,1.562,-1.269,.036,1,.048,steel)
  }
  for(const z of [-.65,.19]) {
    for(const [r,h,y] of [[.137,.048,.069],[.021,.98,.55],[.05,.12,1.03]])batch.add(metal,new THREE.CylinderGeometry(r,r,h,12).translate(-8.32,y,z))
  }
  box(-8.32,1.02,-.23,.025,.06,.84,green)
  box(-5.954,.546,-.193,.49,1,1.67,0xc2bcab)
  box(-5.954,1.057,-.193,.534,.044,1.72,white)
  for(let j=0;j<4;j++)box(-5.86,1.18,-.69+j*.31,.18,.205,.25,[green,0xc78f41,0x506680,0xc5b8a8][j])
  // The door halves carry the corresponding half of the postal seal. The two
  // stationary panes and their posters stay fixed while the centre opens.
  const seal=new THREE.MeshBasicMaterial({map:logo(),alphaTest:.34,toneMapped:false,side:THREE.DoubleSide})
  const doors:THREE.Group[]=[]
  box(C,2.27,V,3.56,.12,.17,dark)
  box(C,2.285,V+.116,.22,.063,.06,0x212426)
  box(C,.055,V,3.56,.032,.17,steel)
  const frame=new THREE.MeshBasicMaterial({color:0x736e68}), band=new THREE.MeshBasicMaterial({color:green})
  for(const side of [-1,1]) {
    const x=C+side*1.31
    batch.add(pane,new THREE.PlaneGeometry(.87,2.14).translate(x,1.146,V-.066))
    box(x,1.012,V-.041,.87,.073,.027,green)
    box(x+side*.429,1.148,V,.056,2.2,.145,trim)
    box(x-side*.426,1.148,V-.067,.042,2.2,.05,steel)
    sign(side<0?6:7,x,.58,V-.018,.59,.66)
    if(side<0)sign(3,x,1.82,V-.018,.66,.245)
    const door=new THREE.Group(), leafBatch=new Batch()
    door.name=side<0?'post:door-left':'post:door-right'
    const mid=side*leaf*.5
    leafBatch.add(pane,new THREE.PlaneGeometry(leaf,2.14).translate(mid,1.146,0))
    for(const y of [.087,2.188])leafBatch.boxAt(frame,leaf,.057,.062,mid,y,0)
    leafBatch.boxAt(frame,.026,2.15,.046,side*(leaf-.013),1.14,0)
    leafBatch.boxAt(frame,.008,2.138,.016,side*.004,1.14,0)
    leafBatch.boxAt(band,leaf-.347,.075,.014,side*(leaf+.347)/2,1.012,.028)
    const face=new THREE.PlaneGeometry(.351,.706),uv=face.getAttribute('uv')
    for(let i=0;i<uv.count;i++)uv.setX(i,uv.getX(i)*.5+(side>0?.5:0))
    leafBatch.add(seal,face.translate(side*.1755,1.286,.042))
    leafBatch.flush(door,false);root.add(door);doors.push(door)
  }
  const cube=new THREE.BoxGeometry(),n=cube.getAttribute('normal'),shade=[]
  for(let i=0;i<n.count;i++) {
    const value=n.getY(i)>.5 ? 1 : n.getY(i)<-.5 ? .48 : Math.abs(n.getX(i))>.5 ? .74 : .94
    shade.push(value,value,value)
  }
  cube.setAttribute('color',new THREE.Float32BufferAttribute(shade,3))
  const fittings=new THREE.InstancedMesh(cube,new THREE.MeshBasicMaterial({vertexColors:true,toneMapped:false}),parts.length)
  fittings.name='post:fixtures'
  parts.forEach(({m,color},i)=>{fittings.setMatrixAt(i,m);fittings.setColorAt(i,color)})
  fittings.computeBoundingSphere();root.add(fittings);batch.flush(root,false)
  return (eye: THREE.Vector3)=>{
    const {u,v}=shopLocal(eye.x,eye.z)
    root.visible=Math.abs(u-C)<78 && Math.abs(v)<72 && eye.y<SHOP_Y+35
    if(!root.visible)return
    const slide=Math.abs(eye.y-SHOP_Y)<3?postSlide(u,v):0
    doors[0].position.set(C-slide,0,V);doors[1].position.set(C+slide,0,V)
  }
}
