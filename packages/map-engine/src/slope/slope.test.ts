import { describe, expect, it } from 'vitest'
import { metersPerPixel, slopeDegrees, slopeDegreesPadded } from './slope'

describe('metersPerPixel', () => {
  it('matches the Web Mercator ground resolution at the equator', () => {
    expect(metersPerPixel(0, 0)).toBeCloseTo(78271.517, 2)
  })

  it('halves with each zoom level', () => {
    expect(metersPerPixel(0, 11)).toBeCloseTo(metersPerPixel(0, 10) / 2, 6)
  })

  it('shrinks with the cosine of latitude', () => {
    expect(metersPerPixel(60, 10)).toBeCloseTo(metersPerPixel(0, 10) / 2, 6)
  })

  it('gives about 56 m per pixel at z10 in the Pyrenees', () => {
    expect(metersPerPixel(42.5, 10)).toBeCloseTo(56.3, 0)
  })
})

function grid(width: number, height: number, f: (x: number, y: number) => number) {
  const out = new Float32Array(width * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = f(x, y)
  return out
}

describe('slopeDegrees', () => {
  it('is zero on flat ground', () => {
    const s = slopeDegrees(
      grid(4, 4, () => 1500),
      4,
      4,
      10,
    )
    expect(Array.from(s)).toEqual(new Array(16).fill(0))
  })

  it('gives 45 degrees when rise equals run along x', () => {
    const s = slopeDegrees(
      grid(5, 5, (x) => x * 10),
      5,
      5,
      10,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo(45, 4)
  })

  it('gives 45 degrees when rise equals run along y', () => {
    const s = slopeDegrees(
      grid(5, 5, (_x, y) => y * 10),
      5,
      5,
      10,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo(45, 4)
  })

  it('is independent of direction along x', () => {
    const s = slopeDegrees(
      grid(5, 5, (x) => -x * 10),
      5,
      5,
      10,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo(45, 4)
  })

  it('is independent of direction along y', () => {
    const s = slopeDegrees(
      grid(5, 5, (_x, y) => -y * 10),
      5,
      5,
      10,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo(45, 4)
  })

  it('weights side neighbours twice as much as corners', () => {
    // A plane cannot tell weightings apart, so use single raised cells around the centre.
    // Side cell (x+1) at 80 m: dz/dx = 2 * 80 / (8 * 10) = 2, dz/dy = 0.
    const side = slopeDegrees(
      grid(3, 3, (x, y) => (x === 2 && y === 1 ? 80 : 0)),
      3,
      3,
      10,
    )
    expect(side[1 * 3 + 1]).toBeCloseTo((Math.atan(2) * 180) / Math.PI, 4)
    // Corner cell (x+1, y-1) at 80 m: dz/dx = 1 and dz/dy = -1, gradient = hypot(1, 1).
    const corner = slopeDegrees(
      grid(3, 3, (x, y) => (x === 2 && y === 0 ? 80 : 0)),
      3,
      3,
      10,
    )
    expect(corner[1 * 3 + 1]).toBeCloseTo((Math.atan(Math.SQRT2) * 180) / Math.PI, 4)
  })

  it('matches atan of the gradient on a plane', () => {
    // 5 m rise per 10 m cell along x and 5 m along y: gradient = hypot(0.5, 0.5)
    const s = slopeDegrees(
      grid(5, 5, (x, y) => 5 * x + 5 * y),
      5,
      5,
      10,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo((Math.atan(Math.hypot(0.5, 0.5)) * 180) / Math.PI, 4)
  })

  it('scales with cell size', () => {
    const s = slopeDegrees(
      grid(5, 5, (x) => x * 10),
      5,
      5,
      20,
    )
    expect(s[2 * 5 + 2]).toBeCloseTo((Math.atan(0.5) * 180) / Math.PI, 4)
  })

  it('repeats the edge pixel so border cells stay finite', () => {
    const s = slopeDegrees(
      grid(3, 3, (x) => x * 10),
      3,
      3,
      10,
    )
    for (const v of s) expect(Number.isFinite(v)).toBe(true)
    // Edge column sees x-1 clamped to x, so the run is half as long: tan = 0.5.
    expect(s[1 * 3 + 0]).toBeCloseTo((Math.atan(0.5) * 180) / Math.PI, 4)
  })

  it('handles a single pixel', () => {
    expect(Array.from(slopeDegrees(new Float32Array([100]), 1, 1, 10))).toEqual([0])
  })

  it('throws when the grid size does not match', () => {
    expect(() => slopeDegrees(new Float32Array(5), 2, 2, 10)).toThrow()
  })
})

describe('slopeDegreesPadded', () => {
  it('uses the ring so border cells keep the full gradient', () => {
    // 3x3 area of a plane rising 10 m per 10 m cell along x, plus its ring: 5x5 values.
    const s = slopeDegreesPadded(
      grid(5, 5, (x) => x * 10),
      3,
      3,
      10,
    )
    for (const v of s) expect(v).toBeCloseTo(45, 4)
  })

  it('throws when the padded size does not match', () => {
    expect(() => slopeDegreesPadded(new Float32Array(9), 3, 3, 10)).toThrow()
  })
})
