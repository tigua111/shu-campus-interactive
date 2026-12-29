import * as THREE from 'three'
import { groundHeight } from './data'
import type { PlazaCtx } from './audPlaza'

const CJK = '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif'

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** 依寬度自動縮放字級的單行／多行文字 */
function fitText(g: CanvasRenderingContext2D, lines: string[], cx: number, cy: number, maxW: number, maxH: number, weight = 900): void {
  let size = Math.floor(maxH / lines.length / 1.18)
  g.font = `${weight} ${size}px ${CJK}`
  const widest = Math.max(...lines.map(l => g.measureText(l).width))
  if (widest > maxW) size = Math.floor((size * maxW) / widest)
  g.font = `${weight} ${size}px ${CJK}`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const lh = size * 1.18
  lines.forEach((l, i) => g.fillText(l, cx, cy + (i - (lines.length - 1) / 2) * lh))
}

/**
 * 舍我樓一樓穿堂南牆（z=-33，面朝北）東段：兩部不鏽鋼電梯、叫車按鈕、樓層顯示與標示。
 * 純外觀模型，沒有互動。
 */
export function addLift(ctx: PlazaCtx): void {
  ctx.capture('obj:SE-lift', '舍我樓一樓電梯', () => {
    const Z = -33.0
    const y = groundHeight(13.55, -33.6)
    const g = new THREE.Group()
    const steel = new THREE.MeshPhongMaterial({ color: 0xb7bcc2, specular: 0xdddddd, shininess: 60 })
    const frame = new THREE.MeshPhongMaterial({ color: 0x8e9399, specular: 0xaaaaaa, shininess: 40 })
    for (const x of [12.75, 14.35]) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.36, 2.52, 0.06), frame)
      fr.position.set(x, 1.26, Z - 0.03)
      g.add(fr)
      for (const sx of [-1, 1]) {
        const d = new THREE.Mesh(new THREE.BoxGeometry(0.575, 2.2, 0.03), steel)
        d.position.set(x + sx * 0.29, 1.12, Z - 0.075)
        g.add(d)
      }
      // 樓層顯示（紅色數字）
      const tex = canvasTexture(128, 48, x2 => {
        x2.fillStyle = '#0d0e10'
        x2.fillRect(0, 0, 128, 48)
        x2.fillStyle = '#ff3b2f'
        x2.font = 'bold 36px Arial, sans-serif'
        x2.textAlign = 'center'
        x2.textBaseline = 'middle'
        x2.fillText('▲ 1', 64, 26)
      })
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }))
      disp.position.set(x, 2.68, Z - 0.065)
      disp.rotation.y = Math.PI
      g.add(disp)
    }
    // 叫車按鈕
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.025), frame)
    panel.position.set(13.55, 1.15, Z - 0.07)
    g.add(panel)
    for (const dy of [0.06, -0.06]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.02, 12), new THREE.MeshLambertMaterial({ color: 0xd8d8d8 }))
      b.rotation.x = Math.PI / 2
      b.position.set(13.55, 1.15 + dy, Z - 0.09)
      g.add(b)
    }
    const signTex = canvasTexture(512, 96, x2 => {
      x2.fillStyle = '#2f3438'
      x2.fillRect(0, 0, 512, 96)
      x2.fillStyle = '#f4f1ea'
      fitText(x2, ['電梯　ELEVATOR'], 256, 50, 460, 70, 700)
    })
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.26), new THREE.MeshLambertMaterial({ map: signTex }))
    sign.position.set(13.55, 3.05, Z - 0.05)
    sign.rotation.y = Math.PI
    g.add(sign)
    // 門前深色地墊
    const mat = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.2),
      new THREE.MeshLambertMaterial({ color: 0x3a3634, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    )
    mat.rotation.x = -Math.PI / 2
    mat.position.set(13.55, 0.02, Z - 0.75)
    g.add(mat)
    // 穿堂地磚比地面高 0.14 m
    g.position.y = y + 0.14
    ctx.scene.add(g)
  })
}
