/** Inverse of make-mobile-survey.py. A small temporary array is reused across
 * meshes. No rounding of world positions, texture coordinates or transforms. */
export function restoreColumns(payload: Uint8Array, columns?: [number,number,number][]) {
  if (!columns?.length) return
  let scratch = new Uint8Array(0)
  for (const [offset,size,stride] of columns) {
    if (stride < 1 || size % stride || offset < 0 || offset + size > payload.length) throw Error('Invalid campus buffer')
    if (scratch.length < size) scratch = new Uint8Array(size)
    scratch.set(payload.subarray(offset,offset+size))
    let source = 0
    const end = offset + size
    for (let column = 0; column < stride; column++) {
      let previous = 0
      for (let i=offset+column; i<end; i+=stride) {
        previous = (previous + scratch[source++]) & 255
        payload[i] = previous
      }
    }
  }
}
