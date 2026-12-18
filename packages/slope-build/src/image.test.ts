import { describe, expect, it } from 'vitest'
import { decodeImage } from './image'

// 4x2 lossless WebP of Terrarium pixels at 3000 + 1.5 * i m, with pixel 3 at -5.5 m.
const WEBP =
  'UklGRjwAAABXRUJQVlA4TC8AAAAvA0AAAD+goG0bpu0OptEfsPAQCCT5rzvAAM5/fAIArEXhBgIBMhanwIEGEf0PNgA='

describe('decodeImage', () => {
  it('decodes a lossless WebP to the exact RGBA bytes', async () => {
    const bytes = Buffer.from(WEBP, 'base64')
    const { data, width, height } = await decodeImage(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    )
    expect([width, height]).toEqual([4, 2])
    expect(data).toHaveLength(32)
    const metres = Array.from({ length: 8 }, (_, i) => {
      const [r = 0, g = 0, b = 0] = data.slice(i * 4, i * 4 + 3)
      return r * 256 + g + b / 256 - 32768
    })
    expect(metres).toEqual([3000, 3001.5, 3003, -5.5, 3006, 3007.5, 3009, 3010.5])
    expect(Array.from(data.filter((_, i) => i % 4 === 3))).toEqual(Array(8).fill(255))
  })

  it('rejects bytes that are not a WebP', async () => {
    await expect(decodeImage(new ArrayBuffer(16))).rejects.toThrow()
  })
})
