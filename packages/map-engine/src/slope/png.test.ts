import { crc32, inflateSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { encodePng } from './png'

/** Reads the chunks as any PNG reader does, and checks each sum. */
function read(png: Buffer) {
  const chunks: { type: string; body: Buffer }[] = []
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at)
    expect(png.readUInt32BE(at + 8 + length)).toBe(crc32(png.subarray(at + 4, at + 8 + length)))
    chunks.push({
      type: png.toString('latin1', at + 4, at + 8),
      body: png.subarray(at + 8, at + 8 + length),
    })
    at += 12 + length
  }
  return chunks
}

// 512 is an elevation tile: 17 blocks and enough bytes for the Adler sums to wrap.
test.each([
  [1, 1],
  [3, 2],
  [512, 512],
])('keeps every byte of a %i x %i picture', async (width, height) => {
  const rgba = Uint8ClampedArray.from(
    { length: width * height * 4 },
    (_, i) => (i * 7919 + (i >> 8) * 31) & 255,
  )
  const png = Buffer.from(await encodePng(rgba, width, height))
  expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const [ihdr, idat, iend] = read(png)
  expect([ihdr?.type, idat?.type, iend?.type]).toEqual(['IHDR', 'IDAT', 'IEND'])
  expect([ihdr?.body.readUInt32BE(0), ihdr?.body.readUInt32BE(4)]).toEqual([width, height])
  expect([...(ihdr?.body.subarray(8) ?? [])]).toEqual([8, 6, 0, 0, 0])
  // Fails on a wrong Adler sum or block length.
  const raw = inflateSync(idat?.body ?? Buffer.alloc(0))
  expect(raw.length).toBe((width * 4 + 1) * height)
  const back = Buffer.alloc(rgba.length)
  for (let y = 0; y < height; y++) {
    expect(raw[y * (width * 4 + 1)]).toBe(0)
    raw.copy(back, y * width * 4, y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1))
  }
  expect(back.equals(Buffer.from(rgba.buffer))).toBe(true)
})

test('refuses a picture that is not the size it says', async () => {
  await expect(encodePng(new Uint8ClampedArray(7), 2, 1)).rejects.toThrow('expected 8')
})
