import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { SplitRenderPass } from './depthSplit'

/**
 * 電影感自動導覽的後製濾鏡：在色調映射與 sRGB 轉換之後（顯示色域）調色。
 * - S 曲線對比、略降飽和；暗部偏青、亮部偏暖（節制的 teal & orange）
 * - 黑位微抬、高光略壓（底片質感）
 * - 暗角、邊緣輕微色差、每幀變化的細顆粒（1 個 CSS 像素大小，不受螢幕倍率影響）
 * 只在導覽中使用；一般步行／俯瞰仍直接 renderer.render()，不多花 GPU。
 */
const FilmGradeShader = {
  name: 'FilmGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uStrength: { value: 1 },
    uGrain: { value: 0.045 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime;
    uniform float uStrength;
    uniform float uGrain;
    varying vec2 vUv;
    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }
    void main() {
      vec2 d = vUv - 0.5;
      vec2 da = d * vec2(uRes.x / uRes.y, 1.0);
      float r = length(da);
      // 邊緣輕微色差
      vec2 ca = d * (0.0018 + 0.0045 * r * r);
      vec3 src = texture2D(tDiffuse, vUv).rgb;
      vec3 col = vec3(texture2D(tDiffuse, vUv - ca).r, src.g, texture2D(tDiffuse, vUv + ca).b);
      // S 曲線對比與略降飽和
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.30);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, 0.88);
      // 冷暖分離：暗部偏青、亮部偏暖
      col += vec3(-0.014, 0.008, 0.032) * (1.0 - smoothstep(0.0, 0.55, l));
      col += vec3(0.050, 0.020, -0.034) * smoothstep(0.45, 1.0, l);
      // 底片：黑位微抬、高光略壓
      col = col * 0.952 + 0.016;
      // 暗角
      col *= mix(0.60, 1.0, smoothstep(1.12, 0.32, r));
      // 細顆粒（暗部較明顯）
      float n = hash(floor(vUv * uRes) + fract(uTime * 7.31) * 97.0) - 0.5;
      col += n * uGrain * (1.0 - 0.6 * l);
      gl_FragColor = vec4(mix(src, clamp(col, 0.0, 1.0), uStrength), 1.0);
    }`,
}

export class FilmGrade {
  private readonly composer: EffectComposer
  private readonly grade: ShaderPass
  private msaa: number
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, msaa: number) {
    this.msaa = msaa
    const size = renderer.getSize(new THREE.Vector2())
    const pr = renderer.getPixelRatio()
    const rt = new THREE.WebGLRenderTarget(Math.max(1, size.x * pr), Math.max(1, size.y * pr), { type: THREE.HalfFloatType, samples: msaa })
    this.composer = new EffectComposer(renderer, rt)
    // 深度分段繪製（見 depthSplit.ts）
    this.composer.addPass(new SplitRenderPass(scene, camera))
    this.composer.addPass(new OutputPass())
    this.grade = new ShaderPass(FilmGradeShader)
    this.composer.addPass(this.grade)
    this.setSize(size.x, size.y, pr)
  }
  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio)
    this.composer.setSize(w, h)
    this.grade.uniforms.uRes.value.set(w, h)
  }
  /** 改變多重取樣數（釋放緩衝，下一次算圖時依新設定重建） */
  setSamples(n: number): void {
    if (n === this.msaa) return
    this.msaa = n
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      rt.samples = n
      rt.dispose()
    }
  }
  render(time: number, strength: number): void {
    this.grade.uniforms.uTime.value = time
    this.grade.uniforms.uStrength.value = strength
    this.composer.render()
  }
  dispose(): void {
    this.composer.renderTarget1.dispose()
    this.composer.renderTarget2.dispose()
    this.composer.dispose()
  }
}
