import * as THREE from 'three'
import { SHOP_Y, shopLocal } from './shopWalk'

export function underShopRoof({x,y,z}: THREE.Vector3) {
  if (y < SHOP_Y || y > SHOP_Y + 3.3 || x < -150 || x > -109 || z < -21 || z > 14) return false
  const {u,v} = shopLocal(x,z)
  return (u >= 10.1 && u < 22.04 && v >= -12.1 && v < 2.39) ||
    (u >= 3.9 && u < 10.1 && v >= -4.6 && v < -1.6)
}

/** Derive the distribution once from the actual outdoor tree instances. Never
 * scatter relative to the camera: a turn, photo or teleport can't drag the dust. */
export function canopySeeds(scene: THREE.Scene) {
  const coords: number[] = [], phases: number[] = []
  let state = 1977
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  const matrix = new THREE.Matrix4(), base = new THREE.Vector3()
  const cells = new Set<string>()
  scene.traverseVisible(o => {
    if (!(o instanceof THREE.InstancedMesh) || (o.name !== 'tree-trunk' && o.name !== 'palm-trunk')) return
    o.updateWorldMatrix(true, false)
    for (let i = 0; i < o.count && cells.size < 1024; i++) {
      o.getMatrixAt(i, matrix)
      base.set(0, o.name === 'tree-trunk' ? -1.5 : -5, 0).applyMatrix4(matrix).applyMatrix4(o.matrixWorld)
      const key = `${Math.floor(base.x/5)}:${Math.floor(base.z/5)}`
      if (cells.has(key)) continue
      cells.add(key)
      for (let j = 0; j < 10; j++) {
        const angle = random()*Math.PI*2, r = 1.2 + random()*3.3
        coords.push(base.x + r*Math.cos(angle), base.y + .78 + 3.6*random(), base.z + r*Math.sin(angle))
        phases.push(random()*Math.PI*2)
      }
    }
  })
  return {coords, phases}
}

export class SunMotes {
  private readonly uniforms = {
    time: {value: 0}, scale: {value: 1}, lightMatrix: {value: new THREE.Matrix4()},
    sunDepth: {value: null as THREE.DepthTexture | null},
  }
  private readonly points: THREE.Points
  readonly count: number
  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight) {
    const {coords, phases} = canopySeeds(scene)
    this.count = phases.length
    const buffer = new THREE.BufferGeometry()
    buffer.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3))
    buffer.setAttribute('seed', new THREE.Float32BufferAttribute(phases, 1))
    const material = new THREE.ShaderMaterial({
      name: 'Sunlit pollen', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute float seed;
        uniform float time, scale;
        uniform mat4 lightMatrix;
        varying vec3 sunUV;
        varying float weight;
        void main(){
          vec3 p=position;
          if(dot(p-cameraPosition,p-cameraPosition)>400.){
            gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;
          }
          float a=time*(.38+.035*seed)+seed;
          p+=vec3(.56*sin(a)+.22*sin(2.3*a),.28*cos(a*1.65),.32*cos(a*.83));
          vec4 eye=viewMatrix*vec4(p,1.);
          float d=length(eye.xyz);
          weight=smoothstep(.85,2.4,d)*(1.-smoothstep(8.,18.,d))*(.15+.22*pow(.5+.5*sin(a*2.8),2.));
          sunUV=(lightMatrix*vec4(p,1.)).xyz;
          gl_Position=projectionMatrix*eye;
          gl_PointSize=clamp(scale*(.014+.002*seed)/max(1.,d),1.2,4.);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        uniform highp sampler2DShadow sunDepth;
        varying vec3 sunUV;
        varying float weight;
        void main(){
          if(any(greaterThan(abs(sunUV-.5),vec3(.499)))) discard;
          float lit=texture(sunDepth,sunUV);
          vec2 q=gl_PointCoord*2.-1.;
          float falloff=max(0.,1.-dot(q,q));
          gl_FragColor=vec4(1.,.82,.47,weight*lit*falloff*falloff);
          #include <logdepthbuf_fragment>
        }`,
    })
    this.points = new THREE.Points(buffer,material)
    this.points.name = 'canopy-pollen'
    this.points.visible = false
    this.points.raycast = () => {}
    this.points.onBeforeRender = renderer => {
      const u = this.uniforms
      u.sunDepth.value = sun.shadow.map?.depthTexture ?? null
      u.lightMatrix.value.copy(sun.shadow.matrix)
      u.scale.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height
    }
    if (this.count) scene.add(this.points)
  }
  update(dt:number, enabled:boolean) {
    this.points.visible = enabled
    if (enabled) this.uniforms.time.value += Math.min(.08, Math.max(0,dt))
  }
  get active() { return this.points.visible && this.count > 0 }
}
