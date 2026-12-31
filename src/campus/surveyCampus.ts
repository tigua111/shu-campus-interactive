import { finishShewoArcade } from './shewoArcade'
import { finishPlazaTiles } from './plazaTiles'
import { finishTerraceFix } from './terraceFix'
import { finishEastRepairs } from './eastRepairs'
import { closeHall, closeReturns } from './surveyJoints'
import { finishYard } from './yardRepairs'
import { finishSite } from './siteLayout'
import { finishCampusLifts } from './campusLifts'
import { finishLibrarySix, setLibraryInside } from './librarySix'
import { restoreColumns } from './mobileGeometry'
import { shewoColors } from './shewoColors'
import { audRails, fitAudWay } from './audWay'
import { finishWestForest } from './westForest'
import { finishLibrary } from './libraryLanding'
import { openLibraryPassage } from './libraryOpening'
import { finishPlazaEdge } from './plazaEdge'
import { openStudioEntry } from './studioEntry'
import { finishBrickFoot } from './brickFoot'
import { finishShops } from './shopInterior'
import { builtRails } from './builtRails'
import { surveyRails } from './surveyRails'
import { RailIndex, worldRails } from './railCollision'
import { finishPaving } from './plazaPaving'
import { installAffairsDoor } from './affairsDoor'
import { fitFacadeSigns } from './facadeSigns'
import { plazaPoint, terraceLamp } from './plazaWalk'
import * as THREE from 'three'
import type { CampusWorld } from './world'
import { BUILDINGS } from './data'

type Span = [number, number]
interface Piece {
  b: string; k: string; j: number; w: number[]; tris: number
  p: Span; i: Span; n: Span | null; u: Span | null; c: Span | null; inst: Span | null; ic: Span | null
  m: { color: number[]; opacity: number; alpha: number; transparent: boolean; depth: boolean; offset: number; rough?: number; metal?: number; side: THREE.Side; uv?: number[]; tex?: string; flip: boolean; wrap: THREE.Wrapping[]; type: string }
}
interface Pack { columns?: [number,number,number][]; pieces: Piece[]; images: Record<string,Span> }
// 西區的坡道、商店和樓梯與 westWalk 共用原點；東區保留原有電梯及通道。
export const replacements = {
  east: { buildings: ['A','C','V'], objects: ['track','court-tennis','court-court-e','hoop-1','hoop--1','fence-tennis','fence-track-se'] },
  west: { buildings: ['ADM','G','L','L1','B','T','D1','D2','D3'], objects: ['adm-porch','G-canopy','pavilion'] },
  court: { buildings: ['R','S','SW','SE'], objects: ['R-tower','R-balcony','R-arcade','S-bay','S-tower','S-prisms','S-tower-glass','SW-planter','SE-portal','SE-bridges','SE-hall','she-tanks','she-tent','she-west-stair','she-gate-props','yanlun-statue'] },
}
type Key = keyof typeof replacements

// A texture may be mapped in both directions. HTMLImageElement lets Three apply
// flipY per material (WebGL ignores UNPACK_FLIP_Y_WEBGL for ImageBitmap).
async function image(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally { URL.revokeObjectURL(url) }
}
async function load(name: Key | 'audway', mobile = false) {
  const decode = async (path: string, small: boolean) => {
    const response = await fetch(name==='east' ? `${path}?hall=north1` : path)
    if (!response.ok || !response.body) throw new Error(`${name} : ${response.status}`)
    const buffer = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    const size = new DataView(buffer).getUint32(0,true)
    const pack: Pack = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,size)))
    const off = 4 + size
    restoreColumns(new Uint8Array(buffer,off),pack.columns)
    const floats = ([p,n]:Span) => new Float32Array(buffer,off+p,n/4)
    const bytes = ([p,n]:Span) => new Uint8Array(buffer,off+p,n)
    const group = new THREE.Group()
    group.name = 'survey:' + name
    const images = new Map<string,HTMLImageElement>()
    const decoded = new Map<string,Promise<HTMLImageElement>>()
    const decodeImage = async ([key,r]: [string, Span]) => {
      const id = `${r[0]}:${r[1]}`
      const task = decoded.get(id) ?? image(new Blob([bytes(r)],{type:'image/webp'}))
      decoded.set(id,task)
      images.set(key, await task)
    }
    const entries = Object.entries(pack.images)
    // Bound temporary decoder surfaces while keeping several decoders busy.
    const batch = small ? 5 : Math.max(1,entries.length)
    for (let i=0; i<entries.length; i+=batch) await Promise.all(entries.slice(i,i+batch).map(decodeImage))
    const materials = new Map<string,THREE.Material>()
    let triangles = 0
    for (const piece of pack.pieces) {
      if (piece.b === 'NS' || (name==='court' && piece.b==='STATUE')) continue // A perimeter wall, not the residence's complete shell.
      const g = new THREE.BufferGeometry()
      const count = piece.p[1]/12
      g.setAttribute('position',new THREE.BufferAttribute(floats(piece.p),3))
      const [i,length] = piece.i
      const index = count > 65535 ? new Uint32Array(buffer,off+i,length/4) : new Uint16Array(buffer,off+i,length/2)
      g.setIndex(new THREE.BufferAttribute(index,1))
      if (piece.n) g.setAttribute('normal',new THREE.BufferAttribute(new Int8Array(buffer,off+piece.n[0],piece.n[1]),3,true))
      else g.computeVertexNormals()
      if (piece.u) g.setAttribute('uv',new THREE.BufferAttribute(floats(piece.u),2))
      if (piece.c) {
        const colors = new THREE.BufferAttribute(bytes(piece.c),piece.c[1]/count,true)
        const facade = name === 'court' && piece.b === 'SE' && !piece.inst && !piece.m.tex && !piece.m.transparent
        g.setAttribute('color', facade ? shewoColors(`${piece.k}/${piece.j}`, colors, g.getAttribute('normal')) : colors)
      }
      const m = piece.m
      const id = JSON.stringify([m,!!piece.c,!!piece.u])
      let material = materials.get(id)
      if (!material) {
        let map: THREE.Texture | null = null
        if (piece.u && m.tex) {
          map = new THREE.Texture(images.get(m.tex))
          map.colorSpace = THREE.SRGBColorSpace
          map.wrapS = m.wrap[0]; map.wrapT = m.wrap[1]; map.flipY = m.flip
          if (m.uv) { map.matrixAutoUpdate = false; map.matrix.fromArray(m.uv) }
          map.needsUpdate = true
        }
        const style = { map, color: new THREE.Color().fromArray(m.color ?? [1,1,1]), side: m.side,
          vertexColors: !!piece.c, opacity: m.opacity, transparent: m.transparent, alphaTest: m.alpha,
          depthWrite: m.depth, polygonOffset: !!m.offset, polygonOffsetFactor: m.offset, polygonOffsetUnits: m.offset }
        material = m.type === 'MeshBasicMaterial' ? new THREE.MeshBasicMaterial(style) : new THREE.MeshStandardMaterial({ ...style, roughness: m.rough ?? 0.8, metalness: m.metal ?? 0, envMapIntensity: 0.64 })
        materials.set(id,material)
      }
      let object: THREE.Mesh
      if (piece.inst) {
        const instance = new THREE.InstancedMesh(g,material,piece.inst[1]/64)
        instance.instanceMatrix.array.set(floats(piece.inst))
        if (piece.ic) instance.instanceColor = new THREE.InstancedBufferAttribute(bytes(piece.ic),3,true)
        instance.computeBoundingSphere()
        object = instance
      } else object = new THREE.Mesh(g,material)
      object.matrix.fromArray(piece.w)
      object.matrix.decompose(object.position,object.quaternion,object.scale)
      object.matrixAutoUpdate = false
      object.castShadow = !m.transparent && m.type !== 'MeshBasicMaterial'
      object.receiveShadow = true
      object.name = `${piece.b}/${piece.k}/${piece.j}`
      object.userData.bid = piece.b
      object.userData.num = BUILDINGS.find(b => b.id === piece.b)?.num
      group.add(object)
      triangles += piece.tris
    }
    if (!group.children.length) throw new Error('Empty campus section: '+name)
    group.userData.triangles = triangles
    return group
  }
  if (!mobile) return decode(`./campus/${name}.bin`,false)
  try {
    return await decode(`./campus/mobile/${name}.bin`,true)
  } catch (e) {
    console.warn(`Campus ${name}: mobile pack unavailable; using desktop`,e)
    return decode(`./campus/${name}.bin`,false)
  }
}

// Three merged meshes contain the stone foot, lamp and fasteners. Move just the
// stairhead fixture to the outer side of the parapet, preserving the buried foot.
function moveStairLamp(scene: THREE.Scene) {
  const from = plazaPoint(-0.1275, 0.2175)
  const to = plazaPoint(terraceLamp.u, terraceLamp.v)
  for (const id of [17, 18, 19]) {
    const mesh = scene.getObjectByName(`PLAZA/zone_c/${id}`) as THREE.Mesh | undefined
    if (!mesh) continue
    const pos = mesh.geometry.getAttribute('position')
    const reach = id === 17 ? 0.192 : 0.49
    // zone_c is translated only; the stone shares a material with the handrail cap.
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i)
      if (y < 18.28 || y > 21.57) continue
      const dx = pos.getX(i) + mesh.position.x - from.x
      const dz = pos.getZ(i) + mesh.position.z - from.z
      if (dx*dx + dz*dz >= reach*reach) continue
      pos.setXYZ(i, to.x + dx - mesh.position.x, y, to.z + dz - mesh.position.z)
    }
    pos.needsUpdate = true
    mesh.geometry.computeBoundingSphere()
  }
}

export async function installSurvey(world: CampusWorld, mobile = false) {
  if (new URLSearchParams(location.search).get('campus') === 'original') {
    worldRails.set(world.obstacles, new RailIndex(builtRails(world.scene)))
    return
  }
  const status: Record<string,number> = {}
  world.scene.userData.survey = status
  await Promise.all((Object.keys(replacements) as Key[]).map(async key => {
    try {
      const [group, way] = await Promise.all([load(key,mobile), key === 'east' ? load('audway',mobile) : undefined])
      if (way) {
        group.add(...way.children.slice())
        group.userData.triangles += way.userData.triangles
        fitAudWay(group)
      }
      // Detached solids remain as lightweight label-ray proxies, never raycast the millions of decorative triangles.
      const r = replacements[key]
      for (const id of r.buildings) {
        const pivot = world.buildingPivots.get(id)!
        pivot.updateMatrixWorld(true)
        pivot.removeFromParent()
      }
      for (const id of r.objects) world.scene.getObjectByName('obj:'+id)?.removeFromParent()
      world.scene.add(group)
      status[key] = group.userData.triangles
    } catch (e) {
      if (key === 'west' || key === 'east') {
        // The survey routes and their visible surfaces are inseparable.
        const backup = new URL(location.href)
        backup.searchParams.set('campus','original')
        location.replace(backup.href)
        throw e
      }
      status[key] = 0; console.warn(`Campus ${key}: using original`, e)
    }
  }))
  if (status.west) {
    finishShops(world.scene)
    finishPaving(world.scene)
    finishBrickFoot(world.scene)
    finishPlazaEdge(world.scene)
    openStudioEntry(world.scene)
    finishLibrary(world.scene)
    openLibraryPassage(world.scene)
    installAffairsDoor(world.scene)
    fitFacadeSigns(world.scene)
    moveStairLamp(world.scene)
    finishWestForest(world.scene)
    finishLibrarySix(world)
    setLibraryInside(false)
    finishCampusLifts(world)
  }
  if (status.east) finishEastRepairs(world.scene.getObjectByName('survey:east') as THREE.Group, world)
  const rails = builtRails(world.scene)
  if (status.west) {
    closeReturns(world.scene,rails)
    finishSite(world.scene,rails)
  }
  if (status.court) finishYard(world,rails)
  if (status.court) finishShewoArcade(world.scene,rails)
  if (status.west && status.court) {
    finishPlazaTiles(world.scene)
    finishTerraceFix(world.scene,rails)
  }
  if (status.east) closeHall(world.scene,rails)
  if (status.east) rails.push(...audRails)
  for (const key of Object.keys(surveyRails) as Key[]) if (status[key]) rails.push(...surveyRails[key])
  worldRails.set(world.obstacles, new RailIndex(rails))
}
