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

type Part = [type: string, data: number[]]

const IHDR: Part = ['IHDR', [0, 0, 0, 2, 0, 0, 0, 2, 4, 3, 0, 0, 0]]
const PLTE: Part = ['PLTE', [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]]
const TRNS: Part = ['tRNS', [0]]
const IDAT: Part = ['IDAT', [1, 2, 3, 4]]
const IEND: Part = ['IEND', []]

function chunk([type, data]: Part): Uint8Array {
  const body = new Uint8Array([...[...type].map((c) => c.charCodeAt(0)), ...data])
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  out.set(body, 4)
  view.setUint32(8 + data.length, crc32(body))
  return out
}

/** A PNG from the given chunks; by default those of an archive tile (4-bit palette, 5 entries). */
function png(parts: Part[] = [IHDR, PLTE, TRNS, IDAT, IEND]): Uint8Array {
  const chunks = [new Uint8Array(SIGNATURE), ...parts.map(chunk)]
  const out = new Uint8Array(chunks.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of chunks) {
    out.set(p, o)
    o += p.length
  }
  return out
}

const classPng = (plte: number[] = PLTE[1]) => png([IHDR, ['PLTE', plte], TRNS, IDAT, IEND])

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16))
const recolour = (bytes: Uint8Array, colours?: Risc) =>
  new Uint8Array(recolourClassTile(bytes.slice().buffer, colours))
const dataOf = (bytes: Uint8Array, type: string) => [
  ...(chunksOf(bytes).find((c) => c.type === type)?.data ?? []),
]

async function fixtureTile(): Promise<ArrayBuffer> {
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
  if (!tile) throw new Error('fixture tile is missing')
  return tile.data
}

const OTHER: Risc = { 30: '#010203', 35: '#040506', 40: '#070809', 45: '#0A0B0C' }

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
    expect(dataOf(recolour(classPng()), 'PLTE')).toEqual([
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
    expect(dataOf(recolour(classPng()), 'tRNS')).toEqual([0])
  })

  it('follows the token values it is given', () => {
    expect(dataOf(recolour(classPng(), OTHER), 'PLTE')).toEqual([
      0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ])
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
    const bytes = classPng()
    const copy = bytes.slice()
    recolour(bytes)
    expect(bytes).toEqual(copy)
  })

  it('passes the empty buffer of a tile without data through', () => {
    expect(recolourClassTile(new ArrayBuffer(0)).byteLength).toBe(0)
  })

  it('throws on bytes that are not a class PNG', () => {
    expect(() => recolourClassTile(new ArrayBuffer(16))).toThrow(/PNG/)
    expect(() => recolour(png([IHDR, TRNS, IDAT, IEND]))).toThrow(/PLTE/)
  })

  it('recolours a real fixture tile with other colours: PLTE and tRNS change', async () => {
    const tile = new Uint8Array(await fixtureTile())
    const after = recolour(tile, OTHER)
    expect(dataOf(tile, 'PLTE')).not.toEqual(dataOf(after, 'PLTE'))
    expect(dataOf(after, 'PLTE')).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(dataOf(after, 'tRNS')).toEqual([0])
    expect(chunksOf(after).map((c) => c.type)).toEqual(chunksOf(tile).map((c) => c.type))
  })

  it('recolours a tile of the committed fixture archive with the token colours', async () => {
    const after = recolour(new Uint8Array(await fixtureTile()))
    expect(dataOf(after, 'PLTE').slice(3)).toEqual(
      [risc[30], risc[35], risc[40], risc[45]].flatMap(rgb),
    )
  })
})

describe('recolourClassTile tRNS', () => {
  it('throws when the tile has no tRNS, which would paint index 0 opaque', () => {
    expect(() => recolour(png([IHDR, PLTE, IDAT, IEND]))).toThrow(/no tRNS/)
    expect(() => recolour(png([IHDR, PLTE, ['tRNS', []], IDAT, IEND]))).toThrow(/no tRNS/)
  })

  it('makes index 0 transparent and the rest opaque whatever the tRNS holds', () => {
    for (const [trns, expected] of [
      [[255], [0]],
      [
        [7, 7, 7],
        [0, 255, 255],
      ],
    ] as const) {
      const out = recolour(png([IHDR, PLTE, ['tRNS', [...trns]], IDAT, IEND]))
      expect(dataOf(out, 'tRNS')).toEqual([...expected])
    }
  })
})

describe('recolourClassTile PNG validation', () => {
  it('throws unless the first chunk is IHDR', () => {
    expect(() => recolour(png([PLTE, IHDR, TRNS, IDAT, IEND]))).toThrow(/IHDR/)
  })

  it('throws unless the image is a 4-bit palette image', () => {
    const header = (depth: number, colour: number): Part => [
      'IHDR',
      [0, 0, 0, 2, 0, 0, 0, 2, depth, colour, 0, 0, 0],
    ]
    expect(() => recolour(png([header(8, 3), PLTE, TRNS, IDAT, IEND]))).toThrow(/4-bit/)
    expect(() => recolour(png([header(4, 6), PLTE, TRNS, IDAT, IEND]))).toThrow(/4-bit/)
  })

  it('throws when PLTE comes after IDAT or appears twice', () => {
    expect(() => recolour(png([IHDR, TRNS, IDAT, PLTE, IEND]))).toThrow(/before IDAT/)
    expect(() => recolour(png([IHDR, PLTE, PLTE, TRNS, IDAT, IEND]))).toThrow(/more than one PLTE/)
  })

  it('throws when IEND is missing, not last, or followed by bytes', () => {
    expect(() => recolour(png([IHDR, PLTE, TRNS, IDAT]))).toThrow(/IEND/)
    expect(() => recolour(png([IHDR, PLTE, TRNS, IEND, IDAT]))).toThrow(/IEND/)
    expect(() => recolour(new Uint8Array([...png(), 0, 0, 0, 0]))).toThrow(/IEND/)
  })

  it('throws on a truncated tail', () => {
    const whole = png()
    for (const cut of [1, 5, 12, 20]) {
      expect(() => recolour(whole.slice(0, whole.length - cut))).toThrow(/truncated|IEND/i)
    }
    // Ends inside the header of a further chunk.
    expect(() => recolour(whole.slice(0, whole.length - 12 + 6))).toThrow(/truncated/i)
  })

  it('throws when PLTE is not exactly 5 entries', () => {
    expect(() => recolour(classPng([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]))).toThrow(/5 entries/)
    expect(() => recolour(classPng([...PLTE[1], 13, 14, 15]))).toThrow(/5 entries/)
  })
})
