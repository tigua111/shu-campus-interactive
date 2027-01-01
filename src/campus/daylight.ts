import * as THREE from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import daylightUrl from './surfaces/daylight.hdr?url'

/**
 * Poly Haven Sunny Country Road 的原始太陽像素（經 HDRLoader flipY 後的 equirect UV）。
 * 以此和原 world.ts 的 SUN_OFFSET 建立同一個旋轉，讓天空、PBR 環境與直射光方向相符。
 */
const SOURCE_SUN_UV = { u: 0.60009765625, v: 0.84765625 }
const SUN_OFFSET = new THREE.Vector3(-140, 260, 110)

/**
 * 這個值是環境貼圖本身的建議曝光：以 0.8 albedo 的灰白牆為校準基準，
 * 常見側向牆面在 linear 約 0.36–0.55；不觸碰 scene 內的 DirectionalLight / HemisphereLight。
 */
export const DAYLIGHT_ENVIRONMENT_INTENSITY = 0.91

/** 可見天空比 PBR 環境略收斂，避免 ACES 1.04 下雲邊和太陽暈過曝。 */
export const DAYLIGHT_SKY_INTENSITY = 0.8

const TAU = Math.PI * 2
const PI = Math.PI

function equirectDirection(u: number, v: number): THREE.Vector3 {
  const longitude = (u - 0.5) * TAU
  const latitude = (v - 0.5) * PI
  const cosLatitude = Math.cos(latitude)
  return new THREE.Vector3(cosLatitude * Math.cos(longitude), Math.sin(latitude), cosLatitude * Math.sin(longitude)).normalize()
}

function daylightRotation(): THREE.Quaternion {
  const sourceSun = equirectDirection(SOURCE_SUN_UV.u, SOURCE_SUN_UV.v)
  const sun = SUN_OFFSET.clone().normalize()
  const yaw = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    Math.atan2(sun.z, sun.x) - Math.atan2(sourceSun.z, sourceSun.x),
  )
  return new THREE.Quaternion().setFromUnitVectors(sun.applyQuaternion(yaw), sourceSun).multiply(yaw)
}

function rotationMatrix(q: THREE.Quaternion): THREE.Matrix3 {
  return new THREE.Matrix3().setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q))
}

function fogColor(scene: THREE.Scene): THREE.Color {
  return scene.fog instanceof THREE.Fog ? scene.fog.color.clone() : new THREE.Color(0xdfe8ec)
}

function daylightSkyMaterial(texture: THREE.Texture, rotation: THREE.Matrix3, horizon: THREE.Color): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'campus-daylight-sky',
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    toneMapped: true,
    uniforms: {
      daylightMap: { value: texture },
      daylightRotation: { value: rotation },
      daylightHorizon: { value: horizon },
      daylightIntensity: { value: DAYLIGHT_SKY_INTENSITY },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDaylightDirection;
      void main() {
        vDaylightDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D daylightMap;
      uniform mat3 daylightRotation;
      uniform vec3 daylightHorizon;
      uniform float daylightIntensity;
      varying vec3 vDaylightDirection;

      #include <common>

      vec2 daylightEquirectUv(vec3 direction) {
        float u = atan(direction.z, direction.x) / 6.28318530718 + 0.5;
        float v = asin(clamp(direction.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
        return vec2(u, v);
      }

      void main() {
        // Use the world-facing upper hemisphere as the mask.  This prevents the
        // source road/grass from appearing below the campus horizon.
        vec3 direction = normalize(vDaylightDirection);
        vec3 sourceDirection = normalize(daylightRotation * direction);
        vec2 st = daylightEquirectUv(sourceDirection);
        // The source has tall foreground trees on two azimuth ranges. Below
        // their tops sample only the unobstructed cloud banks across the panorama.
        float left = smoothstep(.012,.03,st.x)*(1.-smoothstep(.226,.245,st.x))*(1.-smoothstep(.757,.79,st.y));
        float middle = smoothstep(.272,.302,st.x)*(1.-smoothstep(.684,.709,st.x))*(1.-smoothstep(.817,.844,st.y));
        vec2 cloudUV = vec2(.857+.134*sin(st.x*14.),max(.566,st.y));
        vec3 bank = texture2D(daylightMap,cloudUV).rgb;
        vec3 raw = texture2D(daylightMap,st).rgb;
        vec3 sky = mix(raw,bank,max(left,middle))*daylightIntensity;
        float blue = clamp((sky.b-sky.r)*4.,0.,1.);
        sky *= mix(vec3(1.),vec3(.56,.82,1.14),blue);
        float upperHemisphere = smoothstep(.025,.28,direction.y)*smoothstep(.115,.225,sourceDirection.y);
        gl_FragColor = vec4(mix(daylightHorizon, sky, upperHemisphere), 1.0);

        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

function findOriginalSky(scene: THREE.Scene): THREE.Mesh | undefined {
  let result: THREE.Mesh | undefined
  scene.traverse((object) => {
    if (result || !(object instanceof THREE.Mesh)) return
    const geometry = object.geometry
    if (geometry?.type !== 'SphereGeometry') return
    const radius = (geometry as THREE.SphereGeometry).parameters.radius
    if (Math.abs(radius - 1100) < 0.01) result = object
  })
  return result
}

function followCamera(mesh: THREE.Mesh): void {
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    mesh.position.copy(camera.position)
    mesh.updateMatrixWorld()
    mesh.modelViewMatrix.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld)
  }
}

function createSky(scene: THREE.Scene, material: THREE.ShaderMaterial): { mesh: THREE.Mesh; added: boolean } {
  const original = findOriginalSky(scene)
  if (original) {
    original.name = 'campus-daylight-sky'
    original.material = material
    original.renderOrder = -10
    original.frustumCulled = false
    return { mesh: original, added: false }
  }

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 16), material)
  mesh.name = 'campus-daylight-sky'
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  followCamera(mesh)
  scene.add(mesh)
  return { mesh, added: true }
}

let installation: Promise<void> | null = null

/**
 * Installs the small CC0 daylight HDRI without changing the scene's sun or hemisphere light.
 * The returned promise always resolves: a network/parse/GPU error is reported and the
 * original world.addSky() remains untouched.
 */
export function installDaylight(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void> {
  if (installation) return installation
  installation = installDaylightInternal(renderer, scene).catch((error) => {
    installation = null
    console.warn('[campus/daylight] keeping original sky after HDRI install failure', error)
  })
  return installation
}

async function installDaylightInternal(renderer: THREE.WebGLRenderer, scene: THREE.Scene): Promise<void> {
  let daylightTexture: THREE.Texture | undefined
  let pmremTarget: THREE.WebGLRenderTarget | undefined
  const pmrem = new THREE.PMREMGenerator(renderer)
  const oldEnvironment = scene.environment
  const oldEnvironmentIntensity = scene.environmentIntensity
  const oldEnvironmentRotation = scene.environmentRotation.clone()
  const originalSky = findOriginalSky(scene)
  const originalSkyMaterial = originalSky && !Array.isArray(originalSky.material) ? originalSky.material : undefined
  let createdSky: { mesh: THREE.Mesh; added: boolean } | undefined

  try {
    daylightTexture = await new HDRLoader().setDataType(THREE.HalfFloatType).loadAsync(daylightUrl)
    daylightTexture.mapping = THREE.EquirectangularReflectionMapping
    daylightTexture.colorSpace = THREE.LinearSRGBColorSpace

    // One direct sun casts shadows. Keep its diffuse energy out of the IBL
    // convolution; retain the source HDR sky and its highlight chromaticity.
    const samples = (daylightTexture.image as { data: Uint16Array }).data
    for (let k = 0; k < samples.length; k += 4) {
      const peak = Math.max(samples[k], samples[k + 1], samples[k + 2])
      if (peak <= 0x5000) continue // +32 in half-float
      const scale = 32 / THREE.DataUtils.fromHalfFloat(peak)
      for (let j = k; j < k + 3; j++) samples[j] = THREE.DataUtils.toHalfFloat(THREE.DataUtils.fromHalfFloat(samples[j]) * scale)
    }
    pmrem.compileEquirectangularShader()
    pmremTarget = pmrem.fromEquirectangular(daylightTexture)
    const q = daylightRotation()
    // Keep the diurnal sky: only the convolution is needed for reflections.
    if (originalSkyMaterial?.name==='shu:weather-sky') {
      scene.environment = pmremTarget.texture
      scene.environmentRotation.setFromQuaternion(q.clone().invert())
      daylightTexture.dispose(); pmrem.dispose()
      return
    }
    const r = rotationMatrix(q)
    const material = daylightSkyMaterial(daylightTexture, r, fogColor(scene))

    // Commit only after both HDR decoding and PMREM succeeded.
    createdSky = createSky(scene, material)
    scene.environment = pmremTarget.texture
    scene.environmentIntensity = DAYLIGHT_ENVIRONMENT_INTENSITY
    scene.environmentRotation.setFromQuaternion(q.clone().invert())

    if (originalSkyMaterial && originalSkyMaterial !== material) originalSkyMaterial.dispose()
    pmrem.dispose()
  } catch (error) {
    if (createdSky?.added) {
      scene.remove(createdSky.mesh)
      createdSky.mesh.geometry.dispose()
      const material = createdSky.mesh.material
      if (Array.isArray(material)) material.forEach((item) => item.dispose())
      else material.dispose()
    } else if (createdSky && originalSky && originalSkyMaterial) {
      originalSky.material = originalSkyMaterial
    }
    scene.environment = oldEnvironment
    scene.environmentIntensity = oldEnvironmentIntensity
    scene.environmentRotation.copy(oldEnvironmentRotation)
    pmremTarget?.dispose()
    daylightTexture?.dispose()
    pmrem.dispose()
    throw error
  }
}
