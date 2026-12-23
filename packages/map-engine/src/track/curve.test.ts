import { describe, expect, it } from 'vitest'
import { CURVE_AMOUNT, curveLines, GPX_MAX_DEVIATION } from './curve'
import { metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

const DEGREE = 111_195
/** `[lng, lat]` this many metres east and north of 42° on the Greenwich meridian. */
const m = (east: number, north: number): TrackPosition => [
  east / (DEGREE * Math.cos((42 * Math.PI) / 180)),
  42 + north / DEGREE,
]
const flat = ([lng, lat]: TrackPosition): [number, number] => [
  lng * DEGREE * Math.cos((42 * Math.PI) / 180),
  (lat - 42) * DEGREE,
]

/** Metres from a point to the nearest of the straight segments. */
function off(point: TrackPosition, line: TrackPosition[]): number {
  const [x, y] = flat(point)
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = flat(line[i - 1] as TrackPosition)
    const [bx, by] = flat(line[i] as TrackPosition)
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy))
  }
  return best
}

const widest = (curve: TrackLines, line: TrackPosition[]) =>
  Math.max(...(curve[0] ?? []).map((p) => off(p, line)))
const includes = (curve: TrackPosition[], [lng, lat]: TrackPosition) =>
  curve.some((p) => p[0] === lng && p[1] === lat)

const ZIGZAG = [m(0, 0), m(200, -100), m(0, -200), m(200, -300)]

describe('curveLines', () => {
  it('goes through every point, and leaves the straight lines a little', () => {
    const [curve = []] = curveLines([ZIGZAG])
    for (const point of ZIGZAG) expect(includes(curve, point)).toBe(true)
    expect(curve.length).toBeGreaterThan(ZIGZAG.length)
    expect(widest([curve], ZIGZAG)).toBeGreaterThan(2)
    // Never more than a small part of the stretch it rounds.
    expect(widest([curve], ZIGZAG)).toBeLessThan(0.16 * metresBetween(m(0, 0), m(200, -100)))
  })

  it('bends more with a larger amount, and not at all with none', () => {
    expect(curveLines([ZIGZAG], Infinity, 0)).toEqual([ZIGZAG])
    const subtle = widest(curveLines([ZIGZAG], Infinity, CURVE_AMOUNT), ZIGZAG)
    expect(widest(curveLines([ZIGZAG], Infinity, 1), ZIGZAG)).toBeGreaterThan(subtle)
  })

  it('keeps two points straight and a repeated point harmless', () => {
    const two = [m(0, 0), m(500, 0)]
    expect(curveLines([two])).toEqual([two])
    const repeated = [ZIGZAG[0], ZIGZAG[0], ZIGZAG[1], ZIGZAG[1], ZIGZAG[2]] as TrackPosition[]
    expect(curveLines([repeated])).toEqual(curveLines([ZIGZAG.slice(0, 3)]))
    expect(
      curveLines([[m(0, 0), m(0, 0)]])
        .flat(2)
        .every(Number.isFinite),
    ).toBe(true)
  })

  it('does not overshoot or loop at sharp turns and uneven spacing', () => {
    // A hairpin, a reversal onto itself, and a 5 m stretch between two long ones.
    for (const line of [
      [m(0, 0), m(1000, 0), m(0, 20)],
      [m(0, 0), m(300, 0), m(0, 0)],
      [m(0, 0), m(1000, 0), m(1000, 5), m(0, 5)],
    ]) {
      const [curve = []] = curveLines([line], Infinity, 1)
      expect(curve.flat().every(Number.isFinite)).toBe(true)
      for (let i = 1; i < line.length; i++) {
        const span = metresBetween(line[i - 1] as TrackPosition, line[i] as TrackPosition)
        const from = curve.findIndex((p) => includes([p], line[i - 1] as TrackPosition))
        const to = curve.findIndex((p, k) => k > from && includes([p], line[i] as TrackPosition))
        for (const p of curve.slice(from, to + 1)) {
          expect(off(p, line.slice(i - 1, i + 1))).toBeLessThanOrEqual(0.16 * span)
        }
      }
    }
  })

  it('never joins separate segments', () => {
    const other = [m(5000, 0), m(5200, -100), m(5000, -200)]
    expect(curveLines([ZIGZAG, other])).toEqual([...curveLines([ZIGZAG]), ...curveLines([other])])
  })

  it('leaves a stretch across the antimeridian straight, as it was', () => {
    const line: TrackPosition[] = [
      [179.99, 0],
      [179.999, 0.001],
      [-179.999, 0.002],
      [-179.99, 0.001],
    ]
    const [curve = []] = curveLines([line])
    const at = curve.findIndex((p) => p[0] === 179.999)
    expect(curve[at + 1]).toEqual([-179.999, 0.002])
    for (const [lng, lat] of curve) {
      expect(Math.abs(lng)).toBeGreaterThan(179.98)
      expect(Math.abs(lat)).toBeLessThan(0.01)
    }
  })

  it(`stays within ${GPX_MAX_DEVIATION} m of a recorded track`, () => {
    const curve = curveLines([ZIGZAG], GPX_MAX_DEVIATION, 1)
    expect(widest(curve, ZIGZAG)).toBeLessThanOrEqual(GPX_MAX_DEVIATION + 0.01)
    expect(widest(curve, ZIGZAG)).toBeGreaterThan(1)
  })
})
