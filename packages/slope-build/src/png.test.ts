import { crc32, deflateSync } from 'node:zlib'
import { slopeColor } from '@ubac/map-engine/slope'
import { describe, expect, it } from 'vitest'
// Relative: slope-build does not depend on the tokens or on the client palette module, but the
// test below must see both to prove they agree with what the build writes.
import { risc } from '../../design-tokens/src/index'
import { recolourClassTile } from '../../map-engine/src/slope/palette'
import { encodePng, readClassPng, readRgbaPng, writeClassPng } from './png'

/** A deterministic mix of the five classes, with runs, so deflate has something to do. */
function pattern(width: number, height: number): Uint8Array {
  const out = new Uint8Array(width * height)
  for (let i = 0; i < out.length; i++) out[i] = Math.floor(i / 7 + (i % width) / 3) % 5
  return out
}

const u32 = (n: number) => Buffer.from([n >>> 24, n >>> 16, n >>> 8, n].map((b) => b & 0xff))
function chunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  return Buffer.concat([u32(data.length), body, u32(crc32(body))])
}
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** The PNG filter `filter` applied to `rows`, as another encoder could have written it. */
function filterRows(
  rows: Uint8Array,
  rowBytes: number,
  height: number,
  bpp: number,
  filter: number,
) {
  const out = new Uint8Array((rowBytes + 1) * height)
  const at = (y: number, i: number) => (y < 0 || i < 0 ? 0 : (rows[y * rowBytes + i] as number))
  for (let y = 0; y < height; y++) {
    out[y * (rowBytes + 1)] = filter
    for (let i = 0; i < rowBytes; i++) {
      const left = at(y, i - bpp)
      const up = at(y - 1, i)
      const upLeft = at(y - 1, i - bpp)
      const p = left + up - upLeft
      const pa = Math.abs(p - left)
      const pb = Math.abs(p - up)
      const pc = Math.abs(p - upLeft)
      const paeth = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
      const predictor = [0, left, up, (left + up) >> 1, paeth][filter] as number
      out[y * (rowBytes + 1) + 1 + i] = (at(y, i) - predictor) & 0xff
    }
  }
  return out
}

function png(width: number, height: number, depth: number, colour: number, idat: Uint8Array) {
  const header = Buffer.concat([u32(width), u32(height), Buffer.from([depth, colour, 0, 0, 0])])
  return new Uint8Array(
    Buffer.concat([
      SIGNATURE,
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(idat)),
      chunk('IEND', new Uint8Array()),
    ]),
  )
}

describe('class PNG', () => {
  it('round-trips a 512 px tile', () => {
    const indices = pattern(512, 512)
    const back = readClassPng(writeClassPng(indices, 512, 512))
    expect(back.width).toBe(512)
    expect(back.height).toBe(512)
    expect(back.indices).toEqual(indices)
  })

  it('round-trips odd widths, where the last byte of a row holds one pixel', () => {
    const indices = pattern(7, 5)
    expect(readClassPng(writeClassPng(indices, 7, 5)).indices).toEqual(indices)
  })

  it('writes a 4-bit palette image with the risc colours and a transparent index 0', () => {
    const bytes = Buffer.from(writeClassPng(pattern(8, 8), 8, 8))
    expect(bytes.subarray(0, 8)).toEqual(SIGNATURE)
    expect(bytes.toString('latin1', 12, 16)).toBe('IHDR')
    expect([bytes[24], bytes[25]]).toEqual([4, 3]) // bit depth 4, colour type 3
    const at = bytes.indexOf('PLTE')
    expect(bytes.readUInt32BE(at - 4)).toBe(15)
    const palette = Array.from(bytes.subarray(at + 4 + 3, at + 4 + 15))
    expect(palette).toEqual([30, 35, 40, 45].flatMap((d) => slopeColor(d).slice(0, 3)))
    const trns = bytes.indexOf('tRNS')
    expect(bytes.readUInt32BE(trns - 4)).toBe(1)
    expect(bytes[trns + 4]).toBe(0)
  })

  it('writes the class order and colours of the risc tokens and of the client palette', () => {
    const bytes = Buffer.from(writeClassPng(pattern(8, 8), 8, 8))
    const at = bytes.indexOf('PLTE')
    const palette = Array.from(bytes.subarray(at + 4, at + 4 + 15))
    const hex = (c: string) => [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16))
    // Entry 0 is "under 30 degrees", then 30, 35, 40 and 45, as in the tokens.
    expect(palette).toEqual([0, 0, 0, ...[30, 35, 40, 45].flatMap((d) => hex(risc[d as 30]))])
    // The client rewrite with the tokens must leave a freshly built tile byte for byte as it is.
    const input = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
    expect(Buffer.from(recolourClassTile(input))).toEqual(bytes)
  })

  it('gives the same bytes for the same input', () => {
    const indices = pattern(64, 64)
    expect(writeClassPng(indices, 64, 64)).toEqual(writeClassPng(indices, 64, 64))
  })

  it('stays small: a 512 px tile of one class is far under a kilobyte', () => {
    expect(writeClassPng(new Uint8Array(512 * 512), 512, 512).length).toBeLessThan(1024)
  })

  it('reads rows written with any of the five PNG filters', () => {
    const width = 9
    const height = 6
    const indices = pattern(width, height)
    const rowBytes = Math.ceil(width / 2)
    const packed = new Uint8Array(rowBytes * height)
    for (let i = 0; i < indices.length; i++) {
      const y = Math.floor(i / width)
      const x = i % width
      const at = y * rowBytes + (x >> 1)
      packed[at] =
        (packed[at] ?? 0) | (x & 1 ? (indices[i] as number) : (indices[i] as number) << 4)
    }
    for (const filter of [0, 1, 2, 3, 4]) {
      const file = png(width, height, 4, 3, filterRows(packed, rowBytes, height, 1, filter))
      expect(readClassPng(file).indices, `filter ${filter}`).toEqual(indices)
    }
  })

  it('rejects an index above 4, a wrong length, and files that are not class PNGs', () => {
    expect(() => writeClassPng(Uint8Array.of(0, 5), 2, 1)).toThrow(/above 4/)
    expect(() => writeClassPng(new Uint8Array(3), 2, 2)).toThrow(/expected 4/)
    expect(() => readClassPng(new Uint8Array(40))).toThrow(/Not a PNG/)
    const rgba = Buffer.from(encodePngSync(2, 2))
    expect(() => readClassPng(rgba)).toThrow(/bit depth 4/)
  })

  it('rejects a zero width or height', () => {
    const header = (w: number, h: number) =>
      Buffer.concat([u32(w), u32(h), Buffer.from([4, 3, 0, 0, 0])])
    for (const [w, h] of [
      [0, 4],
      [4, 0],
    ] as const) {
      const file = new Uint8Array(
        Buffer.concat([
          SIGNATURE,
          chunk('IHDR', header(w, h)),
          chunk('IDAT', deflateSync(new Uint8Array(0))),
          chunk('IEND', new Uint8Array()),
        ]),
      )
      expect(() => readClassPng(file)).toThrow(/not valid/)
    }
  })

  it('refuses pixel data that inflates to more than the header allows', () => {
    // 64 MB of zeros deflates to about 64 KB; the 8x8 header allows 40 bytes.
    const bomb = png(8, 8, 4, 3, new Uint8Array(64 * 1024 * 1024))
    expect(bomb.length).toBeLessThan(200_000)
    expect(() => readClassPng(bomb)).toThrow(/wrong size/)
    const rgbaBomb = png(8, 8, 8, 6, new Uint8Array(64 * 1024 * 1024))
    expect(() => readRgbaPng(rgbaBomb)).toThrow(/wrong size/)
  })

  it('rejects a damaged chunk and a truncated file', () => {
    const good = Buffer.from(writeClassPng(pattern(8, 8), 8, 8))
    const damaged = Buffer.from(good)
    damaged.writeUInt8(
      ~damaged.readUInt8(damaged.indexOf('IDAT') + 6) & 0xff,
      damaged.indexOf('IDAT') + 6,
    )
    expect(() => readClassPng(damaged)).toThrow(/checksum/)
    expect(() => readClassPng(good.subarray(0, good.length - 20))).toThrow()
  })
})

function encodePngSync(width: number, height: number) {
  const rows = new Uint8Array((width * 4 + 1) * height)
  return png(width, height, 8, 6, rows)
}

describe('encodePng', () => {
  it('round-trips RGBA, keeping colour values under zero alpha', async () => {
    const width = 11
    const height = 3
    const rgba = new Uint8ClampedArray(width * height * 4)
    for (let i = 0; i < rgba.length; i++) rgba[i] = (i * 37 + (i >> 3)) & 0xff
    const back = readRgbaPng(new Uint8Array(await encodePng(rgba, width, height)))
    expect([back.width, back.height]).toEqual([width, height])
    expect(back.data).toEqual(rgba)
  })

  it('reads RGBA rows written with any of the five PNG filters', () => {
    const width = 5
    const height = 4
    const rows = new Uint8Array(width * height * 4).map((_, i) => (i * 53) & 0xff)
    for (const filter of [0, 1, 2, 3, 4]) {
      const file = png(width, height, 8, 6, filterRows(rows, width * 4, height, 4, filter))
      expect(readRgbaPng(file).data, `filter ${filter}`).toEqual(new Uint8ClampedArray(rows))
    }
  })

  it('rejects a buffer of the wrong size', async () => {
    await expect(encodePng(new Uint8ClampedArray(7), 2, 1)).rejects.toThrow(/expected 8/)
  })
})
