import { describe, expect, it } from 'vitest'
import { readClassPng, writeClassPng } from './png'
import { type Children, type PyramidTile, reducePyramid, reduceTile } from './reduce'

const SIZE = 8
const grid = (fill = 0) => new Uint8Array(SIZE * SIZE).fill(fill)
const withPixel = (x: number, y: number, value: number, base = grid()) => {
  base[y * SIZE + x] = value
  return base
}
const where = (a: Uint8Array, v: number) => Array.from(a).flatMap((x, i) => (x === v ? [i] : []))
const png = (indices: Uint8Array) => writeClassPng(indices, SIZE, SIZE)

describe('reduceTile', () => {
  it('takes the highest class of each 2x2 block of the child', () => {
    const child = grid()
    child.set([1, 3, 0, 0], 0) // row 0: block (0,0) gets 3
    child.set([2, 0, 0, 4], SIZE) // row 1: block (0,0) stays 3, block (1,0) gets 4
    const out = reduceTile([child, undefined, undefined, undefined], SIZE) as Uint8Array
    expect(Array.from(out.subarray(0, 4))).toEqual([3, 4, 0, 0])
    // The other three quadrants come from absent children: class 0.
    expect(out.subarray(4, SIZE).every((v) => v === 0)).toBe(true)
    expect(
      out
        .subarray(SIZE)
        .slice(0, 4)
        .every((v) => v === 0),
    ).toBe(true)
  })

  it.each([
    ['north-west', 0, 0, 0],
    ['north-east', 1, 4, 0],
    ['south-west', 2, 0, 4],
    ['south-east', 3, 4, 4],
  ])('places the %s child in its quadrant of the parent', (_name, which, x0, y0) => {
    const children: (Uint8Array | undefined)[] = [undefined, undefined, undefined, undefined]
    children[which] = withPixel(2, 2, 4) // steep pixel; its block is (1,1) in the quadrant
    const out = reduceTile(children as unknown as Children, SIZE) as Uint8Array
    const steep = where(out, 4)
    expect(steep).toEqual([(y0 + 1) * SIZE + x0 + 1])
  })

  it('keeps a single steep pixel anywhere in a child, including its last row and column', () => {
    for (const [x, y] of [
      [0, 0],
      [SIZE - 1, 0],
      [0, SIZE - 1],
      [SIZE - 1, SIZE - 1],
      [3, 4],
    ] as const) {
      const out = reduceTile([withPixel(x, y, 4), undefined, undefined, undefined], SIZE)
      expect(out?.filter((v) => v === 4)).toHaveLength(1)
      expect(out?.[(y >> 1) * SIZE + (x >> 1)]).toBe(4)
    }
  })

  it('gives an all-flat parent from four flat children', () => {
    const out = reduceTile([grid(), grid(), grid(), grid()], SIZE) as Uint8Array
    expect(out.every((v) => v === 0)).toBe(true)
    expect(out).toHaveLength(SIZE * SIZE)
  })

  it('does not lower a class: a uniform child gives the same class', () => {
    const out = reduceTile([grid(2), grid(1), grid(3), grid(4)], SIZE) as Uint8Array
    expect([out[0], out[4], out[4 * SIZE], out[4 * SIZE + 4]]).toEqual([2, 1, 3, 4])
  })

  it('is absent only when all four children are absent', () => {
    expect(reduceTile([undefined, undefined, undefined, undefined], SIZE)).toBeUndefined()
    expect(reduceTile([undefined, undefined, undefined, grid()], SIZE)).toBeDefined()
  })

  it('writes the same bytes with one absent child as with a flat child in its place', () => {
    const steep = withPixel(5, 1, 3)
    const absent = reduceTile([steep, undefined, grid(), grid(1)], SIZE) as Uint8Array
    const flat = reduceTile([steep, grid(), grid(), grid(1)], SIZE) as Uint8Array
    expect(Buffer.from(png(absent)).equals(Buffer.from(png(flat)))).toBe(true)
    // The absent quadrant reads back as class 0, not as missing data.
    const back = readClassPng(png(absent)).indices
    expect(back[0 * SIZE + 4]).toBe(0)
    expect(back[0 * SIZE + 2]).toBe(3)
  })

  it('writes a PNG for three absent children and one tile, and none for four absent', () => {
    const only = reduceTile([undefined, undefined, undefined, withPixel(0, 0, 2)], SIZE)
    expect(only).toBeDefined()
    expect(readClassPng(png(only as Uint8Array)).indices[4 * SIZE + 4]).toBe(2)
    expect(reduceTile([undefined, undefined, undefined, undefined], SIZE)).toBeUndefined()
  })

  it('rejects an odd or too small size and a child of the wrong length', () => {
    expect(() => reduceTile([undefined, undefined, undefined, undefined], 7)).toThrow(/even/)
    expect(() => reduceTile([undefined, undefined, undefined, undefined], 0)).toThrow(/even/)
    expect(() => reduceTile([new Uint8Array(10), undefined, undefined, undefined], SIZE)).toThrow(
      /expected 64/,
    )
  })
})

describe('reducePyramid', () => {
  const tile = (z: number, x: number, y: number, indices: Uint8Array): PyramidTile => ({
    z,
    x,
    y,
    indices,
  })

  it('carries one steep pixel from z13 to z8 and puts it at the right place at every level', () => {
    // 2x2 block of z13 tiles at x 4110-4111, y 3020-3021; the steep pixel is in 4111/3021.
    const base = [
      tile(13, 4110, 3020, grid()),
      tile(13, 4111, 3020, grid()),
      tile(13, 4110, 3021, grid()),
      tile(13, 4111, 3021, withPixel(5, 6, 4)),
    ]
    const out = reducePyramid(base, 8, SIZE)
    expect(out.map((t) => t.z)).toEqual([12, 11, 10, 9, 8])
    // Global pixel of the steep one at level z: ((x * SIZE + 5) >> k, (y * SIZE + 6) >> k).
    for (const t of out) {
      const k = 13 - t.z
      const gx = (4111 * SIZE + 5) >> k
      const gy = (3021 * SIZE + 6) >> k
      expect(t.x).toBe(Math.floor(gx / SIZE))
      expect(t.y).toBe(Math.floor(gy / SIZE))
      const steep = where(t.indices, 4)
      expect(steep).toEqual([(gy % SIZE) * SIZE + (gx % SIZE)])
    }
  })

  it('keeps an all-flat block flat at every level', () => {
    const base = [tile(13, 10, 20, grid()), tile(13, 11, 20, grid())]
    const out = reducePyramid(base, 9, SIZE)
    expect(out.map((t) => t.z)).toEqual([12, 11, 10, 9])
    expect(out.every((t) => t.indices.every((v) => v === 0))).toBe(true)
  })

  it('writes a parent for one present child and none beside an empty area', () => {
    const out = reducePyramid([tile(13, 4111, 3021, withPixel(0, 0, 1))], 12, SIZE)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ z: 12, x: 2055, y: 1510 })
    expect(out[0]?.indices[6 * SIZE + 6]).toBe(0) // quadrant of 4111/3021 is south-east
    expect(out[0]?.indices[4 * SIZE + 4]).toBe(1)
  })

  it('returns nothing for no tiles and refuses mixed zooms or a Zp above the base', () => {
    expect(reducePyramid([], 8, SIZE)).toEqual([])
    expect(() => reducePyramid([tile(13, 0, 0, grid()), tile(12, 0, 0, grid())], 8, SIZE)).toThrow(
      /one zoom/,
    )
    expect(() => reducePyramid([tile(13, 0, 0, grid())], 14, SIZE)).toThrow(/above/)
  })
})
