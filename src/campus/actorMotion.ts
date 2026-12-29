import * as THREE from 'three'

/** Only rasterize moving pieces. The rest of the world uses camera motion from depth.
 * RG stores the correction to the camera-only reprojection, in UV units. */
export class ActorMotion {
  private layer = new THREE.Scene()
  private actors: { source: THREE.Mesh; proxy: THREE.Mesh; last: THREE.Matrix4; valid: boolean }[] = []
  private crowd: THREE.Object3D | undefined
  private batches: { source: THREE.InstancedMesh; proxy: THREE.InstancedMesh; version: number }[] = []
  private processed = 0
  private material = new THREE.ShaderMaterial({
    uniforms: {
      oldVP: { value: new THREE.Matrix4() },
      oldWorld: { value: new THREE.Matrix4() },
      sceneDepth: { value: null as THREE.Texture | null },
      logFar: { value: 1 },
    },
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      uniform mat4 oldVP, oldWorld;
      #ifdef USE_INSTANCING
        attribute mat4 previousPose;
      #endif
      varying vec4 vOld, vStatic;
      void main() {
        vec4 p = vec4(position,1.0);
        #ifdef USE_INSTANCING
          vec4 current = modelMatrix * instanceMatrix * p;
          vOld = oldVP * modelMatrix * previousPose * p;
        #else
          vec4 current = modelMatrix * p;
          vOld = oldVP * oldWorld * p;
        #endif
        vStatic = oldVP * current;
        gl_Position = projectionMatrix * viewMatrix * current;
      }`,
    fragmentShader: /* glsl */ `
      uniform highp sampler2D sceneDepth;
      uniform float logFar;
      varying vec4 vOld, vStatic;
      void main(){
        float z = exp2(texelFetch(sceneDepth,ivec2(gl_FragCoord.xy),0).r * logFar) - 1.;
        if(abs(z - 1./gl_FragCoord.w) > max(.002,z*.0001) || min(vOld.w,vStatic.w)<.05) discard;
        gl_FragColor = vec4(.5*(vOld.xy/vOld.w-vStatic.xy/vStatic.w),0.,1.);
      }`,
  })
  constructor(private readonly scene: THREE.Scene) {
    for (const name of ['gate-guard', 'tunnel-projector', 'yanlun-protest', 'SE-lift', 'adm-audi']) {
      scene.getObjectByName('obj:' + name)?.traverse((source) => {
        if (!(source instanceof THREE.Mesh) || source instanceof THREE.InstancedMesh || source.material.transparent) return
        const proxy = new THREE.Mesh(source.geometry, this.material)
        proxy.matrixAutoUpdate = false
        const last = new THREE.Matrix4()
        proxy.onBeforeRender = () => {
          this.material.uniforms.oldWorld.value.copy(last)
          this.material.uniformsNeedUpdate = true
        }
        this.layer.add(proxy)
        this.actors.push({ source, proxy, last, valid: false })
      })
    }
  }
  draw(
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    depth: THREE.Texture,
    vp: THREE.Matrix4,
    valid: boolean,
    target: THREE.WebGLRenderTarget,
  ) {
    this.crowd ??= this.scene.getObjectByName('campus-pedestrians')
    const crowd = this.crowd
    while (crowd && this.processed < crowd.children.length) {
      const source = crowd.children[this.processed++]
      if (!(source instanceof THREE.InstancedMesh) || !source.geometry.hasAttribute('previousPose')) continue
      const proxy = new THREE.InstancedMesh(source.geometry, this.material, 0)
      proxy.instanceMatrix = source.instanceMatrix
      proxy.frustumCulled = false
      proxy.matrixAutoUpdate = false
      this.layer.add(proxy)
      this.batches.push({ source, proxy, version: -1 })
    }
    let active = false
    for (const batch of this.batches) {
      const { source, proxy } = batch
      proxy.visible = valid && !!crowd?.visible && source.visible && source.instanceMatrix.version === batch.version + 1
      batch.version = source.instanceMatrix.version
      if (!proxy.visible) continue
      proxy.count = source.count
      proxy.matrix.copy(source.matrixWorld)
      active = true
    }
    for (const a of this.actors) {
      const { source, proxy } = a
      a.last.copy(proxy.matrix)
      proxy.matrix.copy(source.matrixWorld)
      proxy.matrixWorldNeedsUpdate = true
      proxy.visible = valid && a.valid && source.visible && !a.last.equals(proxy.matrix)
      a.valid = source.visible
      if (proxy.visible) {
        for (let o = source.parent; o; o = o.parent) if (!o.visible) proxy.visible = false
        if (proxy.visible) active = true
      }
    }
    if (!active) return false
    const u = this.material.uniforms
    u.oldVP.value.copy(vp)
    u.sceneDepth.value = depth
    u.logFar.value = Math.log2(camera.far + 1)
    renderer.setRenderTarget(target)
    renderer.render(this.layer, camera)
    return true
  }
}
