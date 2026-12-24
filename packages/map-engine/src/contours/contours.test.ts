import { describe, expect, it } from 'vitest'
import { contourInterval, type Point, traceContours } from './contours'

const SIZE = 41

const grid = (elevation: (x: number, y: number) => number) => {
  const out = new Float32Array(SIZE * SIZE)
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) out[y * SIZE + x] = elevation(x, y)
  }
  return out
}

const closed = (line: Point[]) => String(line[0]) === String(line.at(-1))
const onBorder = ([x, y]: Point) => x === 0 || y === 0 || x === SIZE - 1 || y === SIZE - 1

describe('contourInterval', () => {
  it('has no lines from far away, 100 m lines further in and 20 m lines close up', () => {
    expect(contourInterval(11)).toBeUndefined()
    expect(contourInterval(12)).toEqual({ interval: 100, index: 500 })
    expect(contourInterval(13)).toEqual({ interval: 100, index: 500 })
    expect(contourInterval(14)).toEqual({ interval: 20, index: 100 })
    expect(contourInterval(17)).toEqual({ interval: 20, index: 100 })
  })
})

describe('traceContours', () => {
  it('draws the rings of a cone, one closed line per level, at its radius', () => {
    const lines = traceContours(
      grid((x, y) => 1000 - 10 * Math.hypot(x - 20, y - 20)),
      SIZE,
      50,
    )
    const inner = lines.filter((l) => l.level === 900 || l.level === 950)
    expect(inner).toHaveLength(2)
    for (const { level, points } of inner) {
      expect(closed(points)).toBe(true)
      for (const [x, y] of points) {
        expect(Math.hypot(x - 20, y - 20)).toBeCloseTo((1000 - level) / 10, 0)
      }
    }
  })

  it('draws straight lines across a plane, from edge to edge, where the level is', () => {
    const lines = traceContours(
      grid((x) => 1000 + 7 * x),
      SIZE,
      100,
    )
    expect(lines.map((l) => l.level)).toEqual([1100, 1200])
    for (const { level, points } of lines) {
      for (const [x] of points) expect(x).toBeCloseTo((level - 1000) / 7, 5)
      expect(onBorder(points[0] as Point)).toBe(true)
      expect(onBorder(points.at(-1) as Point)).toBe(true)
    }
  })

  it('keeps the two arms of a saddle apart', () => {
    const lines = traceContours(
      grid((x, y) => 1005 + (x - 20) * (y - 20)),
      SIZE,
      1000,
    )
    expect(lines.map((l) => l.level)).toEqual([1000, 1000])
    for (const { points } of lines) {
      const sides = new Set(points.map(([x]) => Math.sign(x - 20)))
      // Each arm stays on its own side: the lines never cross.
      expect(sides.size).toBe(1)
    }
  })

  it('follows the edge of a flat area exactly at a level, and draws nothing inside it', () => {
    const lines = traceContours(
      grid((x) => (x < 20 ? 900 + 5 * x : 1000)),
      SIZE,
      1000,
    )
    expect(lines).toHaveLength(1)
    for (const [x] of lines[0]?.points ?? []) expect(x).toBe(20)
    expect(
      traceContours(
        grid(() => 1000),
        SIZE,
        100,
      ),
    ).toEqual([])
  })

  it('draws nothing where there is no data, and never a line at 0 m', () => {
    const holed = traceContours(
      grid((x) => (x > 10 && x < 20 ? Number.NaN : 1000 + 7 * x)),
      SIZE,
      50,
    )
    expect(holed.length).toBeGreaterThan(0)
    for (const { points } of holed) {
      for (const [x] of points) expect(x <= 10 || x >= 20).toBe(true)
    }
    const coast = traceContours(
      grid((x) => x - 20),
      SIZE,
      100,
    )
    expect(coast).toEqual([])
  })
})
