import { readFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
import { risc } from '@ubac/design-tokens'
import { PMTiles, type Source } from 'pmtiles'
import { describe, expect, it } from 'vitest'
import { crc32 as ownCrc32, type Risc, recolourClassTile } from './palette'

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

interface Chunk {
  type: string
  data: Uint8Array
  crc: number
}

function chunksOf(bytes: Uint8Array): Chunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const chunks: Chunk[] = []
  for (let o = 8; o < bytes.length; ) {
    const length = view.getUint32(o)
    chunks.push({
      type: String.fromCharCode(...bytes.subarray(o + 4, o + 8)),
      data: bytes.subarray(o + 8, o + 8 + length),
      crc: view.getUint32(o + 8 + length),
    })
    o += 12 + length
  }
  return chunks
}

/** A PNG with the chunks of an archive tile: IHDR, PLTE (5 entries), tRNS (1), IDAT, IEND. */
function classPng(plte: number[] = [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]): Uint8Array {
  const chunk = (type: string, data: number[]) => {
    const body = new Uint8Array([...[...type].map((c) => c.charCodeAt(0)), ...data])
    const out = new Uint8Array(12 + data.length)
    const view = new DataView(out.buffer)
    view.setUint32(0, data.length)
    out.set(body, 4)
    view.setUint32(8 + data.length, crc32(body))
    return out
  }
  const parts = [
    new Uint8Array(SIGNATURE),
    chunk('IHDR', [0, 0, 0, 2, 0, 0, 0, 2, 8, 3, 0, 0, 0]),
    chunk('PLTE', plte),
    chunk('tRNS', [0]),
    chunk('IDAT', [1, 2, 3, 4]),
    chunk('IEND', []),
  ]
  const png = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    png.set(p, o)
    o += p.length
  }
  return png
}

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const recolour = (png: Uint8Array, colours?: Risc) =>
  new Uint8Array(recolourClassTile(png.slice().buffer, colours))

describe('crc32', () => {
  it('matches the reference CRC32 on known inputs', () => {
    const text = new TextEncoder().encode('123456789')
    expect(ownCrc32(text)).toBe(0xcbf43926)
    for (const size of [0, 1, 17, 4096]) {
      const bytes = Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) & 0xff)
      expect(ownCrc32(bytes)).toBe(crc32(bytes))
    }
  })
})

describe('recolourClassTile', () => {
  it('gives classes 1 to 4 the risc token colours', () => {
    const plte = chunksOf(recolour(classPng())).find((c) => c.type === 'PLTE')
    expect([...(plte?.data ?? [])]).toEqual([
      0,
      0,
      0,
      ...rgb(risc[30]),
      ...rgb(risc[35]),
      ...rgb(risc[40]),
      ...rgb(risc[45]),
    ])
  })

  it('keeps index 0 fully transparent and the other classes opaque', () => {
    const trns = chunksOf(recolour(classPng())).find((c) => c.type === 'tRNS')
    expect([...(trns?.data ?? [])]).toEqual([0])
  })

  it('follows the token values it is given', () => {
    const other = { 30: '#010203', 35: '#040506', 40: '#070809', 45: '#0A0B0C' }
    const plte = chunksOf(recolour(classPng(), other)).find((c) => c.type === 'PLTE')
    expect([...(plte?.data ?? [])]).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  it('writes a valid CRC on every chunk and leaves the other bytes alone', () => {
    const before = classPng()
    const after = recolour(before)
    expect(after.length).toBe(before.length)
    const [b, a] = [chunksOf(before), chunksOf(after)]
    for (const [i, chunk] of a.entries()) {
      const body = new Uint8Array([...[...chunk.type].map((c) => c.charCodeAt(0)), ...chunk.data])
      expect(chunk.crc).toBe(crc32(body))
      if (chunk.type !== 'PLTE') expect(chunk).toEqual(b[i])
    }
  })

  it('does not change the input', () => {
    const png = classPng()
    const copy = png.slice()
    recolour(png)
    expect(png).toEqual(copy)
  })

  it('passes the empty buffer of a tile without data through', () => {
    expect(recolourClassTile(new ArrayBuffer(0)).byteLength).toBe(0)
  })

  it('throws on bytes that are not a class PNG', () => {
    expect(() => recolourClassTile(new ArrayBuffer(16))).toThrow(/PNG/)
    const noPalette = classPng().slice(0, 33)
    expect(() => recolourClassTile(noPalette.buffer)).toThrow(/PLTE/)
  })

  it('recolours a tile of the committed fixture archive', async () => {
    const file = readFileSync(
      new URL('../../../../apps/web/e2e/fixtures/slope/slope-6-32-23.pmtiles', import.meta.url),
    )
    const source: Source = {
      getKey: () => 'fixture',
      getBytes: async (offset, length) => ({
        data: file.buffer.slice(file.byteOffset + offset, file.byteOffset + offset + length),
      }),
    }
    const tile = await new PMTiles(source).getZxy(13, 4110, 3021)
    const plte = chunksOf(new Uint8Array(recolourClassTile(tile?.data ?? new ArrayBuffer(0)))).find(
      (c) => c.type === 'PLTE',
    )
    expect([...(plte?.data.subarray(3) ?? [])]).toEqual(
      [risc[30], risc[35], risc[40], risc[45]].flatMap(rgb),
    )
  })
})
