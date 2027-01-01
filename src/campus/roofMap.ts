import * as T from 'three'

// Half-metre cells. The survey batches whole blocks together (including the
// courtyards), so rasterise individual projected faces, never the block's box.
const width=1024, height=768, originX=-208, originZ=-160, scale=2
export class RoofMap {
  private readonly tops=new Uint8Array(width*height)
  readonly texture=new T.DataTexture(this.tops,width,height,T.RedFormat)
  readonly uv=new T.Vector4(scale/width,scale/height,-originX*scale/width,-originZ*scale/height)
  constructor(scene:T.Scene) {
    const a=new T.Vector3(),b=a.clone(),c=a.clone(),m=new T.Matrix4(),size=a.clone()
    scene.traverseVisible(mesh=>{
      if(!(mesh instanceof T.Mesh)||mesh.userData.precipitationOccluder===false||!mesh.geometry.attributes.position)return
      if(/sky|pollen|beacon|tree|palm|hedge|actor|foliage|terrain|campus-precipitation|particle|ground0|grass|rally|bike|mote/i.test(mesh.name))return
      const g=mesh.geometry,idx=g.index,pos=g.attributes.position
      if(!g.boundingBox)g.computeBoundingBox()
      g.boundingBox!.getSize(size)
      if(size.x>900||size.z>900||size.y>400)return
      const inst=mesh instanceof T.InstancedMesh?mesh:null
      if(inst && (inst.count>600 || pos.count>500))return
      if(!inst && Math.max(size.x,size.y,size.z)<1.35)return
      const count=idx?idx.count:pos.count
      for(let j=0;j<(inst?inst.count:1);j++){
        if(inst){
          inst.getMatrixAt(j,m);m.premultiply(mesh.matrixWorld)
          if(size.x*Math.hypot(m.elements[0],m.elements[2])<.75 && size.z*Math.hypot(m.elements[8],m.elements[10])<.75)continue
        }else m.copy(mesh.matrixWorld)
        for(let i=0;i<count;i+=3){
          a.fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(m)
          b.fromBufferAttribute(pos,idx?idx.getX(i+1):i+1).applyMatrix4(m)
          c.fromBufferAttribute(pos,idx?idx.getX(i+2):i+2).applyMatrix4(m)
          const u=b.x-a.x,v=b.z-a.z,r=c.x-a.x,s=c.z-a.z,det=u*s-v*r
          if(Math.abs(det)<.18)continue
          const x0=Math.max(0,Math.floor((Math.min(a.x,b.x,c.x)-originX)*scale)),x1=Math.min(width-1,Math.floor((Math.max(a.x,b.x,c.x)-originX)*scale))
          const z0=Math.max(0,Math.floor((Math.min(a.z,b.z,c.z)-originZ)*scale)),z1=Math.min(height-1,Math.floor((Math.max(a.z,b.z,c.z)-originZ)*scale))
          for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
            const dx=(x+.5)/scale+originX-a.x,dz=(z+.5)/scale+originZ-a.z
            const f=(dx*s-dz*r)/det,h=(u*dz-v*dx)/det
            if(f<-.0001 || h<-.0001 || f+h>1.0001)continue
            const y=a.y+f*(b.y-a.y)+h*(c.y-a.y),k=z*width+x
            this.tops[k]=Math.min(255,Math.max(this.tops[k],Math.round(y*2)))
          }
        }
      }
    })
    this.texture.needsUpdate=true
  }
  covered(x:number,z:number,y:number){
    const i=Math.floor((x-originX)*scale),j=Math.floor((z-originZ)*scale)
    if(i<0||i>=width||j<0||j>=height)return false
    return this.tops[j*width+i]*.5>y+.08
  }
}
