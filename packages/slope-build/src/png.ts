import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { slopeColor } from '@ubac/map-engine/slope'

const SIGNATURE = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
const COLOUR_PALETTE = 3
const COLOUR_RGBA = 6
const CLASS_BITS = 4
/** Entry 0 is "under 30 degrees"; 1 to 4 are the classes 30, 35, 40 and 45. */
const CLASS_COUNT = 5

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length, 0)
  out.write(type, 4, 'latin1')
  out.set(data, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}

function ihdr(width: number, height: number, bitDepth: number, colourType: number): Buffer {
  const out = Buffer.alloc(13)
  out.writeUInt32BE(width, 0)
  out.writeUInt32BE(height, 4)
  out[8] = bitDepth
  out[9] = colourType
  // Compression, filter method and interlace stay 0: deflate, adaptive filters, no interlace.
  return out
}

function assemble(chunks: Buffer[]): Uint8Array {
  return Buffer.concat([SIGNATURE, ...chunks, chunk('IEND', new Uint8Array())])
}

/** Scanlines with a filter byte 0 ("none") in front of each row. */
function scanlines(rows: Uint8Array, rowBytes: number, height: number): Uint8Array {
  const out = new Uint8Array((rowBytes + 1) * height)
  for (let y = 0; y < height; y++) {
    out.set(rows.subarray(y * rowBytes, (y + 1) * rowBytes), y * (rowBytes + 1) + 1)
  }
  return out
}

/**
 * A class tile as a 4-bit palette PNG: one class index (0 to 4) per pixel, row-major. The
 * palette holds the `risc` colours and index 0 is transparent, so the file also opens in any
 * viewer; the client paints from the indices and the tokens. Same input and same node version
 * give the same bytes.
 */
export function writeClassPng(indices: Uint8Array, width: number, height: number): Uint8Array {
  if (indices.length !== width * height) {
    throw new Error(`Got ${indices.length} indices, expected ${width * height}`)
  }
  const rowBytes = Math.ceil((width * CLASS_BITS) / 8)
  const packed = new Uint8Array(rowBytes * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const value = indices[y * width + x] as number
      if (value >= CLASS_COUNT) throw new Error(`Class index ${value} is above ${CLASS_COUNT - 1}`)
      const at = y * rowBytes + (x >> 1)
      packed[at] = (packed[at] ?? 0) | (x & 1 ? value : value << 4)
    }
  }
  const palette = new Uint8Array(CLASS_COUNT * 3)
  for (const [i, degrees] of [0, 30, 35, 40, 45].entries()) {
    palette.set(slopeColor(degrees).slice(0, 3), i * 3)
  }
  return assemble([
    chunk('IHDR', ihdr(width, height, CLASS_BITS, COLOUR_PALETTE)),
    chunk('PLTE', palette),
    chunk('tRNS', Uint8Array.of(0)),
    chunk('IDAT', deflateSync(scanlines(packed, rowBytes, height), { level: 9 })),
  ])
}

interface Chunk {
  type: string
  data: Buffer
}

function readChunks(png: Uint8Array): Chunk[] {
  const bytes = Buffer.from(png.buffer, png.byteOffset, png.byteLength)
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG file')
  const chunks: Chunk[] = []
  let at = 8
  while (at < bytes.length) {
    if (at + 12 > bytes.length) throw new Error('Truncated PNG chunk')
    const length = bytes.readUInt32BE(at)
    const end = at + 8 + length
    if (end + 4 > bytes.length) throw new Error('Truncated PNG chunk')
    if (crc32(bytes.subarray(at + 4, end)) !== bytes.readUInt32BE(end)) {
      throw new Error('PNG chunk checksum does not match')
    }
    chunks.push({
      type: bytes.toString('latin1', at + 4, at + 8),
      data: bytes.subarray(at + 8, end),
    })
    at = end + 4
    if (chunks.at(-1)?.type === 'IEND') break
  }
  if (chunks.at(-1)?.type !== 'IEND') throw new Error('PNG has no IEND chunk')
  return chunks
}

/** Undo the PNG row filters in place; returns the rows without their filter bytes. */
function unfilter(raw: Uint8Array, rowBytes: number, height: number, pixelBytes: number) {
  const out = new Uint8Array(rowBytes * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (rowBytes + 1)] as number
    const src = y * (rowBytes + 1) + 1
    const row = y * rowBytes
    for (let i = 0; i < rowBytes; i++) {
      const left = i >= pixelBytes ? (out[row + i - pixelBytes] as number) : 0
      const up = y > 0 ? (out[row - rowBytes + i] as number) : 0
      const upLeft = y > 0 && i >= pixelBytes ? (out[row - rowBytes + i - pixelBytes] as number) : 0
      let predictor: number
      switch (filter) {
        case 0:
          predictor = 0
          break
        case 1:
          predictor = left
          break
        case 2:
          predictor = up
          break
        case 3:
          predictor = (left + up) >> 1
          break
        case 4: {
          const p = left + up - upLeft
          const pa = Math.abs(p - left)
          const pb = Math.abs(p - up)
          const pc = Math.abs(p - upLeft)
          predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft
          break
        }
        default:
          throw new Error(`Unknown PNG filter ${filter}`)
      }
      out[row + i] = ((raw[src + i] as number) + predictor) & 0xff
    }
  }
  return out
}

/** Inflates the pixel data, refusing anything but exactly `size` bytes (never allocates more). */
function inflateExact(idat: Uint8Array, size: number): Buffer {
  let raw: Buffer
  try {
    raw = inflateSync(idat, { maxOutputLength: size })
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') {
      throw new Error('PNG pixel data has the wrong size')
    }
    throw error
  }
  if (raw.length !== size) throw new Error('PNG pixel data has the wrong size')
  return raw
}

function readHeader(chunks: Chunk[], bitDepth: number, colourType: number) {
  const header = chunks[0]
  if (header?.type !== 'IHDR' || header.data.length !== 13) throw new Error('PNG has no header')
  const width = header.data.readUInt32BE(0)
  const height = header.data.readUInt32BE(4)
  if (width === 0 || height === 0) throw new Error(`PNG size ${width}x${height} is not valid`)
  if (header.data[8] !== bitDepth || header.data[9] !== colourType || header.data[12] !== 0) {
    throw new Error(
      `Expected bit depth ${bitDepth}, colour type ${colourType} and no interlace, got ` +
        `${header.data[8]}, ${header.data[9]} and interlace ${header.data[12]}`,
    )
  }
  const idat = Buffer.concat(chunks.filter((c) => c.type === 'IDAT').map((c) => c.data))
  return { width, height, idat }
}

/** Reads back the class indices of a PNG written by `writeClassPng` (any row filters). */
export function readClassPng(png: Uint8Array) {
  const { width, height, idat } = readHeader(readChunks(png), CLASS_BITS, COLOUR_PALETTE)
  const rowBytes = Math.ceil((width * CLASS_BITS) / 8)
  const raw = inflateExact(idat, (rowBytes + 1) * height)
  const packed = unfilter(raw, rowBytes, height, 1)
  const indices = new Uint8Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const byte = packed[y * rowBytes + (x >> 1)] as number
      indices[y * width + x] = x & 1 ? byte & 0x0f : byte >> 4
    }
  }
  return { indices, width, height }
}

/** An 8-bit RGBA PNG. Same signature as the browser's `encodePng`, so `dem-source` can take it. */
export async function encodePng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<ArrayBuffer> {
  if (rgba.length !== width * height * 4) {
    throw new Error(`Got ${rgba.length} bytes, expected ${width * height * 4}`)
  }
  const rows = new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength)
  const png = assemble([
    chunk('IHDR', ihdr(width, height, 8, COLOUR_RGBA)),
    chunk('IDAT', deflateSync(scanlines(rows, width * 4, height), { level: 6 })),
  ])
  return png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) as ArrayBuffer
}

/** Reads an 8-bit RGBA PNG (any row filters). For tests and tools; the app decodes in the browser. */
export function readRgbaPng(png: Uint8Array) {
  const { width, height, idat } = readHeader(readChunks(png), 8, COLOUR_RGBA)
  const raw = inflateExact(idat, (width * 4 + 1) * height)
  return { data: new Uint8ClampedArray(unfilter(raw, width * 4, height, 4)), width, height }
}
