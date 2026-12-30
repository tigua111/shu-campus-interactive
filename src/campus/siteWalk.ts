import grid from './siteGround.json'

// B/p_broadcast/4, 1m lattice in cm. Leave the fence at the north edge and
// the green scaffold on the south side solid. Entry is from the east lawn.
export function siteFloor(x:number,z:number) {
  if(x< -67.25 || x> -34 || z< -19 || z> -13.25) return
  if(x> -37 && z< -17.85 || x< -62 && z< -18.5) return
  const u=Math.min(x+69,34), v=z+20
  const i=Math.min(Math.floor(u),33), j=Math.floor(v)
  const tx=u-i, tz=v-j
  const h=(r:number)=>grid[r][i]*(1-tx)+grid[r][i+1]*tx
  const grade=(h(j)*(1-tz)+h(j+1)*tz)*.01
  // Blend back to the lawn just outside the imported survey edge.
  return x<=-35 ? grade : grade+(22.9-grade)*(x+35)
}
