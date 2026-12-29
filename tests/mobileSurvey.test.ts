import { restoreColumns } from '../src/campus/mobileGeometry'
import { describe, expect, it } from 'vitest'
// @ts-ignore Node is used only in Vitest, not in the browser build.
import { readFileSync } from 'node:fs'
// @ts-ignore Node is used only in Vitest, not in the browser build.
import { gunzipSync } from 'node:zlib'

type Span = [number, number]
type Pack = { columns?: [number,number,number][]; pieces: unknown[]; images: Record<string, Span> }

const names = ['audway', 'court', 'east', 'west']
const text = new TextDecoder()

function unpack(name: string, mobile: boolean): { compressed: Uint8Array; raw: Uint8Array; pack: Pack; start: number } {
  const path = `public/campus/${mobile ? 'mobile/' : ''}${name}.bin`
  const compressed = new Uint8Array(readFileSync(path))
  const raw = new Uint8Array(gunzipSync(compressed))
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
  const headerSize = view.getUint32(0, true)
  const start = 4 + headerSize
  const pack = JSON.parse(text.decode(raw.subarray(4, start))) as Pack
  restoreColumns(raw.subarray(start),pack.columns)
  return { compressed, raw, pack, start }
}

function fourCC(data: Uint8Array, offset: number): string {
  return String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3])
}

function webpSize(data: Uint8Array): [number, number] {
  expect(fourCC(data, 0)).toBe('RIFF')
  expect(fourCC(data, 8)).toBe('WEBP')
  let offset = 12
  while (offset + 8 <= data.length) {
    const kind = fourCC(data, offset)
    const size = new DataView(data.buffer, data.byteOffset + offset + 4, 4).getUint32(0, true)
    const payload = offset + 8
    if (kind === 'VP8X' && payload + 10 <= data.length) {
      const width = 1 + (data[payload + 4] | (data[payload + 5] << 8) | (data[payload + 6] << 16))
      const height = 1 + (data[payload + 7] | (data[payload + 8] << 8) | (data[payload + 9] << 16))
      return [width, height]
    }
    if (kind === 'VP8 ' && payload + 10 <= data.length) {
      for (let i = payload; i + 10 <= data.length && i < payload + 32; i++) {
        if (data[i] === 0x9d && data[i + 1] === 0x01 && data[i + 2] === 0x2a)
          return [data[i + 3] | (data[i + 4] << 8), data[i + 5] | (data[i + 6] << 8)]
      }
    }
    if (kind === 'VP8L' && payload + 5 <= data.length && data[payload] === 0x2f) {
      const bits = data[payload + 1] | (data[payload + 2] << 8) | (data[payload + 3] << 16) | (data[payload + 4] << 24)
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1]
    }
    offset += 8 + size + (size & 1)
  }
  throw new Error('unrecognised WebP dimensions')
}

describe('手機校園套合包', () => {
  it('四個載入區塊都有獨立手機包，且總傳輸量下降', () => {
    let desktopBytes = 0
    let mobileBytes = 0
    for (const name of names) {
      const desktop = unpack(name, false)
      const mobile = unpack(name, true)
      desktopBytes += desktop.compressed.byteLength
      mobileBytes += mobile.compressed.byteLength
      expect(mobile.compressed.byteLength, `${name} mobile pack should be smaller`).toBeLessThan(desktop.compressed.byteLength)
      expect(mobile.start % 4).toBe(0)
      expect(mobile.pack.pieces.length).toBe(desktop.pack.pieces.length)
      const geometry = (p: typeof mobile, index: number) => {
        const o = { ...(p.pack.pieces[index] as Record<string, Span | null>) }
        const buffers: Uint8Array[] = []
        for (const field of ['p','n','i','u','c','inst','ic']) {
          const span = o[field]
          if (!span) continue
          const [start, size] = span
          if (p === mobile) expect(start % 4).toBe(0)
          expect(p.start + start + size).toBeLessThanOrEqual(p.raw.length)
          buffers.push(p.raw.subarray(p.start+start,p.start+start+size))
          o[field] = [0,size]
        }
        return { o, buffers }
      }
      for (let i=0; i<desktop.pack.pieces.length; i++) {
        const a=geometry(mobile,i), b=geometry(desktop,i)
        expect(a.o).toEqual(b.o)
        expect(a.buffers.every((buf,j) => buf.every((v,k) => v === b.buffers[j][k]))).toBe(true)
      }
      expect(Object.keys(mobile.pack.images).sort()).toEqual(Object.keys(desktop.pack.images).sort())
    }
    expect(mobileBytes).toBeLessThan(desktopBytes)
  })

  for (const name of names) {
    it(`${name} 的模型索引完整、手機貼圖最長邊不超過 512`, () => {
      const desktop = unpack(name, false)
      const mobile = unpack(name, true)
      for (const [key, span] of Object.entries(mobile.pack.images)) {
        const [offset, length] = span
        expect(offset).toBeGreaterThanOrEqual(0)
        expect(offset + length).toBeLessThanOrEqual(mobile.raw.byteLength - mobile.start)
        const image = mobile.raw.subarray(mobile.start + offset, mobile.start + offset + length)
        const [width, height] = webpSize(image)
        expect(Math.max(width, height), `${name}/${key}`).toBeLessThanOrEqual(512)
        expect(image.byteLength).toBeGreaterThan(0)
      }
      expect(mobile.pack.pieces.length).toBeGreaterThan(0)
      expect(mobile.raw.byteLength).toBeGreaterThan(0)
      expect(desktop.raw.byteLength).toBeGreaterThan(0)
    })
  }
})
