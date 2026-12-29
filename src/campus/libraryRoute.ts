// Local metres of the first flight. u points down the existing 14 treads;
// v runs towards the noticeboard. y is absolute campus altitude.
export function stairPoint(u:number,v:number) {
  return {x:-109.55+.852*u+.523*v, z:-30.98-.523*u+.852*v}
}
export function stairLocal(x:number,z:number) {
  const dx=x+109.55, dz=z+30.98
  return {u:.852*dx-.523*dz,v:.523*dx+.852*dz}
}
export const returnEdge = (u:number) => 3.607 - .219*u
export const turnEdge = (v:number) => -1.316 + .364*(v-3.86)
export const pierEdge = (v:number) => -2.51 + .091*(v-4.09)
export const middle = { start:3.8, end:.05, count:9, top:29.79, bottom:28.36 }
export const lower = { start:3.7, end:6.86, count:10, top:28.36, bottom:26.84 }
export function heightAt(f:typeof middle,i:number) {
  return f.top + (f.bottom-f.top)*Math.max(0,Math.min(i,f.count))/f.count
}
function flight(f:typeof middle,pos:number) {
  return heightAt(f,Math.floor((pos-f.start)*f.count/(f.end-f.start))+1)
}

// p_library/2, deck running from the switchback landing to the lift.
// The 20 cm ground survey stops at the landing, then returns the plaza below.
// Only a walker already at deck level should select the elevated surface.
function onLibraryBridge(x:number,z:number) {
  const dx=x+111.253, dz=z+46.677
  const along=.475675*dx+.879621*dz, across=.879621*dx-.475675*dz
  // The bridge continues onto the red mat in front of the black library door.
  if (along < -3.79) return along >= -5.28 && across >= -.19 && across <= 1.32
  return along<=14.10 && across>=0 && across<=1.76
}

export function librarySideFloor(x:number,z:number,feet?:number):number|undefined {
  if (feet!==undefined && feet>36.8 && feet<39.6 && onLibraryBridge(x,z)) return 38.05
  if (x < -112 || x > -95 || z < -36 || z > -21) return undefined
  const {u,v} = stairLocal(x,z)
  // Where the return passes under the upper walkway, keep the original upper
  // samples for people already on it and for landmarks placed without a floor.
  if (u>=-.13 && u<=4.44 && Math.abs(v)<=.72 && (feet===undefined || feet>=29.15)) {
    const step = Math.max(0,Math.min(13,Math.floor((u-.01)/.316)))
    return 31.95-step*(2.16/14)
  }
  if (feet === undefined ? u < -.95 || u > 5.32 || v > 4.8 : feet > 30.55 || (feet < 27.65 && v < 4.8)) return undefined
  if (u>=4.44 && u<=5.32 && v>=-.57 && v<=2.56) return 29.79
  if (u>=4.62 && u<=7.65 && v>=2.27 && v<=4.63) return 29.79
  if (u>=.05 && u<4.45 && v>=1.18 && v<=returnEdge(u)-.13) return flight(middle,u)
  if (u>=-2.16 && u<=.05 && v>=1.95 && v<3.7 && v<returnEdge(u)-.12) return middle.bottom
  if (v>=3.7 && v<6.86 && u>=pierEdge(v)+.19 && u<=turnEdge(v)-.16) return flight(lower,v)
  if (v>=6.86 && v<=8.03-.091*u && u>=-1.95 && u<=.94) {
    const d=u-.091*(v-6.725)
    return 26.2+.16*Math.min(4,Math.max(0,Math.ceil((.67-d)/.3)))
  }
  if (v>=6.94 && v<7.84 && u>=.84 && u<=3.2) return 26.2
  return undefined
}
