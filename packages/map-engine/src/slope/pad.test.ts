import { describe, expect, it } from 'vitest'
import { NEIGHBOUR_OFFSETS, padElevation } from './pad'
import { slopeDegreesPadded } from './slope'

const SIZE = 4

function terrarium(metres: number): [number, number, number] {
  const v = Math.round((metres + 32768) * 256)
  return [Math.floor(v / 65536) % 256, Math.floor(v / 256) % 256, v % 256]
}

/** RGBA of a SIZE x SIZE tile whose elevation is `f(x, y)` in tile pixels. */
function rgbaTile(f: (x: number, y: number) => number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) rgba.set([...terrarium(f(x, y)), 255], (y * SIZE + x) * 4)
  }
  return rgba
}

function elevation(f: (x: number, y: number) => number): Float32Array {
  const out = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = f(x, y)
  return out
}

describe('padElevation', () => {
  it('takes the ring from the neighbouring tiles', () => {
    // One plane over a 3x3 block of tiles: elevation = 10 * x + 100 * y in block pixels.
    const plane = (ox: number, oy: number) => (x: number, y: number) =>
      10 * (x + ox * SIZE) + 100 * (y + oy * SIZE)
    const neighbours = NEIGHBOUR_OFFSETS.map(([dx, dy]) => rgbaTile(plane(dx, dy)))
    const padded = padElevation(elevation(plane(0, 0)), SIZE, neighbours)
    const stride = SIZE + 2
    for (let py = -1; py <= SIZE; py++) {
      for (let px = -1; px <= SIZE; px++) {
        expect(padded[(py + 1) * stride + px + 1]).toBeCloseTo(plane(0, 0)(px, py), 2)
      }
    }
  })

  it('gives the same slope on both sides of a tile border', () => {
    const left = (x: number, y: number) => 7 * x + 3 * y
    const right = (x: number, y: number) => 7 * (x + SIZE) + 3 * y
    const cell = 10
    const leftPadded = padElevation(elevation(left), SIZE, [
      undefined,
      undefined,
      undefined,
      undefined,
      rgbaTile(right),
      undefined,
      undefined,
      undefined,
    ])
    const rightPadded = padElevation(elevation(right), SIZE, [
      undefined,
      undefined,
      undefined,
      rgbaTile(left),
      undefined,
      undefined,
      undefined,
      undefined,
    ])
    const a = slopeDegreesPadded(leftPadded, SIZE, SIZE, cell)
    const b = slopeDegreesPadded(rightPadded, SIZE, SIZE, cell)
    const expected = (Math.atan(Math.hypot(0.7, 0.3)) * 180) / Math.PI
    // Interior rows: both sides of the border, and the border column itself.
    for (const y of [1, 2]) {
      expect(a[y * SIZE + SIZE - 1]).toBeCloseTo(expected, 3)
      expect(b[y * SIZE]).toBeCloseTo(expected, 3)
    }
  })

  it('repeats the nearest centre pixel where a neighbour is missing', () => {
    const f = (x: number, y: number) => 10 * x + y
    const padded = padElevation(elevation(f), SIZE, new Array(8).fill(undefined))
    const stride = SIZE + 2
    expect(padded[0]).toBe(f(0, 0))
    expect(padded[stride - 1]).toBe(f(SIZE - 1, 0))
    expect(padded[(SIZE + 1) * stride + SIZE + 1]).toBe(f(SIZE - 1, SIZE - 1))
    expect(padded[2 * stride]).toBe(f(0, 1))
    expect(padded.every(Number.isFinite)).toBe(true)
  })

  it('borrows a side neighbour for a missing corner, as at the top of the world', () => {
    // A tile in the top row has no tiles above it; the east tile exists.
    const plane = (ox: number) => (x: number, y: number) => 10 * (x + ox * SIZE) + y
    const east = rgbaTile(plane(1))
    const padded = padElevation(elevation(plane(0)), SIZE, [
      undefined,
      undefined,
      undefined,
      undefined,
      east,
      undefined,
      undefined,
      undefined,
    ])
    // North-east corner: x one past the tile, y clamped to row 0.
    expect(padded[SIZE + 1]).toBeCloseTo(plane(0)(SIZE, 0), 2)
  })

  it('throws when the elevation is not size x size', () => {
    expect(() => padElevation(new Float32Array(5), SIZE, [])).toThrow()
  })
})
