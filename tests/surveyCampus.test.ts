import { describe, it, expect } from 'vitest'
import { replacements } from '../src/campus/surveyCampus'
// @ts-ignore Node is used only in Vitest, not in the browser build.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is used only in Vitest, not in the browser build.
import { gunzipSync } from 'node:zlib'

describe('校園套合包', () => {
  it('保留舊校門、互動電梯與校外街廓，校舍不重複替換', () => {
    const ids = Object.values(replacements).flatMap(r => r.buildings)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ['J','W','M','OM']) expect(ids).not.toContain(id)
    const objects = Object.values(replacements).flatMap(r => r.objects)
    for (const id of ['gate','gate-guard','tunnel','tunnel-projector','SE-lift','adm-audi']) expect(objects).not.toContain(id)
  })
  for (const key of Object.keys(replacements)) it(`資料完整：${key}`, () => {
    const data = new Uint8Array(gunzipSync(readFileSync(`public/campus/${key}.bin`)))
    const n = new DataView(data.buffer).getUint32(0,true)
    const pack = JSON.parse(new TextDecoder().decode(data.subarray(4,n+4)))
    const start = 4+n
    expect(pack.pieces.length).toBeGreaterThan(0)
    if (key === 'west') {
      const zones = new Set(pack.pieces.map((piece: { k: string }) => piece.k))
      for (const id of ['zone_b', 'zone_c', 'ground0', 'p_shops2', 'i_food2', 'p_plaza3', 'i_food', 'p_library', 'i_library', 'p_tower']) {
        expect(zones.has(id), `西區模型缺少 ${id}`).toBe(true)
      }
    }
    for (const p of pack.pieces) {
      const count = p.p[1]/12
      expect(p.w.length).toBe(16)
      expect(p.w.every(Number.isFinite)).toBe(true)
      const [i,bytes] = p.i
      const idx = count>65535 ? new Uint32Array(data.buffer,start+i,bytes/4) : new Uint16Array(data.buffer,start+i,bytes/2)
      expect(idx.every(v => v < count)).toBe(true)
      expect(idx.length/3 * (p.inst ? p.inst[1]/64 : 1)).toBe(p.tris)
      if (p.ic) expect(p.ic[1]).toBe(p.inst[1]/64*3)
      if (p.u) {
        const [offset,length] = pack.images[p.m.tex]
        expect(start+offset+length).toBeLessThanOrEqual(data.byteLength)
        expect(new TextDecoder().decode(data.subarray(start+offset+8,start+offset+12))).toBe('WEBP')
      }
    }
  })
})
