import '../styles/phoneMap.css'
import { AREAS, BOUNDS, BUILDINGS, CAMPUS, FOREST, NEIGHBORS, PATHS, ROUTE, TRACK, type Vec2 } from '../campus/data'
import { LANDMARKS, type Landmark } from '../campus/landmarks'

const SVG_NS = 'http://www.w3.org/2000/svg'
const DEG = 180 / Math.PI
const WORLD = {
  x: BOUNDS.minX - 8,
  z: BOUNDS.minZ - 8,
  width: BOUNDS.maxX - BOUNDS.minX + 16,
  height: BOUNDS.maxZ - BOUNDS.minZ + 16,
}

const ALIASES: Record<string, string[]> = {
  管院: ['11'],
  管理學院: ['11'],
  管院大樓: ['11'],
  圖書: ['08'],
  圖書館: ['08'],
  圖書館L: ['08'],
  商店街: ['S1'], 便利商店: ['S1'], SEVENSEVEN: ['S1'], 十八茶屋: ['S1'], 摩斯福爾: ['S1'], 醜有辦法: ['S1'],
  傳院: ['19'],
  傳播: ['19'],
  傳播大樓: ['19'],
  舍我: ['12', '13'],
  廣電: ['07', '10'],
  宿舍: ['04'],
  大禮堂: ['17'],
  操場: ['18'],
  行政: ['05'],
  言論: ['06'],
  學校廣場: ['14'],
  八風: ['15'],
  後門: ['16'],
  校門: ['01', '16'],
}

type PmDocument = Document

type ViewBox = { x: number; z: number; width: number; height: number }
type Point = { x: number; z: number }

function svg<K extends keyof SVGElementTagNameMap>(doc: PmDocument, tag: K): SVGElementTagNameMap[K] {
  return doc.createElementNS(SVG_NS, tag)
}

function attr(el: Element, name: string, value: string | number): void {
  el.setAttribute(name, String(value))
}

function text(doc: PmDocument, tag: 'text' | 'title' | 'desc', value: string): SVGElement {
  const el = svg(doc, tag)
  el.textContent = value
  return el
}

function points(pts: Vec2[]): string {
  return pts.map(p => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' ')
}

function linePoints(pts: Vec2[]): string {
  return pts.map(p => `${p.x.toFixed(2)},${p.z.toFixed(2)}`).join(' ')
}

function pathLine(doc: PmDocument, pts: Vec2[], className: string, width: number): SVGPolylineElement {
  const el = svg(doc, 'polyline')
  el.classList.add(className)
  attr(el, 'points', linePoints(pts))
  attr(el, 'stroke-width', width)
  attr(el, 'fill', 'none')
  return el
}

function polygon(doc: PmDocument, pts: Vec2[], className: string): SVGPolygonElement {
  const el = svg(doc, 'polygon')
  el.classList.add(className)
  attr(el, 'points', points(pts))
  return el
}

function normalize(value: string): string {
  return value.toLocaleLowerCase('zh-TW').replace(/[^\p{L}\p{N}]+/gu, '')
}

function aliasKeys(landmark: Landmark): string[] {
  const values = Object.entries(ALIASES).filter(([, nums]) => nums.includes(landmark.num)).map(([key]) => key)
  return [...values, landmark.name, landmark.short, landmark.num, landmark.num.replace(/^0/, '')]
}

function landmarkMatches(landmark: Landmark, query: string): boolean {
  const q = normalize(query)
  if (!q) return true
  return aliasKeys(landmark).some(value => normalize(value).includes(q))
}

function distanceTo(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

function createButton(doc: PmDocument, className: string, label: string, ariaLabel?: string): HTMLButtonElement {
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = className
  button.textContent = label
  if (ariaLabel) button.setAttribute('aria-label', ariaLabel)
  return button
}

function createMapBase(doc: PmDocument, onLandmark: (landmark: Landmark) => void): {
  svg: SVGSVGElement
  markers: Map<string, SVGGElement>
  buildingTargets: Map<SVGElement, Landmark>
  playerGroup: SVGGElement
  playerCone: SVGPathElement
  playerArrow: SVGPathElement
} {
  const map = svg(doc, 'svg')
  map.classList.add('pm-map-svg')
  map.setAttribute('role', 'img')
  map.setAttribute('aria-label', '世新大學校園向量地圖，可點選地標')
  map.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  map.setAttribute('shape-rendering', 'geometricPrecision')

  const title = text(doc, 'title', '世新大學校園地圖')
  const desc = text(doc, 'desc', '顯示校園地形、道路、建築與地標；地圖上的編號可點選。')
  map.append(title, desc)

  const base = svg(doc, 'g')
  base.classList.add('pm-map-base')

  const ground = svg(doc, 'rect')
  ground.classList.add('pm-map-ground')
  attr(ground, 'x', WORLD.x)
  attr(ground, 'y', WORLD.z)
  attr(ground, 'width', WORLD.width)
  attr(ground, 'height', WORLD.height)
  base.append(ground)

  const campusLayer = svg(doc, 'g')
  campusLayer.classList.add('pm-campus')
  for (const campus of CAMPUS) campusLayer.append(polygon(doc, campus, 'pm-campus-shape'))
  base.append(campusLayer)

  const forestLayer = svg(doc, 'g')
  forestLayer.classList.add('pm-forest')
  for (const forest of FOREST) forestLayer.append(polygon(doc, forest, 'pm-forest-shape'))
  base.append(forestLayer)

  const areaLayer = svg(doc, 'g')
  areaLayer.classList.add('pm-areas')
  for (const kind of ['grounds', 'apron', 'plaza', 'sports', 'court', 'field']) {
    for (const area of AREAS.filter(item => item.kind === kind)) {
      const shape = polygon(doc, area.pts, 'pm-area-shape')
      shape.classList.add(`pm-area-${kind}`)
      attr(shape, 'data-pm-area', area.id)
      areaLayer.append(shape)
    }
  }
  base.append(areaLayer)

  const sportsLayer = svg(doc, 'g')
  sportsLayer.classList.add('pm-sports')
  const track = svg(doc, 'rect')
  track.classList.add('pm-track')
  attr(track, 'x', TRACK.x - TRACK.len / 2)
  attr(track, 'y', TRACK.z - TRACK.w / 2)
  attr(track, 'width', TRACK.len)
  attr(track, 'height', TRACK.w)
  attr(track, 'rx', TRACK.w / 2)
  attr(track, 'transform', `rotate(${-TRACK.rot * DEG} ${TRACK.x} ${TRACK.z})`)
  const field = svg(doc, 'rect')
  field.classList.add('pm-field')
  const innerWidth = TRACK.w - TRACK.lane * 2
  attr(field, 'x', TRACK.x - (TRACK.len - TRACK.lane * 2) / 2)
  attr(field, 'y', TRACK.z - innerWidth / 2)
  attr(field, 'width', TRACK.len - TRACK.lane * 2)
  attr(field, 'height', innerWidth)
  attr(field, 'rx', innerWidth / 2)
  attr(field, 'transform', `rotate(${-TRACK.rot * DEG} ${TRACK.x} ${TRACK.z})`)
  sportsLayer.append(track, field)
  base.append(sportsLayer)

  const neighborLayer = svg(doc, 'g')
  neighborLayer.classList.add('pm-neighbors')
  for (const neighbor of NEIGHBORS) neighborLayer.append(polygon(doc, neighbor.pts, 'pm-neighbor-shape'))
  base.append(neighborLayer)

  const roadLayer = svg(doc, 'g')
  roadLayer.classList.add('pm-roads')
  const roadColor: Record<string, string> = {
    road: 'pm-road-main',
    concrete: 'pm-road-concrete',
    lane: 'pm-road-lane',
    footway: 'pm-road-footway',
    steps: 'pm-road-steps',
    covered: 'pm-road-covered',
    tunnel: 'pm-road-tunnel',
  }
  for (const road of PATHS) {
    const className = roadColor[road.kind] ?? 'pm-road-footway'
    const underlay = pathLine(doc, road.pts, 'pm-road-underlay', road.w + (road.kind === 'road' ? 3 : 1.5))
    const stroke = pathLine(doc, road.pts, className, road.w)
    if (road.kind === 'tunnel') attr(stroke, 'stroke-dasharray', '8 6')
    roadLayer.append(underlay, stroke)
  }
  base.append(roadLayer)

  const routeLayer = svg(doc, 'g')
  routeLayer.classList.add('pm-route')
  const route = pathLine(doc, ROUTE, 'pm-route-line', 3.2)
  attr(route, 'stroke-dasharray', '7 6')
  routeLayer.append(route)
  base.append(routeLayer)

  const buildingTargets = new Map<SVGElement, Landmark>()
  const buildingLayer = svg(doc, 'g')
  buildingLayer.classList.add('pm-buildings')
  for (const building of BUILDINGS) {
    const shape = polygon(doc, building.pts, 'pm-building-shape')
    if (building.num) shape.classList.add('pm-building-key')
    attr(shape, 'data-pm-building', building.id)
    const landmark = LANDMARKS.find(item => distanceTo(item.at, building.c) < 0.15)
    if (landmark) {
      buildingTargets.set(shape, landmark)
      shape.classList.add('pm-building-pickable')
      shape.setAttribute('aria-label', `${landmark.num} ${landmark.name}`)
      shape.setAttribute('role', 'button')
      shape.setAttribute('tabindex', '0')
      shape.addEventListener('click', () => onLandmark(landmark))
      shape.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onLandmark(landmark)
        }
      })
    }
    buildingLayer.append(shape)
  }
  base.append(buildingLayer)

  const buildingCodeLayer = svg(doc, 'g')
  buildingCodeLayer.classList.add('pm-building-codes')
  for (const building of BUILDINGS) {
    if (!building.num) continue
    const code = text(doc, 'text', building.code || building.num)
    code.classList.add('pm-building-code')
    attr(code, 'x', building.c.x)
    attr(code, 'y', building.c.z + 2)
    buildingCodeLayer.append(code)
  }
  base.append(buildingCodeLayer)

  const markerLayer = svg(doc, 'g')
  markerLayer.classList.add('pm-markers')
  const markers = new Map<string, SVGGElement>()
  for (const landmark of LANDMARKS) {
    const marker = svg(doc, 'g')
    marker.classList.add('pm-marker')
    marker.setAttribute('role', 'button')
    marker.setAttribute('tabindex', '0')
    marker.setAttribute('aria-label', `${landmark.num} ${landmark.name}`)
    marker.setAttribute('data-pm-num', landmark.num)
    attr(marker, 'transform', `translate(${landmark.at.x} ${landmark.at.z})`)

    const hit = svg(doc, 'circle')
    hit.classList.add('pm-marker-hit')
    attr(hit, 'r', 8)
    const dot = svg(doc, 'circle')
    dot.classList.add('pm-marker-dot')
    attr(dot, 'r', 4.6)
    const markerNumber = text(doc, 'text', landmark.num)
    markerNumber.classList.add('pm-marker-number')
    attr(markerNumber, 'y', 1.35)
    marker.append(hit, dot, markerNumber)
    marker.addEventListener('click', () => onLandmark(landmark))
    marker.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        onLandmark(landmark)
      }
    })
    markers.set(landmark.num, marker)
    markerLayer.append(marker)
  }
  base.append(markerLayer)

  const playerGroup = svg(doc, 'g')
  playerGroup.classList.add('pm-player')
  const playerCone = svg(doc, 'path')
  playerCone.classList.add('pm-player-cone')
  attr(playerCone, 'd', 'M 0 -8 L -6 -29 Q 0 -35 6 -29 Z')
  const playerArrow = svg(doc, 'path')
  playerArrow.classList.add('pm-player-arrow')
  attr(playerArrow, 'd', 'M 0 -10 L 7 7 L 0 3 L -7 7 Z')
  playerGroup.append(playerCone, playerArrow)
  base.append(playerGroup)

  map.append(base)
  return { svg: map, markers, buildingTargets, playerGroup, playerCone, playerArrow }
}

export function mountMap(root: HTMLElement, player: { x: number; z: number; yaw: number }, go: (l: Landmark) => void): () => void {
  const doc = root.ownerDocument ?? document
  const view = doc.createElement('section')
  view.className = 'pm-shell'
  view.setAttribute('aria-label', '手機地圖')

  const toolbar = doc.createElement('div')
  toolbar.className = 'pm-toolbar'
  const toolbarLabel = doc.createElement('span')
  toolbarLabel.className = 'pm-toolbar-label'
  toolbarLabel.textContent = '點選編號查看地標'
  const toolbarControls = doc.createElement('div')
  toolbarControls.className = 'pm-toolbar-controls'
  const minus = createButton(doc, 'pm-map-control', '−', '縮小地圖')
  const plus = createButton(doc, 'pm-map-control', '+', '放大地圖')
  const locate = createButton(doc, 'pm-locate', '回到自己', '回到自己的位置')
  toolbarControls.append(minus, plus, locate)
  toolbar.append(toolbarLabel, toolbarControls)

  const searchRow = doc.createElement('label')
  searchRow.className = 'pm-search-row'
  const searchIcon = doc.createElement('span')
  searchIcon.className = 'pm-search-icon'
  searchIcon.setAttribute('aria-hidden', 'true')
  searchIcon.textContent = '⌕'
  const search = doc.createElement('input')
  search.className = 'pm-search'
  search.type = 'search'
  search.placeholder = '搜尋地標、編號或簡稱'
  search.setAttribute('aria-label', '搜尋地標、編號或簡稱')
  search.autocomplete = 'off'
  searchRow.append(searchIcon, search)

  const layout = doc.createElement('div')
  layout.className = 'pm-layout'
  const mapPanel = doc.createElement('div')
  mapPanel.className = 'pm-map-panel'
  const mapViewport = doc.createElement('div')
  mapViewport.className = 'pm-map-viewport'
  const north = doc.createElement('span')
  north.className = 'pm-north'
  north.textContent = 'N'
  mapPanel.append(mapViewport, north)

  const side = doc.createElement('aside')
  side.className = 'pm-side'
  side.setAttribute('aria-label', '地標清單與選取資訊')
  const sideHeader = doc.createElement('div')
  sideHeader.className = 'pm-side-header'
  const sideTitle = doc.createElement('h2')
  sideTitle.className = 'pm-side-title'
  sideTitle.textContent = '地標'
  const resultCount = doc.createElement('span')
  resultCount.className = 'pm-result-count'
  sideHeader.append(sideTitle, resultCount)
  const list = doc.createElement('div')
  list.className = 'pm-landmark-list'
  list.setAttribute('role', 'listbox')
  const selection = doc.createElement('div')
  selection.className = 'pm-selection'
  side.append(sideHeader, list, selection)
  layout.append(mapPanel, side)

  const status = doc.createElement('div')
  status.className = 'pm-status'
  status.setAttribute('aria-live', 'polite')

  view.append(searchRow, toolbar, layout, status)
  root.replaceChildren(view)

  const mapParts = createMapBase(doc, landmark => selectLandmark(landmark, true))
  mapViewport.append(mapParts.svg)

  let selected: Landmark | null = null
  let query = ''
  let suppressClickUntil = 0
  let dragging = false
  let dragMoved = false
  let dragPointer = -1
  let dragStart = { x: 0, y: 0 }
  let dragView = { x: 0, z: 0 }
  let hasMeasured = false
  let viewBox: ViewBox = { x: WORLD.x, z: WORLD.z, width: WORLD.width, height: WORLD.height }
  const cleanups: (() => void)[] = []
  const listen = <K extends keyof HTMLElementEventMap>(target: HTMLElement | SVGSVGElement | Document, type: K, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions): void => {
    target.addEventListener(type, handler as EventListener, options)
    cleanups.push(() => target.removeEventListener(type, handler as EventListener, options))
  }

  const windowRef = doc.defaultView
  const viewportAspect = (): number => {
    const rect = mapViewport.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.35
  }

  const maxViewWidth = (): number => Math.max(WORLD.width, WORLD.height * viewportAspect())
  const minViewWidth = (): number => Math.max(72, maxViewWidth() * 0.22)

  const applyViewBox = (): void => {
    const aspect = viewportAspect()
    const maxWidth = maxViewWidth()
    const minWidth = minViewWidth()
    viewBox.width = Math.max(minWidth, Math.min(maxWidth, viewBox.width))
    viewBox.height = viewBox.width / aspect
    const px = viewBox.width / Math.max(mapViewport.clientWidth, 1)
    const markerSize = Math.max(1, Math.min(4, px * 1.8))
    for (const l of LANDMARKS) mapParts.markers.get(l.num)?.setAttribute('transform', `translate(${l.at.x} ${l.at.z}) scale(${markerSize})`)
    attr(mapParts.playerGroup, 'transform', `translate(${player.x} ${player.z}) rotate(${-player.yaw * DEG}) scale(${Math.max(1,px)})`)
    mapParts.svg.setAttribute('viewBox', `${viewBox.x} ${viewBox.z} ${viewBox.width} ${viewBox.height}`)
  }

  const centerView = (point: Point, width = viewBox.width): void => {
    viewBox.width = width
    viewBox.height = width / viewportAspect()
    viewBox.x = point.x - viewBox.width / 2
    viewBox.z = point.z - viewBox.height / 2
    applyViewBox()
  }

  const fitWorld = (): void => {
    const width = maxViewWidth()
    viewBox = {
      x: WORLD.x + WORLD.width / 2 - width / 2,
      z: WORLD.z + WORLD.height / 2 - width / viewportAspect() / 2,
      width,
      height: width / viewportAspect(),
    }
    applyViewBox()
  }

  const pointFromClient = (clientX: number, clientY: number): Point => {
    const rect = mapParts.svg.getBoundingClientRect()
    if (!rect.width || !rect.height) return { x: viewBox.x + viewBox.width / 2, z: viewBox.z + viewBox.height / 2 }
    return {
      x: viewBox.x + ((clientX - rect.left) / rect.width) * viewBox.width,
      z: viewBox.z + ((clientY - rect.top) / rect.height) * viewBox.height,
    }
  }

  const zoomAt = (factor: number, anchor?: Point): void => {
    const before = anchor ?? { x: viewBox.x + viewBox.width / 2, z: viewBox.z + viewBox.height / 2 }
    const nextWidth = Math.max(minViewWidth(), Math.min(maxViewWidth(), viewBox.width / factor))
    const ratio = nextWidth / viewBox.width
    viewBox.x = before.x - (before.x - viewBox.x) * ratio
    viewBox.z = before.z - (before.z - viewBox.z) * ratio
    viewBox.width = nextWidth
    applyViewBox()
  }

  const markerDistance = (landmark: Landmark): string => `${Math.round(distanceTo(player, landmark.at))} 公尺`

  const updateMarkerState = (): void => {
    for (const landmark of LANDMARKS) {
      const marker = mapParts.markers.get(landmark.num)
      marker?.classList.toggle('pm-marker-selected', landmark.num === selected?.num)
    }
  }

  const renderSelection = (): void => {
    selection.replaceChildren()
    if (!selected) {
      const empty = doc.createElement('p')
      empty.className = 'pm-selection-empty'
      empty.textContent = '點選地圖上的編號，查看地標資訊。'
      selection.append(empty)
      return
    }
    const top = doc.createElement('div')
    top.className = 'pm-selection-top'
    const badge = doc.createElement('span')
    badge.className = 'pm-selection-badge'
    badge.textContent = selected.num
    const selectedName = doc.createElement('strong')
    selectedName.className = 'pm-selection-name'
    selectedName.textContent = selected.name
    const distance = doc.createElement('span')
    distance.className = 'pm-selection-distance'
    distance.textContent = markerDistance(selected)
    top.append(badge, selectedName, distance)
    const description = doc.createElement('p')
    description.className = 'pm-selection-desc'
    description.textContent = selected.desc
    const goButton = createButton(doc, 'pm-go', '前往', `前往${selected.name}`)
    goButton.addEventListener('click', () => go(selected!))
    selection.append(top, description, goButton)
  }

  const renderList = (): void => {
    const filtered = LANDMARKS.filter(landmark => landmarkMatches(landmark, query))
    resultCount.textContent = `${filtered.length} 個`
    list.replaceChildren()
    if (!filtered.length) {
      const empty = doc.createElement('p')
      empty.className = 'pm-list-empty'
      empty.textContent = '找不到相符地標'
      list.append(empty)
      return
    }
    for (const landmark of filtered) {
      const button = createButton(doc, 'pm-landmark-item', '')
      button.setAttribute('role', 'option')
      button.setAttribute('aria-selected', String(selected?.num === landmark.num))
      button.dataset.pmNum = landmark.num
      const num = doc.createElement('span')
      num.className = 'pm-item-num'
      num.textContent = landmark.num
      const name = doc.createElement('span')
      name.className = 'pm-item-name'
      name.textContent = landmark.name
      const itemDistance = doc.createElement('span')
      itemDistance.className = 'pm-item-distance'
      itemDistance.textContent = markerDistance(landmark)
      button.append(num, name, itemDistance)
      if (selected?.num === landmark.num) button.classList.add('pm-item-selected')
      button.addEventListener('click', () => selectLandmark(landmark, true))
      list.append(button)
    }
  }

  function selectLandmark(landmark: Landmark, focus: boolean): void {
    if (Date.now() < suppressClickUntil) return
    search.blur()
    selected = landmark
    updateMarkerState()
    renderSelection()
    renderList()
    status.textContent = `${landmark.num} ${landmark.name}，距離 ${markerDistance(landmark)}`
    if (focus) centerView(landmark.at, Math.min(viewBox.width, maxViewWidth() * 0.34))
  }

  listen(search, 'input', event => {
    query = (event.target as HTMLInputElement).value
    selected = null; updateMarkerState(); renderSelection(); status.textContent = ""
    renderList()
  })
  listen(minus, 'click', () => zoomAt(0.8))
  listen(plus, 'click', () => zoomAt(1.25))
  listen(locate, 'click', () => {
    centerView({ x: player.x, z: player.z }, Math.min(viewBox.width, maxViewWidth() * 0.32))
    status.textContent = `目前位置，面向 ${Math.round(((-player.yaw * DEG) % 360 + 360) % 360)}°`
  })
  listen(mapParts.svg, 'wheel', event => {
    event.preventDefault()
    const wheel = event as WheelEvent
    zoomAt(wheel.deltaY < 0 ? 1.18 : 0.84, pointFromClient(wheel.clientX, wheel.clientY))
  }, { passive: false })
  listen(mapParts.svg, 'pointerdown', event => {
    const pointer = event as PointerEvent
    if (pointer.button !== 0) return
    dragging = true
    dragMoved = false
    dragPointer = pointer.pointerId
    dragStart = { x: pointer.clientX, y: pointer.clientY }
    dragView = { x: viewBox.x, z: viewBox.z }
    if (pointer.target instanceof Element) pointer.target.setPointerCapture?.(pointer.pointerId)
  })
  listen(mapParts.svg, 'pointermove', event => {
    const pointer = event as PointerEvent
    if (!dragging || pointer.pointerId !== dragPointer) return
    const dx = pointer.clientX - dragStart.x
    const dz = pointer.clientY - dragStart.y
    if (Math.hypot(dx, dz) > 4) dragMoved = true
    if (!dragMoved) return
    const rect = mapParts.svg.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    viewBox.x = dragView.x - (dx / rect.width) * viewBox.width
    viewBox.z = dragView.z - (dz / rect.height) * viewBox.height
    applyViewBox()
  })
  const endDrag = (event: Event): void => {
    const pointer = event as PointerEvent
    if (!dragging || (pointer.pointerId !== undefined && pointer.pointerId !== dragPointer)) return
    if (dragMoved) suppressClickUntil = Date.now() + 180
    dragging = false
    dragPointer = -1
  }
  listen(mapParts.svg, 'pointerup', endDrag)
  listen(mapParts.svg, 'pointercancel', endDrag)

  let resizeObserver: ResizeObserver | null = null
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (!hasMeasured) {
        hasMeasured = true
        fitWorld()
      } else applyViewBox()
    })
    resizeObserver.observe(mapViewport)
    cleanups.push(() => resizeObserver?.disconnect())
  } else {
    const onResize = () => applyViewBox()
    if (windowRef) {
      windowRef.addEventListener('resize', onResize)
      cleanups.push(() => windowRef.removeEventListener('resize', onResize))
    }
  }

  renderSelection()
  renderList()
  fitWorld()

  return () => {
    for (const cleanup of cleanups.splice(0)) cleanup()
    root.replaceChildren()
  }
}
