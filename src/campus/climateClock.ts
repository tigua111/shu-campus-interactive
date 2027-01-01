export type Season = 'spring' | 'summer' | 'autumn' | 'winter'
export type Weather = 'sunny' | 'cloudy' | 'rain' | 'storm' | 'snow'
export type Phase = 'dawn' | 'day' | 'dusk' | 'night'
export interface ClimatePrefs {season: Season|'auto'; weather: Weather|'auto'; time: Phase|'auto'}
export interface ClimateState {
  season: Season; weather: Weather; phase: Phase; clock: string
  day: number; altitude: number; sun: [number,number,number]
  daylight: number; twilight: number; cloud: number; rain: number; snow: number; storm: number
}
export const climateKey = 'shu.campus.climate.v1'
export const defaults: ClimatePrefs = {season:'auto',weather:'auto',time:'auto'}
const seasons: Season[] = ['winter','spring','summer','autumn']
const weatherTypes: Weather[] = ['sunny','cloudy','rain','storm','snow']
const phases: Phase[] = ['dawn','day','dusk','night']
export function parseClimate(raw:string|null): ClimatePrefs {
  try {
    const value=JSON.parse(raw || '{}')
    return {season:seasons.includes(value.season)?value.season:'auto',weather:weatherTypes.includes(value.weather)?value.weather:'auto',time:phases.includes(value.time)?value.time:'auto'}
  } catch {return {...defaults}}
}
export function loadClimate():ClimatePrefs {
  try { return parseClimate(localStorage.getItem(climateKey)) } catch { return {...defaults} }
}
export function saveClimate(p:ClimatePrefs) {
  try { localStorage.setItem(climateKey,JSON.stringify(p)) } catch { /* Private browsing: session only. */ }
}
// Taiwan civil time (UTC+08:00), independent of browser locale and frame rate.
const minute=60000, dayMs=1440*minute, zone=480*minute, rad=Math.PI/180
const weights: Record<Season,number[]> = {
  spring:[.33,.68,.94,1],summer:[.55,.74,.87,1],autumn:[.51,.81,.96,1],winter:[.26,.62,.82,.85],
}
// Slots advance every 30 real minutes. A shared daily seed prevents reloads or
// different devices from disagreeing on the same campus's simulated weather.
export function forecast(slot:number,season:Season):Weather {
  let n=Math.imul(slot ^ 0x5938,0x45d9f3b)
  n=Math.imul(n^(n>>>16),0x45d9f3b)
  const r=((n^(n>>>16))>>>0)/4294967296
  const [clear,cloud,rain,storm]=weights[season]
  return r<clear?'sunny':r<cloud?'cloudy':r<rain?'rain':r<storm?'storm':'snow'
}
const clamp=(x:number)=>Math.max(0,Math.min(1,x))
function smooth(x:number){ const t=clamp(x);return t*t*(3-2*t) }
const pad=(n:number)=>String(Math.floor(n)).padStart(2,'0')
export function climateAt(ms:number,p:ClimatePrefs=defaults):ClimateState {
  const civil=ms+zone, date=new Date(civil),year=date.getUTCFullYear(),day=Math.floor(civil/dayMs)
  const season=p.season==='auto'?seasons[Math.floor(((date.getUTCMonth()+1)%12)/3)]:p.season
  const weather=p.weather==='auto'?forecast(Math.floor(civil/(30*minute)),season):p.weather
  // Approximate solar declination and equation of time at the Shih Hsin campus.
  const fraction=2*Math.PI*(day*dayMs-Date.UTC(year,0,1))/(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))
  const dec=.006918-.399912*Math.cos(fraction)+.070257*Math.sin(fraction)-.006758*Math.cos(2*fraction)+.000907*Math.sin(2*fraction)-.002697*Math.cos(3*fraction)+.00148*Math.sin(3*fraction)
  const correction=229.18*(.000075+.001868*Math.cos(fraction)-.032077*Math.sin(fraction)-.014615*Math.cos(2*fraction)-.040849*Math.sin(2*fraction))
  const lat=24.988*rad,noon=720-4*(121.545-120)-correction
  const span=Math.acos(-Math.tan(lat)*Math.tan(dec))*4/rad
  const previews={dawn:noon-span+17,day:noon-65,dusk:noon+span-12,night:21*60}
  const minutes=p.time==='auto'?(civil-day*dayMs)/minute:previews[p.time]
  const ha=(minutes-noon)*rad/4, cos=Math.cos(dec)*Math.cos(ha)
  const up=Math.sin(dec)*Math.sin(lat)+cos*Math.cos(lat)
  const altitude=Math.asin(up)/rad
  const sun:[number,number,number]=[-Math.cos(dec)*Math.sin(ha),up,cos*Math.sin(lat)-Math.sin(dec)*Math.cos(lat)]
  const phase=altitude< -6?'night':altitude>12?'day':minutes<noon?'dawn':'dusk'
  const daylight=smooth((altitude+7)/18),twilight=smooth((altitude+9)/10)*smooth((17-altitude)/15)
  return {season,weather,day,phase,clock:`${pad(minutes/60)}:${pad(minutes%60)}`,altitude,sun,daylight,twilight,
    cloud:({sunny:0,cloudy:.75,rain:.91,storm:1,snow:.83})[weather],rain:weather==='storm'?1:weather==='rain'?.48:0,
    storm:weather==='storm'?1:0,snow:weather==='snow'?1:0}
}
