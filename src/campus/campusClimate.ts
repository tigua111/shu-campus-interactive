import * as T from 'three'
import type { CampusWorld } from './world'
import { climateAt,loadClimate,saveClimate,type ClimatePrefs } from './climateClock'
import { atmosphere,noiseTile } from './weatherSky'
import { WeatherSurfaces } from './weatherSurfaces'
import { SeasonTrees } from './seasonTrees'
import { Precipitation } from './precipitation'
import { voiceBus } from './sfx'
import { ClimateControls } from '../ui/climateControls'

const mix=T.MathUtils.lerp
const color=(hex:number)=>new T.Color(hex)
const dayTop=color(0x458de0),nightTop=color(0x101b3a),cloudTop=color(0x939fb0),evening=color(0x585188)
const dayLow=color(0xcbe6fb),nightLow=color(0x334467),cloudLow=color(0xb8c4cd),gold=color(0xff9c66),pink=color(0xfab29d)
const sunDay=color(0xfff0db),sunLow=color(0xff915a),moon=color(0x9bbaff),overcast=color(0xe0ebff)
const ambient=color(0xe6f3ff),warm=color(0xffc3b4),blue=color(0xb0c9ff),grass=color(0x738359),ground=color(0x717da4)
const rim=color(0x556377),stormSky=color(0x455263),ice=color(0xe3edfa)

// A small filtered noise loop reuses the existing sound bus, its gesture unlock
// and mute switch. No network, audio contexts or timers are started on load.
class RainSound {
  private source?:AudioBufferSourceNode
  private gain?:GainNode
  private filter?:BiquadFilterNode
  private old=-1
  update(amount:number){
    const bus=voiceBus()
    if(!bus||amount<.004){
      if(this.source){this.source.stop();this.source.disconnect();this.filter?.disconnect();this.gain?.disconnect();this.source=undefined;this.old=-1}
      return
    }
    const c=bus.context
    if(!this.source){
      const buf=c.createBuffer(1,c.sampleRate*2,c.sampleRate),v=buf.getChannelData(0)
      for(let i=0;i<v.length;i++)v[i]=(Math.random()*2-1)*(.76+.24*Math.sin(i*3*Math.PI/c.sampleRate))
      const s=this.source=c.createBufferSource();s.buffer=buf;s.loop=true
      const f=this.filter=c.createBiquadFilter();f.type='lowpass';f.Q.value=.1
      const g=this.gain=c.createGain();g.gain.value=0
      s.connect(f).connect(g).connect(bus);s.start()
    }
    if(Math.abs(this.old-amount)<.015)return
    this.old=amount
    this.filter!.frequency.setTargetAtTime(850+2300*amount,c.currentTime,.25)
    this.gain!.gain.setTargetAtTime(.12*amount,c.currentTime,.17)
  }
}
export class CampusClimate {
  prefs=loadClimate()
  state=climateAt(Date.now(),this.prefs)
  private readonly controls:ClimateControls
  private readonly sky=atmosphere(noiseTile())
  private readonly precipitation:Precipitation
  private readonly trees:SeasonTrees
  private readonly surfaces:WeatherSurfaces
  private readonly hemi:T.HemisphereLight
  private readonly sound=new RainSound()
  private readonly current={...this.state}
  private readonly solar=new T.Vector3(...this.state.sun)
  private readonly lightDir=new T.Vector3()
  private readonly dest=new T.Vector3()
  private sampled=0
  private elapsed=0
  private manualUntil=0
  private instant=true
  constructor(private readonly world:CampusWorld,coarse:boolean,private readonly reduced:boolean){
    const scene=world.scene
    this.hemi=scene.children.find(o=>o instanceof T.HemisphereLight) as T.HemisphereLight
    const dome=scene.children.find(o=>o instanceof T.Mesh && o.geometry.type==='SphereGeometry'&&o.geometry.parameters.radius===1100) as T.Mesh
    for(const mat of [dome.material].flat())mat.dispose()
    dome.material=this.sky;dome.name='campus-daylight-sky'
    this.precipitation=new Precipitation(scene,coarse,reduced)
    this.surfaces=new WeatherSurfaces(scene,this.precipitation.cover,this.sky.uniforms.weatherNoise.value,coarse)
    this.trees=new SeasonTrees(scene,coarse,reduced)
    this.controls=new ClimateControls(this.prefs,p=>this.setPrefs(p))
    this.sample(Date.now())
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.sound.update(0)
      else {this.instant=true;this.sample(Date.now())}
    })
  }
  setPrefs(p:ClimatePrefs){
    this.prefs={...p};saveClimate(p);this.manualUntil=performance.now()+2700;this.sample(Date.now())
  }
  private sample(ms:number){
    const next=climateAt(ms,this.prefs)
    if(this.sampled && Math.abs(ms-this.sampled)>90000)this.instant=true
    if(!this.sampled || this.state.clock!==next.clock || this.state.day!==next.day || this.state.phase!==next.phase || this.state.weather!==next.weather || this.state.season!==next.season || performance.now()<this.manualUntil)
      this.controls.update(next,this.prefs)
    this.state=next;this.sampled=ms
  }
  update(raw:number,camera:T.PerspectiveCamera,inside:boolean,overview:boolean,started:boolean){
    const now=Date.now()
    if(Math.abs(now-this.sampled)>=1000)this.sample(now)
    const dt=Math.min(.25,Math.max(0,raw)),s=this.state,k=this.current
    const manual=performance.now()<this.manualUntil
    const alpha=this.instant||this.reduced?1:1-Math.exp(-dt*(manual?5:.18))
    for(const key of ['daylight','twilight','cloud','rain','storm','snow'] as const){
      k[key]=mix(k[key],s[key],alpha)
      if(Math.abs(s[key]-k[key])<.002)k[key]=s[key]
    }
    this.solar.lerp(this.dest.set(...s.sun),alpha)
    const {rain,storm,snow,cloud,daylight:day,twilight}=k
    const night=(1-day),sunset=twilight*(1-cloud*.92),light=day*(1-.26*cloud-.31*storm)
    this.elapsed+=dt
    // Distant, slow cloud illumination, not a full-screen strobe.
    const flash=this.reduced?0:storm*.20*Math.pow(Math.max(0,Math.cos(this.elapsed*.53-2)),95)
    const u=this.sky.uniforms,scene=this.world.scene,sun=this.world.sun
    const horizon:T.Color=u.horizon.value,top:T.Color=u.zenith.value
    horizon.copy(nightLow).lerp(dayLow,day).lerp(s.sun[0]>0?pink:gold,sunset).lerp(cloudLow,cloud*day).lerp(rim,storm*day).lerp(ice,snow*day*.67)
    top.copy(nightTop).lerp(dayTop,day).lerp(evening,sunset).lerp(cloudTop,cloud*day).lerp(stormSky,storm*day)
    u.cloud.value=cloud;u.dusk.value=sunset;u.day.value=day;u.flash.value=flash
    u.sunDir.value.copy(this.solar).normalize()
    if(!this.reduced)u.wind.value+=dt*(.00024+cloud*.00037+storm*.0013)
    this.lightDir.copy(this.solar);this.lightDir.y=Math.max(.18,this.lightDir.y)
    this.lightDir.lerp(this.dest.set(.38,.84,-.46),T.MathUtils.smoothstep(night,.7,1))
    this.world.setSunDirection(this.lightDir.normalize())
    sun.color.copy(moon).lerp(sunDay,day).lerp(sunLow,sunset).lerp(overcast,cloud*day)
    sun.intensity=(.30*night+2.35*day*(1-.29*sunset))*(1-.88*cloud)+flash
    const hdr=!!scene.environment
    this.hemi.color.copy(blue).lerp(ambient,day).lerp(warm,sunset*.55)
    this.hemi.groundColor.copy(ground).lerp(grass,day*(1-cloud*.85))
    this.hemi.intensity=(hdr?.40:.66)*night+day*(hdr?.26+cloud*.65:1.7+cloud*.47)*(1-.45*storm)+flash
    scene.environmentIntensity=.11*night+.91*light*(1-.38*sunset)+flash*.17
    if(inside){this.hemi.intensity=Math.max(this.hemi.intensity,hdr?.94:1.56);scene.environmentIntensity=Math.max(.54,scene.environmentIntensity)}
    const fog=scene.fog
    if(fog instanceof T.Fog){
      const mobile=camera.far<=150,wide=overview||camera.position.y>90
      const haze=Math.min(1,cloud*.16+rain*.56+storm*.28+snow*.65)
      fog.color.copy(horizon)
      fog.near=mix(mobile?76:195,wide?88:9,haze)
      fog.far=mix(mobile?142:1360,wide?455:86,Math.pow(haze,.42))
      if(!mobile&&!wide)fog.far=Math.min(fog.far,1360/(1+rain*8+snow*7))
      if(scene.background instanceof T.Color)scene.background.copy(horizon)
    }
    const hidden=inside||overview||!started
    this.surfaces.update(dt,light,Math.min(1,night+sunset*.52),rain,snow,horizon,camera.position)
    this.precipitation.update(dt,camera,rain,snow,storm,hidden)
    const eye=camera.position,sheltered=hidden||this.precipitation.cover.covered(eye.x,eye.z,eye.y)
    this.trees.update(this.instant?0:dt,camera,s.season,snow,sheltered)
    this.sound.update(document.hidden||hidden?0:rain*(sheltered?.18:1))
    this.instant=false
  }
}
