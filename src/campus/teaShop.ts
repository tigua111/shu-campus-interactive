import * as THREE from 'three'
import '../styles/teaShop.css'
import teaWelcome from '../assets/tea-welcome.mp3'
import type { Explorer } from './explorer'
import { makeStoreClerk } from './storeClerk'
import { GOODS, type StoreCart } from './storeCart'
import { COS, SHOP_Y, SIN, shopLocal, shopPoint } from './shopWalk'
import { sfx, unlockAudio, voiceBus } from './sfx'

/** 十八茶屋實拍基準：local u 沿店面、v 朝磚道。 */
export const TEA_SHOP_ANCHOR = Object.freeze({ u: -3.1, v: 2.75 })
/** 玩家在櫃台前的建議實拍站位；面向負 v 的店內／店員。 */
export const TEA_SHOP_STANDING = Object.freeze({ u: -3.1, v: 3.72 })
const SHOP_ROTATION = Math.atan2(SIN, COS)
const ACTOR_DISTANCE = 7.2
const MENU_DISTANCE = 3.35
const GREETING_GAP = 13
const GREETING_LENGTH = 4.4
const COUNTER_WIDTH = 1.54
const COUNTER_DEPTH = 0.54
const COUNTER_TOP = 1.03

type TeaProduct = { readonly name: string; readonly price: number }


const FALLBACK_DRINKS: readonly TeaProduct[] = [
  { name: '珍珠奶茶', price: 55 },
  { name: '檸檬青茶', price: 45 },
  { name: '冬瓜鮮奶', price: 60 },
]
const DRINK_SKUS = [8, 9, 10] as const
const goods = GOODS as readonly TeaProduct[]

function productAt(index: number): TeaProduct {
  return goods[DRINK_SKUS[index]] ?? FALLBACK_DRINKS[index]
}

function box(
  parent: THREE.Object3D,
  name: string,
  size: readonly [number, number, number],
  position: readonly [number, number, number],
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
  mesh.name = name
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function cup(parent: THREE.Object3D, x: number, z: number, color: number): void {
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.066, 0.052, 0.19, 12),
    new THREE.MeshStandardMaterial({ color, roughness: 0.46 }),
  )
  body.name = 'tea-shop/cup'
  body.position.set(x, COUNTER_TOP + 0.13, z)
  body.castShadow = body.receiveShadow = true
  parent.add(body)
  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.067, 0.067, 0.012, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8e9c8, roughness: 0.52 }),
  )
  lid.name = 'tea-shop/cup-lid'
  lid.position.set(x, COUNTER_TOP + 0.228, z)
  lid.castShadow = lid.receiveShadow = true
  parent.add(lid)
  const straw = box(
    parent,
    'tea-shop/straw',
    [0.012, 0.16, 0.012],
    [x + 0.018, COUNTER_TOP + 0.31, z],
    new THREE.MeshStandardMaterial({ color: 0x6f493a, roughness: 0.55 }),
  )
  straw.rotation.z = -0.11
}

function menuTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = 760
  canvas.height = 300
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#182c2c'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = '#f4d28a'
  ctx.fillRect(24, 22, canvas.width - 48, 5)
  ctx.fillRect(24, canvas.height - 28, canvas.width - 48, 5)
  ctx.fillStyle = '#fff3d4'
  ctx.textAlign = 'center'
  ctx.font = '700 42px sans-serif'
  ctx.fillText('十八茶屋', canvas.width / 2, 76)
  ctx.font = '500 21px sans-serif'
  ctx.fillStyle = '#e9c87d'
  ctx.fillText('手作台灣茶飲 ． TODAY', canvas.width / 2, 108)
  ctx.textAlign = 'left'
  ctx.font = '600 23px sans-serif'
  FALLBACK_DRINKS.forEach((drink, index) => {
    const y = 157 + index * 40
    ctx.fillStyle = '#fff3d4'
    ctx.fillText(`${index + 1}  ${drink.name}`, 68, y)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#f1cc7c'
    ctx.fillText(`$${drink.price}`, canvas.width - 68, y)
    ctx.textAlign = 'left'
  })
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/**
 * 十八茶屋的局部店面互動。
 *
 * The actor root is deliberately never added to `scene`: the caller hands it to the shared
 * CrowdRenderer through `addActor`. Only the measured counter, sign, menu board and lights are
 * mounted here, so the same actor batching path can be used by desktop and mobile rendering.
 */
export class TeaShop {
  private readonly props = new THREE.Group()
  private readonly clerk = makeStoreClerk()
  private readonly menu: HTMLElement
  private readonly greeting = document.createElement('div')
  private readonly hint = document.createElement('div')
  private readonly select = document.createElement('button')
  private readonly items: HTMLButtonElement[] = []
  private readonly selectLabel = document.createElement('span')
  private readonly wallet = document.createElement('span')
  private selected = 0
  private time = 0
  private nextGreeting = 0
  private sayingUntil = 0
  private waveUntil = 0
  private activeVoice?: AudioBufferSourceNode
  private voiceSerial = 0
  private welcomeBuffer?: Promise<AudioBuffer>

  constructor(
    scene: THREE.Scene,
    private readonly e: Explorer,
    ui: HTMLElement,
    private readonly cart: StoreCart,
    addActor: (root: THREE.Group) => void,
    private readonly blocked: () => boolean,
    private readonly voiceEnabled: () => boolean,
  ) {
    this.props.name = 'tea-shop/props'
    const anchor = shopPoint(TEA_SHOP_ANCHOR.u, TEA_SHOP_ANCHOR.v)
    this.props.position.set(anchor.x, SHOP_Y, anchor.z)
    this.props.rotation.y = SHOP_ROTATION
    scene.add(this.props)
    this.makeProps()

    this.clerk.root.name = 'tea-shop-clerk-eighteen'
    this.clerk.root.userData.brand = '十八茶屋'
    this.clerk.root.userData.counter = {
      width: COUNTER_WIDTH,
      depth: COUNTER_DEPTH,
      top: COUNTER_TOP,
      anchor: { ...TEA_SHOP_ANCHOR },
    }
    // CrowdRenderer owns collection/draw calls. Do not call scene.add on this root.
    addActor(this.clerk.root)
    this.clerk.root.visible = false

    this.menu = document.createElement('section')
    this.menu.className = 'tea-shop-menu'
    this.menu.hidden = true
    this.menu.setAttribute('aria-label', '十八茶屋手搖飲')
    this.menu.setAttribute('aria-live', 'polite')

    const title = document.createElement('strong')
    title.className = 'tea-shop-title'
    title.textContent = '十八茶屋'
    const subtitle = this.wallet
    subtitle.className = 'tea-shop-subtitle'
    subtitle.textContent = '手作台灣茶飲'
    const list = document.createElement('div')
    list.className = 'tea-shop-items'
    DRINK_SKUS.forEach((sku, index) => {
      const product = productAt(index)
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'tea-shop-item'
      button.dataset.teaDrink = String(index + 1)
      button.innerHTML = `<kbd>${index + 1}</kbd><span>${product.name}</span><b>$${product.price}</b>`
      button.addEventListener('pointerdown', event => {
        event.preventDefault()
        event.stopPropagation()
        this.selected = index
        this.purchase(index)
      })
      button.addEventListener('click', event => {
        event.preventDefault()
        event.stopPropagation()
        // Keyboard activation is already handled by click; pointer activation was consumed above.
        if (event.detail === 0) this.purchase(index)
      })
      list.append(button)
      this.items.push(button)
      // Keep sku referenced in the DOM setup so a future GOODS reorder cannot silently change the
      // direct-purchase mapping; the actual API call always uses this immutable SKU list.
      button.dataset.sku = String(sku)
    })

    this.select.type = 'button'
    this.select.className = 'tea-shop-buy'
    this.select.innerHTML = '<kbd>F</kbd>'
    this.select.append(this.selectLabel)
    this.select.addEventListener('pointerdown', event => {
      event.preventDefault()
      event.stopPropagation()
    })
    this.select.addEventListener('click', event => {
      event.preventDefault()
      event.stopPropagation()
      this.purchase(this.selected)
    })

    this.greeting.className = 'tea-shop-greeting'
    this.hint.className = 'tea-shop-hint'
    this.menu.append(title, subtitle, list, this.select, this.greeting, this.hint)
    ui.append(this.menu)
    this.refreshSelection()

    window.addEventListener('keydown', this.onKeyDown, true)
    document.addEventListener('visibilitychange', this.onVisibility)
  }

  private makeProps(): void {
    const counter = new THREE.MeshStandardMaterial({ color: 0x9b6446, roughness: 0.58 })
    const counterTop = new THREE.MeshStandardMaterial({ color: 0xf0dfbd, roughness: 0.52 })
    const trim = new THREE.MeshStandardMaterial({ color: 0x263b39, roughness: 0.42, metalness: 0.06 })
    const gold = new THREE.MeshStandardMaterial({ color: 0xd4a550, roughness: 0.34, metalness: 0.2 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x162a2a, roughness: 0.52 })
    const glow = new THREE.MeshBasicMaterial({ color: 0xffe7a8 })

    // Photo-measured service counter: 1.54 m across, 0.54 m deep, 1.03 m finished worktop.
    box(this.props, 'tea-shop/counter-body', [COUNTER_WIDTH, COUNTER_TOP - 0.08, COUNTER_DEPTH], [0, (COUNTER_TOP - 0.08) / 2, 0], counter)
    box(this.props, 'tea-shop/counter-top', [COUNTER_WIDTH + 0.08, 0.08, COUNTER_DEPTH + 0.1], [0, COUNTER_TOP, 0], counterTop)
    box(this.props, 'tea-shop/counter-front-trim', [COUNTER_WIDTH - 0.12, 0.19, 0.035], [0, 0.29, COUNTER_DEPTH / 2 + 0.018], trim)
    box(this.props, 'tea-shop/counter-gold-line', [COUNTER_WIDTH - 0.18, 0.025, 0.045], [0, 0.52, COUNTER_DEPTH / 2 + 0.04], gold)

    // Small Taiwanese tea-service details remain behind the worktop and do not occupy the aisle.
    cup(this.props, -0.48, -0.06, 0xc58e54)
    cup(this.props, -0.19, -0.06, 0x9daf72)
    cup(this.props, 0.1, -0.06, 0xb87148)
    box(this.props, 'tea-shop/sealer', [0.22, 0.18, 0.25], [0.49, 1.15, -0.02], dark)
    box(this.props, 'tea-shop/sealer-top', [0.24, 0.025, 0.27], [0.49, 1.25, -0.02], gold)

    // Recessed board and menu are parallel to the measured shop fascia; no text mesh intersects the
    // clerk's upper body, and the menu's lower edge stays above the 1.03 m counter top.
    box(this.props, 'tea-shop/sign-back', [1.92, 0.86, 0.1], [0, 2.35, -0.22], dark)
    box(this.props, 'tea-shop/sign-gold-top', [1.72, 0.045, 0.03], [0, 2.71, -0.155], gold)
    const signTexture = menuTexture()
    if (signTexture) {
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.68, 0.66),
        new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.DoubleSide }),
      )
      sign.name = 'tea-shop/menu-board'
      sign.position.set(0, 2.35, -0.155)
      this.props.add(sign)
    } else {
      box(this.props, 'tea-shop/menu-board', [1.68, 0.66, 0.02], [0, 2.35, -0.155], glow)
    }

    // A warm canopy rail plus two short practical lamps sell the real-lit storefront without
    // changing global scene lighting or putting a bright light in the player's eye line.
    box(this.props, 'tea-shop/canopy', [2.22, 0.11, 0.54], [0, 3.04, 0.04], dark)
    box(this.props, 'tea-shop/canopy-light', [1.72, 0.035, 0.06], [0, 2.91, 0.24], glow)
    for (const x of [-0.72, 0.72]) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.047,8,5),glow)
      lamp.name = 'tea-shop/warm-light'
      lamp.position.set(x, 2.82, 0.21)
      this.props.add(lamp)
    }
  }

  private readonly onVisibility = () => {
    if (document.hidden) this.stopVoice()
  }

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.repeat ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      this.menu.hidden ||
      this.blocked() ||
      (event.target as HTMLElement | null)?.closest?.('input,textarea,select,[contenteditable]')
    ) return
    if (event.code === 'KeyF') {
      if (this.canInteract()) {
        event.preventDefault()
        event.stopImmediatePropagation()
        this.purchase(this.selected)
      }
      return
    }
    const index = event.code === 'Digit1' ? 0 : event.code === 'Digit2' ? 1 : event.code === 'Digit3' ? 2 : -1
    if (index >= 0 && this.canInteract()) {
      event.preventDefault()
      event.stopImmediatePropagation()
      this.selected = index
      this.refreshSelection()
      this.purchase(index)
    }
  }

  private stopVoice(): void {
    this.voiceSerial++
    this.activeVoice?.stop()
    this.activeVoice = undefined
  }

  private sayWelcome(): void {
    this.stopVoice()
    this.sayingUntil = this.time + GREETING_LENGTH
    this.waveUntil = this.time + 1.35
    this.greeting.textContent = '店員　歡迎光臨十八茶屋！今天想喝什麼？'
    if (!this.voiceEnabled() || document.hidden) return
    const bus = voiceBus()
    if (!bus) return
    const serial = this.voiceSerial
    const request = this.welcomeBuffer ??= fetch(teaWelcome)
      .then(response => response.arrayBuffer())
      .then(data => bus.context.decodeAudioData(data))
    request.then(buffer => {
      if (serial !== this.voiceSerial || !this.voiceEnabled() || document.hidden || this.time >= this.sayingUntil) return
      const source = bus.context.createBufferSource()
      source.buffer = buffer
      source.connect(bus)
      source.start()
      this.activeVoice = source
      source.onended = () => {
        if (this.activeVoice === source) this.activeVoice = undefined
      }
    }).catch(() => {
      this.welcomeBuffer = undefined
    })
  }

  private canInteract(): boolean {
    return !this.blocked() && !this.menu.hidden && this.e.mode === 'walk' && !this.e.locked && !this.e.airborne && !this.e.seated
  }

  private purchase(index: number): boolean {
    if (!this.canInteract() || index < 0 || index >= DRINK_SKUS.length) return false
    unlockAudio()
    const ok = this.cart.buyDrink(DRINK_SKUS[index])
    if (ok) {
      this.selected = index
      const item = productAt(index)
      this.hint.textContent = `${item.name} 已拿到手上 · $${item.price}`
      this.hint.classList.add('is-ok')
      sfx.blip()
      this.refreshSelection()
      return true
    }
    this.hint.textContent = '錢包餘額不足'
    this.hint.classList.remove('is-ok')
    return false
  }

  private refreshSelection(): void {
    this.wallet.textContent = `錢包 $${this.cart.cash}`
    const product = productAt(this.selected)
    this.selectLabel.textContent = `購買 ${product.name}　$${product.price}`
    this.items.forEach((button, index) => button.classList.toggle('is-selected', index === this.selected))
  }

  private hideMenu(): void {
    if (this.menu.hidden) return
    this.menu.hidden = true
    this.menu.classList.remove('is-greeting')
    this.sayingUntil = 0
    this.waveUntil = 0
    this.greeting.textContent = ''
    this.hint.textContent = ''
    this.hint.classList.remove('is-ok')
  }

  private showMenu(): void {
    if (!this.menu.hidden) return
    this.menu.hidden = false
    this.menu.classList.toggle('is-greeting', this.sayingUntil > this.time)
    this.greeting.hidden = this.time >= this.sayingUntil
    this.hint.hidden = !this.hint.textContent
    this.refreshSelection()
  }

  update(dt: number, active: boolean, paused: boolean): void {
    this.props.visible = Math.hypot(this.e.camera.position.x-this.props.position.x,this.e.camera.position.z-this.props.position.z)<28
    if (!active) {
      this.clerk.root.visible = false
      this.hideMenu()
      this.stopVoice()
      return
    }
    const local = shopLocal(this.e.pos.x, this.e.pos.z)
    const floor = this.e.debugState().floor
    const d = Math.hypot(local.u - TEA_SHOP_ANCHOR.u, local.v - TEA_SHOP_ANCHOR.v)
    const sameFloor = Math.abs(floor - SHOP_Y) < 1.2
    const actorNear = sameFloor && d < ACTOR_DISTANCE
    const can = !paused && this.e.mode === 'walk' && !this.blocked()
    const nearMenu = can && sameFloor && local.v > 2.84 && Math.cos(this.e.yaw - SHOP_ROTATION) > .32 && d < MENU_DISTANCE && !this.e.airborne && !this.e.seated && !this.e.locked

    this.clerk.root.visible = actorNear
    if (this.clerk.root.visible) {
      const clerk = shopPoint(TEA_SHOP_ANCHOR.u, TEA_SHOP_ANCHOR.v - 0.58)
      this.clerk.root.position.set(clerk.x, SHOP_Y + this.clerk.root.userData.profile.groundOffset + 0.012, clerk.z)
      this.clerk.root.rotation.y = SHOP_ROTATION
    }

    if (paused || this.blocked()) {
      this.hideMenu()
      this.stopVoice()
      return
    }
    this.time += Math.max(0, Math.min(0.1, dt))
    if (!nearMenu) {
      this.hideMenu()
    } else {
      if (this.time >= this.nextGreeting) {
        this.sayWelcome()
        this.nextGreeting = this.time + GREETING_GAP
      }
      this.showMenu()
    }

    if (this.clerk.root.visible) {
      const close = d < MENU_DISTANCE
      const pose = this.sayingUntil > this.time
        ? (this.time < this.waveUntil ? 'wave' : 'talk')
        : close ? 'listen' : 'idle'
      const gaze = THREE.MathUtils.clamp(Math.atan2(local.u - TEA_SHOP_ANCHOR.u, local.v - (TEA_SHOP_ANCHOR.v - 0.58)), -0.42, 0.42)
      this.clerk.animate(pose, this.time, 0, 0, gaze, paused ? 0 : dt)
    }
    this.menu.classList.toggle('is-greeting', this.sayingUntil > this.time)
    this.greeting.hidden = this.menu.hidden || this.time >= this.sayingUntil
    this.hint.hidden = this.menu.hidden || !this.hint.textContent
  }
}
