import { slopeClass } from '@ubac/map-engine/slope'
import { describe, expect, it } from 'vitest'
import { classIndex, classTile, tileCellSize } from './class-tile'
import { demTile } from './fixtures'

const SIZE = 16
const BASE = 3000
const tan = (degrees: number) => Math.tan((degrees * Math.PI) / 180)

/**
 * Ground that rises 1 m per pixel along x, on cells of 1 / tan(degrees) m, so the Horn slope
 * is `degrees` up to rounding. The tile `offset` pixels along x continues the plane.
 */
const plane = (offsetTiles = 0) => demTile(SIZE, (x) => BASE + x + offsetTiles * SIZE)

/** Class index of every pixel of column `x`. */
const column = (indices: Uint8Array, x: number) =>
  Array.from({ length: SIZE }, (_, y) => indices[y * SIZE + x])
const filled = (value: number) => Array.from({ length: SIZE }, () => value)

describe('classIndex', () => {
  it('maps degrees to 0 to 4 with the lower bound of each class inclusive', () => {
    expect(
      [29.999, 30, 34.999, 35, 39.999, 40, 44.999, 45, 90, Number.NaN].map(classIndex),
    ).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 0])
  })
})

describe('classTile on planes', () => {
  // dz = 1 m per pixel and cell = 1 / tan(angle): the Horn slope is the angle to float rounding.
  it.each([
    [30, 1],
    [35, 2],
    [40, 3],
    [45, 4],
  ])('puts a plane of exactly %i degrees in class index %i', (degrees, expected) => {
    // atan(tan(x)) can land one ulp under x in floating point, which would drop the plane a
    // class for a reason that has nothing to do with the code. The cell is built for
    // degrees + 1e-9, so the slope is at or above the threshold by a margin no rounding can
    // eat. The inclusive lower bound itself is tested on `classIndex` above.
    const cell = 1 / tan(degrees + 1e-9)
    const out = classTile(plane(), { east: plane(1), west: plane(-1) }, cell)
    for (let x = 0; x < SIZE; x++) expect(column(out, x)).toEqual(filled(expected))
  })

  it.each([
    [30, 0],
    [35, 1],
    [40, 2],
    [45, 3],
  ])('puts a plane just under %i degrees one class lower', (degrees, expected) => {
    const cell = 1 / tan(degrees - 0.001)
    const out = classTile(plane(), { east: plane(1), west: plane(-1) }, cell)
    expect(column(out, 8)).toEqual(filled(expected))
  })

  it('is the same on a plane that falls the other way or runs along y', () => {
    const cell = 1 / tan(40)
    const falling = demTile(SIZE, (x) => BASE - x)
    const alongY = demTile(SIZE, (_x, y) => BASE + y)
    expect(column(classTile(falling, {}, cell), 8)).toEqual(filled(3))
    // Without a north or south neighbour the first and last row see half the run.
    expect(column(classTile(alongY, {}, cell), 8).slice(1, -1)).toEqual(filled(3).slice(1, -1))
  })

  it('leaves a flat tile and a gentle plane at index 0', () => {
    expect(
      classTile(
        demTile(SIZE, () => BASE),
        {},
        7,
      ).every((v) => v === 0),
    ).toBe(true)
    expect(classTile(plane(), {}, 1 / tan(20)).every((v) => v === 0)).toBe(true)
  })

  it('agrees with slopeClass on a plane at the real cell size of a tile', () => {
    const tile = { z: 13, x: 4110, y: 3021 }
    const cell = tileCellSize(tile)
    expect(cell).toBeGreaterThan(6.5)
    expect(cell).toBeLessThan(7.5)
    // 1/256 m steps in the PNG make the angle exact only to a few thousandths of a degree.
    for (const degrees of [31, 36, 41, 46]) {
      const rise = cell * tan(degrees)
      const out = classTile(
        demTile(SIZE, (x) => BASE + x * rise),
        {},
        cell,
      )
      const expected = classIndex(degrees)
      expect(slopeClass(degrees)).not.toBeNull()
      expect(column(out, 8)).toEqual(filled(expected))
    }
  })
})

describe('classTile on a ridge', () => {
  // A 45 degree ridge: the crest column has the same ground each side, so its Horn slope is 0,
  // and the columns next to it read the full 45 degrees. Nothing is smoothed away.
  const cell = 1
  const ridge = demTile(SIZE, (x) => BASE + 100 - Math.abs(x - 8))
  const out = classTile(ridge, {}, cell)

  it('reads the flanks as the steepest class', () => {
    for (const x of [2, 5, 7, 9, 10, 13]) expect(column(out, x)).toEqual(filled(4))
  })

  it('reads the crest line as flat, which is what Horn gives on a sharp crest', () => {
    expect(column(out, 8)).toEqual(filled(0))
  })
})

describe('classTile at tile borders', () => {
  const cell = 1 // 45 degrees on the planes below
  const alongY = (tiles: number) => demTile(SIZE, (_x, y) => BASE + y + tiles * SIZE)
  const row = (indices: Uint8Array, y: number) =>
    Array.from({ length: SIZE }, (_, x) => indices[y * SIZE + x])

  it('uses the east and west neighbours for the last and first column', () => {
    const joined = classTile(plane(), { east: plane(1), west: plane(-1) }, cell)
    expect(column(joined, 0)).toEqual(filled(4))
    expect(column(joined, SIZE - 1)).toEqual(filled(4))
  })

  it('uses the north and south neighbours for the first and last row', () => {
    const joined = classTile(alongY(0), { north: alongY(-1), south: alongY(1) }, cell)
    expect(row(joined, 0)).toEqual(filled(4))
    expect(row(joined, SIZE - 1)).toEqual(filled(4))
  })

  it('repeats the edge pixel where a neighbour is missing, which halves the run', () => {
    // atan(0.5) is 26.6 degrees: class index 0. Only the edge column is affected.
    const alone = classTile(plane(), {}, cell)
    expect(column(alone, 0)).toEqual(filled(0))
    expect(column(alone, SIZE - 1)).toEqual(filled(0))
    expect(column(alone, 1)).toEqual(filled(4))
    const flat = classTile(alongY(0), {}, cell)
    expect(row(flat, 0)).toEqual(filled(0))
    expect(row(flat, SIZE - 1)).toEqual(filled(0))
  })

  it('gives the same classes with all four neighbours as the tile cut from a bigger plane', () => {
    const big = demTile(3 * SIZE, (x, y) => BASE + 0.5 * x + 0.8 * y)
    const sub = (tx: number, ty: number) =>
      demTile(SIZE, (x, y) => BASE + 0.5 * (x + tx * SIZE) + 0.8 * (y + ty * SIZE))
    const joined = classTile(
      sub(1, 1),
      { north: sub(1, 0), south: sub(1, 2), west: sub(0, 1), east: sub(2, 1) },
      1,
    )
    const reference = classTile(big, {}, 1)
    const corners = [0, SIZE - 1].flatMap((y) => [0, SIZE - 1].map((x) => y * SIZE + x))
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        // The 4 corner pixels read a side neighbour instead of the diagonal tile (see pad.ts).
        if (corners.includes(y * SIZE + x)) continue
        expect(joined[y * SIZE + x]).toBe(reference[(y + SIZE) * 3 * SIZE + x + SIZE])
      }
    }
  })

  it('reads the ground over the border: a peak just across it changes the edge column', () => {
    const peak = demTile(SIZE, (x) => BASE + 100 - Math.abs(x - 0))
    const east = classTile(plane(), { east: peak }, cell)
    // The last column has a neighbour at BASE+100 on its east side: far steeper than 45.
    expect(column(east, SIZE - 1)).toEqual(filled(4))
  })

  it('treats a neighbour of another size as missing', () => {
    const wrong = demTile(SIZE / 2, (x) => BASE + x + SIZE)
    expect(classTile(plane(), { east: wrong }, cell)).toEqual(classTile(plane(), {}, cell))
  })

  it('rejects a tile that is not square', () => {
    const wide = { data: new Uint8ClampedArray(8 * 4 * 4), width: 8, height: 4 }
    expect(() => classTile(wide, {}, cell)).toThrow(/square/)
  })
})

describe('tileCellSize', () => {
  it('shrinks with latitude and with zoom', () => {
    expect(tileCellSize({ z: 13, x: 0, y: 3021 })).toBeGreaterThan(
      tileCellSize({ z: 13, x: 0, y: 2000 }),
    )
    expect(tileCellSize({ z: 13, x: 0, y: 3021 })).toBeCloseTo(
      2 * tileCellSize({ z: 14, x: 0, y: 6042 }),
      0,
    )
  })
})
