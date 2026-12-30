// Survey coordinates in metres: origin on the centreline of the tiled porch
// at the front wall (zone_c/7), positive v towards the driveway.
const c = .80115918, s = .59845131
export function adminPoint(u:number,v:number) {
  return { x:-126.251+c*u+s*v, z:-15.6485-s*u+c*v }
}

const columns = [[-6.44,-5.68],[-2.40,-1.62],[1.64,2.42],[5.58,6.36]]
const pots = [[-5.12,.6],[-4.42,.8],[-3.42,.6],[3.38,.6],[4.18,.9],[4.98,1.2]]
const body = .24

// undefined: keep the terrain samples. null: solid on this floor only.
export function adminFloor(x:number,z:number,feet?:number):number|null|undefined {
  if (x < -138 || x > -117 || z < -28 || z > -7 || (feet!==undefined && (feet<30 || feet>34.4))) return undefined
  const dx=x+126.251, dz=z+15.6485
  const u=c*dx-s*dz, v=s*dx+c*dz
  if (v>4.45 || v< -9.92 || u< -6.7 || u>6.62) return undefined
  if (v>3 && v<4.45) {
    for (const [left,right] of columns) {
      const du=Math.max(left-u,0,u-right), dv=Math.max(3.28-v,0,v-4.18)
      if (du*du+dv*dv<body*body) return null
    }
  }
  if (v>=0) {
    if (u< -6.08 || u>5.98) return undefined
    if (u< -5.84 || u>5.74) return null
    for (const [a,b] of pots) if ((u-a)**2+(v-b)**2<.43**2) return null
    if (v<.28 && (u<-.75 || u>.77)) return null
    if (v<.61 && (Math.abs(u+1.11)<.36 || Math.abs(u-1.13)<.36)) return null
    return 32.21
  }
  // The existing i_admin2 lobby has inward-opening glass leaves. Keep the
  // centre clear and allow turning to either side once past the handles.
  if (u< -4.14 || u>4.10) return undefined
  if (u< -3.62 || u>3.58 || v< -9.5) return null
  if (v> -.32 && (u<-.72 || u>.68)) return null
  if (v> -1.37 && Math.abs(Math.abs(u+.02)-1.04)<.34) return null
  if (v< -6.78 && v> -7.51 && Math.abs(u+.02)<.83) return null // freestanding sign
  if (v< -8.52 && Math.abs(Math.abs(u+.02)-1.05)<.34) return null
  return 32.207
}

/** 行政樓正門內側的大廳範圍；不把前廊 v>=0 誤判成「進去後」。 */
export function inAdminLobby(x:number,z:number,feet?:number): boolean {
  if (adminFloor(x,z,feet) !== 32.207) return false
  const dx=x+126.251, dz=z+15.6485
  const v=s*dx+c*dz
  return v < -0.28 && v > -9.5
}
