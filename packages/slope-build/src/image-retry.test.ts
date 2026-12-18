import { afterEach, describe, expect, it, vi } from 'vitest'

let failReads = 0
vi.mock('node:fs', async (original) => {
  const actual = await original<typeof import('node:fs')>()
  return {
    ...actual,
    readFileSync: (...args: Parameters<typeof actual.readFileSync>) => {
      if (failReads > 0 && String(args[0]).endsWith('.wasm')) {
        failReads--
        throw new Error('disk hiccup')
      }
      return actual.readFileSync(...args)
    },
  }
})

const WEBP =
  'UklGRjwAAABXRUJQVlA4TC8AAAAvA0AAAD+goG0bpu0OptEfsPAQCCT5rzvAAM5/fAIArEXhBgIBMhanwIEGEf0PNgA='
const bytes = () => {
  const b = Buffer.from(WEBP, 'base64')
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
}

afterEach(() => {
  failReads = 0
})

describe('decodeImage after a failed wasm load', () => {
  it('tries again on the next call instead of keeping the failure', async () => {
    const { decodeImage } = await import('./image')
    failReads = 1
    await expect(decodeImage(bytes())).rejects.toThrow('disk hiccup')
    const image = await decodeImage(bytes())
    expect([image.width, image.height]).toEqual([4, 2])
  })
})
