import * as THREE from 'three'

function radicalInverse(n: number, base: number) {
  let value = 0
  for (let f = 1 / base; n > 0; f /= base) {
    value += (n % base) * f
    n = Math.floor(n / base)
  }
  return value
}
// Zero-mean cycle. A cut starts on the actual pixel centre, not a jittered projection.
const offsets = Array.from({ length: 8 }, (_, i) => new THREE.Vector2(radicalInverse(i + 1, 2), radicalInverse(i + 1, 3)))
const mean = offsets.reduce((p, q) => p.add(q), new THREE.Vector2()).divideScalar(offsets.length)
export const jitterCycle = offsets.map((o) => o.sub(mean))

export class FrameHistory {
  private lastPosition = new THREE.Vector3()
  private lastRotation = new THREE.Quaternion()
  private fov = 0
  private mode = ''
  frames = 0
  reset() {
    this.frames = 0
  }
  advance(camera: THREE.PerspectiveCamera, mode: string, dt: number) {
    if (
      this.mode !== mode ||
      dt > 0.22 ||
      dt <= 0 ||
      Math.abs(camera.fov - this.fov) > 5 ||
      this.lastPosition.distanceToSquared(camera.position) > 16 ||
      Math.abs(this.lastRotation.dot(camera.quaternion)) < 0.982
    )
      this.reset()
    this.lastPosition.copy(camera.position)
    this.lastRotation.copy(camera.quaternion)
    this.fov = camera.fov
    this.mode = mode
    return this.frames++ > 0
  }
}

/** Fixed resolutions are honoured on desktop. On memory-constrained phones
 * keep the UI at display resolution, but cap the offscreen working set. */
export function workingScale(w: number, h: number, coarse: boolean) {
  return Math.min(1, Math.sqrt((coarse ? 2304000 : 8500000) / Math.max(1, w * h)))
}
