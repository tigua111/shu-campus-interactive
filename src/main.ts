import { CampusClimate } from './campus/campusClimate'
import { mobileBatches } from './campus/mobileBatches'
import './styles/main.css'
import { CampusAccess } from './ui/campusAccess'
import * as THREE from 'three'
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { railStart } from './campus/backGateBreak'
import { START, walkHeight } from './campus/data'
import { LANDMARKS, type Landmark } from './campus/landmarks'
import { Explorer, type Mode } from './campus/explorer'
import { insideSolid, isWalkable, onOpenGround, onPaved } from './campus/geometry'
import { mobileCuller } from './campus/mobileCull'
import { installSurvey } from './campus/surveyCampus'
import { installPostOffice } from './campus/postOffice'
import { CampusWorld } from './campus/world'
import { CinemaTour, type CineExit } from './campus/cinemaTour'
import { ANGLES, SHOTS, TIMELINE_KEY } from './campus/cinema'
import { Minimap } from './ui/minimap'
import { Ui } from './ui/ui'
import { StoryUI } from './ui/storyUi'
import { Story } from './campus/story'
import { CampusCrowd } from './campus/crowd'
import { Carry } from './campus/carry'
import { TeaShop } from './campus/teaShop'
import { BikeEvent } from './campus/bikeEvent'
import { RallyEvent } from './campus/rallyEvent'
import { CampusStore, startInShop } from './campus/store'
import { local } from './campus/storeCart'
import { MobileShell } from './ui/mobile'
import { CampusPhone } from './ui/phone'
import { FramePacer, loadSettings, presetCapped, presetRatio, saveSettings, type TourPlay } from './campus/renderSettings'
import { setDepthJitter } from './campus/depthSplit'
import { FilmGrade } from './campus/filmGrade'
import { installDaylight } from './campus/daylight'
import { applyPBR } from './campus/pbrMaterials'
import { installThinScatter } from './campus/thinScatter'
import { SettingsPanel } from './ui/settingsPanel'
import { applyDocumentLang, saveLang, t, type Lang } from './i18n'
import { reloadWithoutLangParam, saveResume, takeResume } from './i18n/resume'

async function boot(): Promise<void> {
  applyDocumentLang()
  const canvas = document.querySelector<HTMLCanvasElement>('#game')!
  const uiRoot = document.querySelector<HTMLElement>('#ui')!
  const labelLayer = document.querySelector<HTMLElement>('#labels')!

  const coarse = matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad|iPod/.test(navigator.userAgent)
  const renderer = new THREE.WebGLRenderer({ canvas, logarithmicDepthBuffer: true, antialias: false, powerPreference: 'high-performance' })
  // 畫面設定（畫質、幀率、導覽配樂、NPC 語音）：存在 localStorage，齒輪設定面板可改
  const settings = loadSettings(undefined, coarse)
  let crowdReady = false
  const applyLandmarkNames = () => labelLayer.classList.toggle('numbers-only', !settings.landmarkNames)
  applyLandmarkNames()
  // 導覽固定使用即時 3D；舊版 localStorage 仍可能保存 video，但不再讓它進入影片路徑。
  settings.tour = 'live'
  // 相容舊網址參數：只有 live 有效，?tour=video 不會切回預錄影片。
  const tourParam = new URLSearchParams(window.location.search).get('tour')
  let tourOverride: TourPlay | null = tourParam === 'live' ? 'live' : null
  const gl = renderer.getContext()
  const vpDims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array
  /** 繪圖緩衝長邊上限（4K 設定在小視窗會超取樣，不能超過顯示卡能力） */
  const maxDim = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number, vpDims[0], vpDims[1], 8192)
  // 「自動」畫質的解析度上限：手機依螢幕尺寸限制像素總量；觸控裝置另有自適應降解析度（見主迴圈）
  const ratioCeiling = () => Math.min(window.devicePixelRatio || 1, coarse ? Math.min(1.2, Math.sqrt(510000 / Math.max(1, innerWidth * innerHeight))) : 2)
  let maxRatio = ratioCeiling()
  let autoPr = coarse ? Math.min(1, maxRatio) : maxRatio
  /** 手機即時導覽的獨立解析度：高 DPR 裝置以繪圖緩衝長邊約 1600 px 起步。 */
  const mobileTourCeiling = () => {
    const long = Math.max(1, innerWidth, innerHeight)
    const dpr = Math.max(1, window.devicePixelRatio || 1)
    return Math.min(2, dpr, 1600 / long, maxDim / long)
  }
  let tourAutoPr = coarse ? mobileTourCeiling() : autoPr
  let tourResolution = false
  /** 目前設定要用的像素比：固定畫質依視窗大小換算，自動則用自適應值 */
  const wantedRatio = () => presetRatio(settings.quality, window.innerWidth, window.innerHeight, maxDim) ?? (tourResolution ? tourAutoPr : autoPr)
  let pixelRatio = wantedRatio()
  renderer.setPixelRatio(pixelRatio)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.shadowMap.enabled = !coarse
  renderer.shadowMap.type = THREE.PCFShadowMap
  const labels = new CSS2DRenderer({ element: labelLayer })

  const world = new CampusWorld()
  await installSurvey(world, coarse)
  // 手機步行：天空跟著攝影機，讓它在短視距內仍完整包住視野。
  const sky = coarse ? world.scene.children.find(o => o instanceof THREE.Mesh && o.geometry.type === 'SphereGeometry' && o.geometry.parameters.radius >= 1000) : undefined
  const mobileCull = coarse ? mobileCuller(world.scene) : null
  const batches = coarse ? mobileBatches(world.scene) : null
  const updatePost = world.scene.userData.survey?.west ? installPostOffice(world.scene) : undefined
  const walkingFog = new THREE.Fog(0xcbdce6, 76, 142)
  const wideFog = world.scene.fog
  // 陰影貼圖：手機減半；選 2K／4K 畫質時加倍，近看陰影邊緣才不會鋸齒
  const baseShadow = coarse ? 1024 : 2048
  const applyShadowSize = () => {
    const hi = settings.quality === '1440' || settings.quality === '2160'
    const n = hi && renderer.capabilities.maxTextureSize >= 4096 ? 4096 : baseShadow
    const sh = world.sun.shadow
    // PCF radius is in texels. Preserve the soft edge when using a 4K map.
    sh.radius = (settings.quality === '720' ? 1.5 : 2.1) * (n / 2048)
    if (sh.mapSize.x === n) return
    sh.mapSize.set(n, n)
    if (sh.map) {
      sh.map.dispose()
      sh.map = null
    }
  }
  applyShadowSize()
  // 貼圖各向異性過濾調到顯示卡上限（桌機 16、手機 8）：斜看地磚、牆面與招牌時較清楚
  const aniso = Math.min(coarse ? 8 : 16, renderer.capabilities.getMaxAnisotropy())
  world.scene.traverse(o => {
    const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined
    if (!m) return
    for (const mat of Array.isArray(m) ? m : [m]) {
      for (const v of Object.values(mat)) {
        if (v instanceof THREE.Texture && v.anisotropy < aniso) v.anisotropy = aniso
      }
    }
  })
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  let ui: Ui | undefined
  const explorer = new Explorer(canvas, world.scene, world.obstacles, {
    modeChange: mode => ui?.setMode(mode),
    arrive: () => ui?.toast(t('<b>19</b> 已抵達<strong>傳播大廈 C 棟</strong>・新聞傳播學院（院長室 C103、新聞系系辦 3 樓）'), 6500),
  })
  explorer.reducedMotion = reduced

  /** 電影感自動導覽（ui 建好後才建立） */
  let cinema: CinemaTour | undefined
  /** 設定面板（畫質、幀率、導覽配樂） */
  let panel: SettingsPanel | undefined
  let visits: CampusAccess | undefined
  let story: Story | undefined
  const setMode = (mode: Mode) => {
    if (story?.blocking) return
    if (mode !== 'walk') visits?.leave()
    if (cinema?.active) {
      // 導覽中選其他模式＝退出導覽並切過去；再選一次自動導覽＝退出回到原本模式
      if (cinema.playing) cinema.exit(mode === 'tour' ? 'back' : mode)
      return
    }
    if (mode === 'tour') {
      ui?.setCaption(null)
      ui?.setHint('')
      // 一般介面會隱藏：從模式列打開的設定面板先關掉（導覽右上另有齒輪）
      panel?.close(false)
      cinema?.start()
      if (cinema?.active) {
        tourResolution = coarse && cinema.source === 'live'
        if (tourResolution) {
          tourAutoPr = mobileTourCeiling()
          slowFor = fastFor = 0
          avgFrame = 1 / 40
        }
        resize()
      }
      // 讓舊故事收起手持道具、提示和音效，再交給電影鏡頭。
      if (cinema?.active) story?.update(0)
      return
    }
    explorer.setMode(mode)
    ui!.setMode(mode)
  }

  /**
   * 切換介面語言：記住語言 → 存下目前模式與位置（導覽中則是進入導覽前的狀態）→ 重新整理。
   * 載入後由 takeResume() 還原，並重新打開設定面板。
   */
  const switchLang = (l: Lang) => {
    visits?.leave()
    const started = document.body.classList.contains('is-running')
    const snap = cinema?.active ? cinema.returnSnapshot : explorer.snapshot()
    saveLang(l)
    saveResume({ started, panel: !!panel?.open, snap: started ? snap : null })
    reloadWithoutLangParam()
  }
  const shopStart = !!world.scene.userData.survey?.west && new URLSearchParams(location.search).get('shop') === '1'
  const stageStart = !shopStart && new URLSearchParams(location.search).get('stage') === '1'
  const railEntry = !shopStart && !stageStart && new URLSearchParams(location.search).get('smoke') === '1'
  const u = new Ui(uiRoot, {
    lang: switchLang,
    start: mode => {
      explorer.teleport(START.pos, START.look)
      setMode(mode)
      if (shopStart && mode === 'walk') startInShop(explorer)
      else if (railEntry && mode === 'walk') {
        explorer.teleport(railStart.pos, railStart.look)
        explorer.pitch = -.18
      }
      else if (stageStart && mode === 'walk') {
        explorer.teleport({x:87.3, z:-3.65}, {x:87.3, z:.55})
        explorer.pitch = -.16
      }
      else if (mode === 'walk') u.setHint(coarse ? t('左下拖曳移動・右側拖曳環顧・按「跳」跳躍') : t('點擊畫面鎖定滑鼠環顧，WASD 前進、空白鍵跳躍；沿紅磚步道與白色箭頭走'))
    },
    mode: setMode,
    landmark: (l: Landmark) => {
      if (cinema?.active || story?.blocking) return
      visits?.leave()
      explorer.goToLandmark(l)
      u.setCaption(l)
    },
    reset: () => {
      if (story?.blocking) return
      if (cinema?.active) {
        if (cinema.playing) cinema.exit('reset')
        return
      }
      visits?.leave()
      explorer.resetToStart()
      u.setMode('walk')
    },
    touchMove: (x, y) => { if (!phone.open && !story?.blocking) explorer.setTouchMove(x, y) },
    touchLook: (dx, dy) => { if (!phone.open && !story?.blocking) explorer.addLook(dx, dy) },
    jump: () => {
      if (!story?.blocking) explorer.jump()
    },
  })
  if (shopStart) uiRoot.querySelector('[data-start="walk"]')!.textContent = local('進入便利商店','进入便利商店','Enter SEVEN SEVEN','コンビニに入る')
  if (railEntry) uiRoot.querySelector('[data-start="walk"]')!.textContent = local('從後門開始','从后门开始','Start at Back Gate','裏門から開始')
  if (stageStart) uiRoot.querySelector('[data-start="walk"]')!.textContent = local('從八風舞台開始','从八风舞台开始','Start at Bafeng Stage','八風ステージから開始')
  ui = u
  u.setMode('walk')
  const pipeline = new FilmGrade(renderer, world.scene, explorer.camera, coarse, reduced, world.sun)
  cinema = new CinemaTour({
    pipeline,
    world,
    explorer,
    host: document.body,
    reduced,
    music: settings.music,
    // 保留 CinemaTour 的相容選項，但永遠不選取預錄影片，也不觸發影片下載。
    preferVideo: () => false,
    videoVariant: () => 'sd',
    settings: anchor => panel?.toggle(anchor),
    musicState: (on, ok) => panel?.setMusic(on, ok),
    sourceState: () => {
      statusAt = 0
    },
    exited: (to: CineExit) => {
      tourResolution = false
      slowFor = fastFor = 0
      panel?.close(false)
      if (to === 'reset') explorer.resetToStart()
      else if (to !== 'back' && explorer.mode !== to) explorer.setMode(to)
      u.setMode(explorer.mode)
      resize()
      labelTick = 2
    },
  })
  const cine = cinema
  // 設定面板：導覽右上齒輪與一般模式列的齒輪共用
  const setp = new SettingsPanel(document.body, settings, {
    change: () => {
      saveSettings(settings)
      pacer.reset()
      applyShadowSize()
      resize()
      statusAt = 0
    },
    landmarkNames: on => {
      settings.landmarkNames = on
      applyLandmarkNames()
      saveSettings(settings)
    },
    music: on => {
      settings.music = on
      saveSettings(settings)
      cine.setMusicEnabled(on)
    },
    voice: on => {
      settings.voice = on
      saveSettings(settings)
      if (crowdReady) crowd.setVoiceEnabled(on)
    },
    tour: t => {
      tourOverride = null
      // 保留舊設定面板的 API，但即使它傳入 video 也只保存並套用 live。
      if (t !== 'live') t = 'live'
      settings.tour = t
      saveSettings(settings)
      // 導覽中切換：從目前這一秒接續
      cine.setSource(t)
      statusAt = 0
    },
    lang: switchLang,
  })
  panel = setp
  if (tourOverride) setp.showTour(tourOverride)
  const gearBtn = uiRoot.querySelector<HTMLElement>('[data-settings]')
  gearBtn?.addEventListener('click', () => {
    if (document.pointerLockElement) document.exitPointerLock()
    setp.toggle(gearBtn)
  })

  const minimap = new Minimap(u.minimapCanvas, p => {
    if (story?.blocking || cine.active) return
    if (!isWalkable(p) || explorer.accessBlocked?.(p.x, p.z, walkHeight(p.x, p.z), .32)) {
      u.toast(t('那裡無法步行（建築內或校園範圍外）'), 2200)
      return
    }
    if (explorer.mode === 'overview') {
      explorer.pos = p
      return
    }
    if (explorer.mode === 'tour') return
    visits?.leave()
    explorer.teleport(p)
  })

  window.addEventListener('keydown', e => {
    if (!u.started || u.modalOpen || story?.blocking || e.defaultPrevented) return
    if ((e.target as HTMLElement)?.closest?.('input, textarea')) return
    if (setp.open) {
      // 設定面板開著：Esc 只關面板（不退出導覽），其他快捷鍵暫停
      if (e.code === 'Escape') {
        e.preventDefault()
        setp.close()
      }
      return
    }
    if (cine.active) {
      // 導覽中：Esc／3 退出回原本模式，1／2 退出並切到步行／俯瞰，R 退出回校門口
      const to: Record<string, CineExit> = { Escape: 'back', Digit3: 'back', Digit1: 'walk', Digit2: 'overview', KeyR: 'reset' }
      if (to[e.code] && cine.playing && !e.repeat) {
        e.preventDefault()
        cine.exit(to[e.code])
      }
      return
    }
    if (e.code === 'Digit1') setMode('walk')
    else if (e.code === 'Digit2') setMode('overview')
    else if (e.code === 'Digit3') setMode('tour')
    else if (e.code === 'KeyR') {
      visits?.leave()
      explorer.resetToStart()
      u.setMode('walk')
    }
  })

  document.addEventListener('pointerlockchange', () => {
    document.body.classList.toggle('is-locked', explorer.isLocked)
    if (explorer.isLocked) u.setHint('')
  })

  const resize = () => {
    const w = window.innerWidth
    const h = window.innerHeight
    // 固定畫質依視窗大小換算像素比（旋轉手機、改視窗大小都重算）
    maxRatio = ratioCeiling()
    autoPr = Math.min(autoPr, maxRatio)
    if (tourResolution) tourAutoPr = Math.min(tourAutoPr, mobileTourCeiling())
    const r = wantedRatio()
    if (r !== pixelRatio) {
      pixelRatio = r
      renderer.setPixelRatio(r)
    }
    renderer.setSize(w, h, false)
    labels.setSize(w, h)
    explorer.camera.aspect = w / h
    explorer.camera.updateProjectionMatrix()
    cine.resize(w, h, pixelRatio)
    // 手機沒有 HDR 後製；桌機 auto 保持完整 HDR/PBR，不因像素比暫時偏低而進入模糊的 lite 模式。
    pipeline.resize(settings.quality === '720' || (coarse && settings.quality === 'auto' && r <= 0.75))
  }
  resize()
  window.addEventListener('resize', resize)
  // 手機：直向建議橫向、橫向提供全螢幕（iPhone 改說明加入主畫面）
  const mobile = new MobileShell(uiRoot, resize)
  const interrupted = (): boolean => !!visits?.inCabin || !u.started || u.modalOpen || setp.open || mobile.rotateOpen || mobile.fsPromptOpen
  const phone = new CampusPhone(uiRoot, {
    explorer,
    ready: () => !interrupted() && !cine.active && explorer.mode === 'walk' && !explorer.locked && !story?.blocking && !story?.equipped,
    place: () => visits?.inside ? '圖書館六樓' : nearest(false, 45)?.short ?? '校園步道',
    go: l => {
      visits?.leave()
      explorer.goToLandmark(l)
      u.setCaption(l)
      pipeline.reset()
    },
    resetLens: () => pipeline.reset(),
  })
  const paused = (): boolean => phone.open || interrupted()
  if (world.scene.userData.survey?.west) {
    visits = new CampusAccess(explorer, () => !paused() && !cine.active && !story?.blocking && !explorer.seated, message => {
      pipeline.reset()
      u.setCaption(null)
      u.setHint('')
      if (message) u.toast(message, 3100)
    })
  }
  story = new Story(explorer, world.scene, world.storyProps, new StoryUI(uiRoot), canvas, () => paused() || cine.active || !!visits?.inside || explorer.seated)

  const crowd = new CampusCrowd(world, explorer, story, canvas, uiRoot, coarse, () => paused() || cine.active)
  crowdReady = true
  crowd.setVoiceEnabled(settings.voice)

  const surfaces = coarse ? { update: () => {}, stats: { mobile: true } } : applyPBR(world.scene)
  const scatter = pipeline.enabled ? installThinScatter(world.scene, world.sun) : undefined
  const store = world.scene.userData.survey?.west ? new CampusStore(world.scene, explorer, crowd, uiRoot,
    () => paused() || cine.active || !!visits?.inside || !!story?.blocking || !!story?.equipped, () => settings.voice) : undefined
  const addActor = (root: THREE.Group) => crowd.addActor(root)
  const campusBlocked = () => paused() || cine.active || !!visits?.inside || !!story?.blocking || !!story?.equipped
  const bikeNotice = document.createElement('div')
  bikeNotice.className = 'bike-notice'
  bikeNotice.hidden = true
  bikeNotice.setAttribute('role', 'status')
  uiRoot.append(bikeNotice)
  const bike = new BikeEvent(world.scene, explorer, bikeNotice)
  const rally = new RallyEvent(world.scene, explorer, uiRoot, () => settings.voice)
  // The rider keeps the existing knock-off and projectile logic, but shares the road.
  crowd.tasks.register(() => bike.root.visible ? bike.root.position : undefined, {radius:.34})
  crowd.punchBike = () => bike.punch()
  const carry = store && new Carry(world.scene, explorer, uiRoot, store, crowd, bike, campusBlocked)
  const tea = store && new TeaShop(world.scene, explorer, uiRoot, store.cart, addActor,
    () => campusBlocked() || store.cart.pending.length > 0 || !!carry?.view.busy, () => settings.voice,
    () => store.shoppers.teaOrder)
  const climate = new CampusClimate(world,coarse,reduced)
  if (pipeline.enabled) {
    void installDaylight(renderer, world.scene).then(() => {
      if (world.scene.environment) {
        pipeline.reset()
      }
    }).catch(err => console.warn('日光環境未載入，保留半球光', err))
  }
  document.addEventListener('visibilitychange', () => pipeline.reset())

  // 桌機與手機自適應解析度（只在「自動」畫質）。手機即時導覽另用較高起始值，並保護清晰度下限。
  // 門檻跟著幀率上限：選 30 FPS 時 33 ms 一幀是正常的，不算掉幀
  let avgFrame = 1 / 60
  let slowFor = 0
  let fastFor = 0
  const adaptResolution = (raw: number) => {
    if (settings.quality !== 'auto' || document.hidden || raw > 0.5) return
    const interval = 1 / settings.fps
    avgFrame += (raw - avgFrame) * 0.05
    if (avgFrame > Math.max(1 / 28, interval * 1.6)) {
      slowFor += raw
      fastFor = 0
    } else if (avgFrame < Math.max(1 / 50, interval * 1.2)) {
      fastFor += raw
      slowFor = 0
    } else slowFor = fastFor = 0
    const inTour = tourResolution && coarse
    const current = inTour ? tourAutoPr : autoPr
    const ceiling = inTour ? mobileTourCeiling() : maxRatio
    const floorRatio = inTour ? Math.min(ceiling, 1.15) : coarse ? Math.min(0.7, maxRatio * 0.8) : 0.75
    let next = current
    if (slowFor > (inTour ? 1 : coarse ? 0.9 : 2) && current > floorRatio) next = Math.max(floorRatio, current - (inTour ? 0.15 : coarse ? 0.15 : 0.25))
    else if (fastFor > 6 && current < ceiling) next = Math.min(ceiling, current + 0.25)
    if (next !== current) {
      if (inTour) tourAutoPr = next
      else autoPr = next
      resize()
      slowFor = fastFor = 0
      avgFrame = 1 / 40
    }
  }

  const clock = new THREE.Clock()
  let elapsed = 0
  let labelTick = 0
  const camPos = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  const dir = new THREE.Vector3()
  const occluded = new Map<string, boolean>()
  world.scene.updateMatrixWorld(true)

  /** 標籤是否被其他建築或山丘擋住（自身建築不算） */
  const isOccluded = (num: string, pos: THREE.Vector3, dist: number): boolean => {
    dir.copy(pos).sub(camPos).normalize()
    ray.set(camPos, dir)
    ray.far = dist - 2
    for (const hit of ray.intersectObjects(world.occluders, false)) {
      if (hit.object.userData.num !== num) return true
    }
    return false
  }

  const nearest = (onlyRoute: boolean, maxD: number): Landmark | null => {
    let best: Landmark | null = null
    let bestD = maxD
    for (const l of LANDMARKS) {
      if (onlyRoute && !l.onRoute) continue
      const d = Math.min(Math.hypot(l.at.x - explorer.pos.x, l.at.z - explorer.pos.z), Math.hypot(l.spot.x - explorer.pos.x, l.spot.z - explorer.pos.z) + 4)
      if (d < bestD) {
        bestD = d
        best = l
      }
    }
    return best
  }

  const frame = () => {
    const raw = clock.getDelta()
    const dt = Math.min(0.05, raw)
    if (!phone.open) adaptResolution(raw)
    elapsed += dt
    // 導覽時間軸用真實經過時間（慢裝置也與配樂同步；超過 0.25 秒的停頓視為暫停）
    cine.update(Math.min(raw, 0.25))
    if (!paused() && !cine.active) {
      explorer.update(dt)
      if (!visits?.inside) story?.update(dt)
    }
    visits?.update()
    const walking = u.started && explorer.mode === 'walk' && !cine.active && !visits?.inside
    const atGate = !!story?.gateConversation
    const worldPaused = paused() || document.hidden
    const suspended = worldPaused || !!story?.blocking
    const npcPaused = worldPaused || !!story?.pausesNpcs
    store?.update(dt, walking, npcPaused, atGate)
    tea?.update(dt, walking, npcPaused, atGate)
    rally.update(dt, walking, suspended)
    bike.update(dt, walking, npcPaused)
    crowd.update(dt, walking,
      interrupted() || document.hidden || !!visits?.inside || (phone.open && !phone.takingPhoto))
    carry?.update(dt, walking, suspended)
    updatePost?.(explorer.camera.position)
    if (mobileCull) {
      const walking = explorer.mode === 'walk' && !cine.active
      const cam = explorer.camera
      const far = !walking ? 2600 : visits?.inCabin ? 6 : visits?.inside ? 58 : 148
      if (cam.far !== far) {
        cam.far = far
        cam.updateProjectionMatrix()
      }
      sky?.scale.setScalar(walking ? 0.1 : 1)
      world.scene.fog = walking ? walkingFog : wideFog
      mobileCull(cam, walking)
      batches?.(cam,walking)
    }
    if (cine.active) crowd.tour(cine.t)
    world.update(elapsed)
    surfaces.update()
    pipeline.enclosed = !!visits?.inside || !!visits?.inCabin
    climate.update(raw, explorer.camera, pipeline.enclosed, !cine.active && explorer.mode === 'overview', u.started || cine.active)
    if (cine.active) {
      // 電影導覽：只畫 3D 畫面（套電影濾鏡），不更新標籤、小地圖與字幕
      cine.render(raw)
      return
    }
    const mode = explorer.mode
    if (mode === 'overview') world.setShadowFocus(explorer.orbit.target.x, explorer.orbit.target.z, true)
    else world.setShadowFocus(explorer.pos.x, explorer.pos.z, false)

    if (visits?.inside || phone.open) {
      pipeline.render(raw, mode)
      phone.rendered(canvas)
      return
    }
    // 標籤：步行時依距離淡出，俯瞰時全部顯示
    if (++labelTick % (coarse ? 5 : 3) === 0) {
      camPos.copy(explorer.camera.position)
      const doRays = labelTick % (coarse ? 15 : 6) === 0
      for (const e of world.labels) {
        const d = camPos.distanceTo(e.pos)
        const el = e.obj.element
        const num = e.landmark.num
        if (mode === 'overview') {
          el.style.opacity = '1'
          el.classList.remove('is-far')
        } else {
          if (doRays) occluded.set(num, d < (coarse ? 130 : 260) && isOccluded(num, e.pos, d))
          const hidden = occluded.get(num) ?? false
          let o = d < 150 ? 1 : d > 260 ? 0 : 1 - (d - 150) / 110
          // 終點傳播 C 被擋住時仍以淡色提示方向
          if (hidden) o = num === '19' ? Math.min(o, 0.55) : 0
          if (coarse && d > 110) o *= Math.max(0, (140 - d) / 30)
          el.style.opacity = o.toFixed(2)
          el.classList.toggle('is-far', d > 90)
        }
      }
      const here = nearest(false, 45)
      u.setWhere(here ? t('目前位置：靠近 {num} {name}', { num: here.num, name: here.name }) : t('目前位置：校園步道'))
      u.setActiveLandmark(here?.num ?? null)
      if (mode === 'walk') u.setCaption(nearest(false, 22))
    }

    const v = explorer.viewState()
    if (!coarse || labelTick % 2 === 0) minimap.draw({ x: v.x, z: v.z }, v.yaw, mode === 'overview' ? { x: explorer.orbit.target.x, z: explorer.orbit.target.z } : undefined)
    pipeline.render(raw, mode)
    if (!coarse || mode!=='walk' || labelTick%2===0) labels.render(world.scene, explorer.camera)
  }

  // 幀率上限（設定面板 30／60／120）：每個 requestAnimationFrame 都量螢幕更新率，依上限決定要不要畫
  // 幀率上限與螢幕更新率估算（只用空閒幀的間隔；每次打開設定面板空跑幾幀探測，見 FramePacer）
  const pacer = new FramePacer()
  let lastTick = -1
  let panelWasOpen = false
  let fpsFrames = 0
  let fpsT0 = performance.now()
  let measuredFps = 0
  let statusAt = 0
  const updateStatus = (now: number) => {
    if (!setp.open || now < statusAt) return
    statusAt = now + 500
    const hz = pacer.hz
    const bw = renderer.domElement.width
    const bh = renderer.domElement.height
    const text = t('目前 {w}×{h}・{fps} FPS', { w: bw, h: bh, fps: Math.round(measuredFps) }) + (hz ? t('・螢幕 {hz} Hz', { hz }) : '')
    let note = ''
    if (hz && settings.fps > hz + 3) note = t('螢幕更新率約 {hz} Hz，畫面最多只能顯示 {hz} FPS。', { hz })
    else if (presetCapped(settings.quality, window.innerWidth, window.innerHeight, maxDim)) note = t('已達顯示卡上限（最長邊 {px} px）。', { px: maxDim })
    else if (coarse && (settings.quality === '1440' || settings.quality === '2160')) note = t('手機使用 2K／4K 較耗電、發熱，卡頓時請調低畫質或幀率。')
    else if (settings.quality === 'auto') note = coarse || autoPr < maxRatio ? t('自動：依螢幕解析度，掉幀時自動降低。') : t('自動：依螢幕原生解析度。')
    setp.setStatus(text, note)
  }
  const loop = (now: number) => {
    requestAnimationFrame(loop)
    const tick = lastTick < 0 ? 1 / 60 : (now - lastTick) / 1000
    lastTick = now
    if (setp.open && !panelWasOpen) pacer.probe()
    panelWasOpen = setp.open
    if (!pacer.tick(tick, phone.open && !phone.takingPhoto ? 8 : coarse && !u.started ? 5 : settings.fps)) return
    frame()
    fpsFrames++
    if (now - fpsT0 >= 500) {
      measuredFps = (fpsFrames * 1000) / (now - fpsT0)
      fpsFrames = 0
      fpsT0 = now
    }
    updateStatus(now)
  }
  requestAnimationFrame(loop)

  // 測試用唯讀掛鉤
  const renderStats = () => ({ w: renderer.domElement.width, h: renderer.domElement.height, ratio: pixelRatio, measuredFps, hz: pacer.hz, shadow: world.sun.shadow.mapSize.x, maxDim, quality: settings.quality, fpsCap: settings.fps, music: settings.music })
  ;(window as unknown as { __campus: unknown }).__campus = { climate, explorer, world, story, crowd, store, tea, carry, phone, bike, rally, visits, pipeline, surfaces, scatter, ui: u, cinema: cine, depthJitter: setDepthJitter, cinemaKey: TIMELINE_KEY, cinemaShots: SHOTS.map((s, i) => ({ id: s.id, t0: s.t0, t1: s.t1, cap: !!s.cap, angles: ANGLES.filter(a => a.shot === i).map(a => [a.t0, a.t1]) })), renderer, mobile, quality: () => pixelRatio, renderStats, settingsPanel: setp, THREE, geo: { onPaved, onOpenGround, insideSolid, isWalkable, walkHeight } }
  // 切換語言後重新整理：回到原本的模式與位置，設定面板也打開（只還原一次）
  const resume = takeResume()
  if (resume?.started) {
    u.skipStart()
    if (resume.snap) explorer.restore(resume.snap)
    else explorer.teleport(START.pos, START.look)
    u.setMode(explorer.mode)
    labelTick = 2
    if (resume.panel && gearBtn)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          if (gearBtn.offsetParent !== null && !setp.open) setp.show(gearBtn)
        }),
      )
  }
  document.getElementById('boot-screen')?.remove()
  document.body.classList.add('is-ready')
}

void boot().catch((err: unknown) => {
  document.getElementById('boot-screen')?.remove()
  console.error(err)
  const el = document.getElementById('ui')
  const msg = String((err as Error)?.message ?? err).replace(/[<>&]/g, '')
  // 最常見的原因是瀏覽器無法建立 WebGL（硬體加速被關閉、顯示卡驅動過舊、遠端桌面或虛擬機）
  const gl = /webgl|context/i.test(msg)
  if (el)
    el.innerHTML = gl
      ? `<div class="fatal"><div class="fatal-card"><h1>${t('這個瀏覽器目前無法顯示 3D 場景')}</h1>
<p>${t('本導覽需要瀏覽器的 3D 繪圖功能（WebGL）。請試試：')}</p>
<ol><li>${t('改用最新版 Chrome、Edge、Firefox 或 Safari。')}</li>
<li>${t('到瀏覽器設定開啟「使用硬體加速」（Chrome／Edge：設定 → 系統），重新開啟瀏覽器。')}</li>
<li>${t('更新顯示卡驅動程式；透過遠端桌面或虛擬機開啟時，請改在一般電腦或手機上開啟。')}</li></ol>
<p class="fatal-note">${t('學校電腦若由管理員鎖定設定，請聯絡資訊人員。技術訊息：{msg}', { msg })}</p></div></div>`
      : `<div class="fatal">${t('無法啟動 3D 場景：{msg}', { msg })}</div>`
})
