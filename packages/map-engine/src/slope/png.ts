/**
 * An 8-bit RGBA PNG, written byte by byte: elevation lives in the RGB values, and a canvas may
 * change them on the way out (see `browser-image.ts`). Not compressed, as it never leaves memory.
 */

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10]
const COLOUR_RGBA = 6
/** The most that one uncompressed deflate block holds. */
const BLOCK = 65_535
/** How many bytes Adler-32 can add up before its sums must be reduced. */
const ADLER_RUN = 5552

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c
})

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) {
    c = (CRC[(c ^ (bytes[i] as number)) & 255] as number) ^ (c >>> 8)
  }
  return ~c >>> 0
}

function adler32(bytes: Uint8Array): number {
  let a = 1
  let b = 0
  for (let i = 0; i < bytes.length; ) {
    const end = Math.min(i + ADLER_RUN, bytes.length)
    for (; i < end; i++) {
      a += bytes[i] as number
      b += a
    }
    a %= 65_521
    b %= 65_521
  }
  return ((b << 16) | a) >>> 0
}

export async function encodePng(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<ArrayBuffer> {
  const row = width * 4
  if (rgba.length !== row * height) {
    throw new Error(`Got ${rgba.length} bytes, expected ${row * height}`)
  }
  // Each row starts with its filter: 0, none.
  const raw = new Uint8Array((row + 1) * height)
  for (let y = 0; y < height; y++) {
    raw.set(rgba.subarray(y * row, (y + 1) * row), y * (row + 1) + 1)
  }

  const blocks = Math.ceil(raw.length / BLOCK)
  const packed = 2 + raw.length + blocks * 5 + 4
  const png = new Uint8Array(SIGNATURE.length + 3 * 12 + 13 + packed)
  const view = new DataView(png.buffer)
  let at = 0
  const chunk = (type: string, length: number, fill: (start: number) => void) => {
    view.setUint32(at, length)
    for (let i = 0; i < 4; i++) png[at + 4 + i] = type.charCodeAt(i)
    fill(at + 8)
    view.setUint32(at + 8 + length, crc32(png.subarray(at + 4, at + 8 + length)))
    at += 12 + length
  }

  png.set(SIGNATURE)
  at = SIGNATURE.length
  chunk('IHDR', 13, (start) => {
    view.setUint32(start, width)
    view.setUint32(start + 4, height)
    png.set([8, COLOUR_RGBA], start + 8)
  })
  chunk('IDAT', packed, (start) => {
    // The two bytes of a zlib stream with no compression.
    png.set([0x78, 0x01], start)
    let to = start + 2
    for (let from = 0; from < raw.length; from += BLOCK) {
      const part = raw.subarray(from, from + BLOCK)
      png[to] = from + BLOCK >= raw.length ? 1 : 0
      view.setUint16(to + 1, part.length, true)
      view.setUint16(to + 3, ~part.length & 0xffff, true)
      png.set(part, to + 5)
      to += 5 + part.length
    }
    view.setUint32(to, adler32(raw))
  })
  chunk('IEND', 0, () => {})
  return png.buffer
}
