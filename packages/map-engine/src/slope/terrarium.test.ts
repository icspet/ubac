import { describe, expect, it } from 'vitest'
import { decodeTerrarium, decodeTerrariumTile } from './terrarium'

describe('decodeTerrarium', () => {
  it('decodes sea level', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0)
  })

  it('decodes the lowest value', () => {
    expect(decodeTerrarium(0, 0, 0)).toBe(-32768)
  })

  it('decodes metres from the green channel', () => {
    expect(decodeTerrarium(128, 10, 0)).toBe(10)
  })

  it('decodes fractions from the blue channel', () => {
    expect(decodeTerrarium(128, 0, 128)).toBe(0.5)
  })

  it('decodes a high summit', () => {
    // 140 * 256 + 76 - 32768 = 3148
    expect(decodeTerrarium(140, 76, 0)).toBe(3148)
  })
})

describe('decodeTerrariumTile', () => {
  it('decodes every pixel and skips alpha', () => {
    const rgba = new Uint8ClampedArray([128, 0, 0, 255, 128, 5, 0, 255, 128, 0, 128, 255])
    expect(Array.from(decodeTerrariumTile(rgba))).toEqual([0, 5, 0.5])
  })
})
