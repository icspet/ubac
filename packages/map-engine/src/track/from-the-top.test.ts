import { describe, expect, it } from 'vitest'
import { MAP_MAX_PITCH } from '../camera'
import { TERRAIN_EXAGGERATION } from '../style'
import { type DrawnGround, linesOfColumns, type TopView, viewFromTop } from './from-the-top'
import { metresBetween } from './line'
import type { TrackLines, TrackPosition } from './track-layer'

const LNG = 0.65
const LAT = 42.6
/** Degrees of latitude of so many metres. */
const north = (metres: number) => LAT + metres / 111_320
/** A line going north, one point every 100 m, at the elevations given. */
const line = (...elevations: (number | undefined)[]): TrackPosition[] =>
  elevations.map((ele, i) =>
    ele === undefined ? [LNG, north(i * 100)] : [LNG, north(i * 100), ele],
  )

const none: DrawnGround = () => null
const view = (lines: TrackLines, ground = none, below?: number): TopView => {
  const found = viewFromTop(lines, ground, below)
  if (!found) throw new Error('no view')
  return found
}
/** Metres north of the start of `line`. */
const at = (point: [number, number]) => (point[1] - LAT) * 111_320
const DEGREES = 180 / Math.PI
const pitchOf = ({ from, to, fromAltitude, toAltitude }: TopView) =>
  Math.atan2(metresBetween(from, to), fromAltitude - toAltitude) * DEGREES
/** Degrees under the middle of the screen of a place `metres` north, at `altitude` as drawn. */
const under = (top: TopView, metres: number, altitude: number) =>
  pitchOf(top) - Math.atan2(metres - at(top.from), top.fromAltitude - altitude) * DEGREES

/** 1 km down from 3000 m, falling `drop` metres every 100 m. */
const slope = (drop: number) => line(...Array.from({ length: 11 }, (_, i) => 3000 - i * drop))
const descent = slope(57.7)
const DRAWN_TOP = 3000 * TERRAIN_EXAGGERATION

describe('viewFromTop', () => {
  it.each([10, 57.7, 100, 170])('puts the top under the middle, the line over it (%s)', (drop) => {
    const top = view([slope(drop)], none, 12)
    expect(under(top, 0, DRAWN_TOP)).toBeCloseTo(12, 0)
    // The first metres down are higher up the screen than the top: they are not hidden.
    for (const metres of [25, 100, 250]) {
      const altitude = (3000 - (metres / 100) * drop) * TERRAIN_EXAGGERATION
      expect(under(top, metres, altitude)).toBeLessThan(under(top, 0, DRAWN_TOP))
    }
    expect(at(top.from)).toBeLessThan(0)
    expect(pitchOf(top)).toBeLessThanOrEqual(MAP_MAX_PITCH)
  })

  it('tilts more over gentle ground than over steep', () => {
    expect(pitchOf(view([slope(10)]))).toBeGreaterThan(pitchOf(view([slope(100)])) + 15)
  })

  it('looks at the ground of the line in the middle of the screen', () => {
    const top = view([descent])
    const metres = Math.min(1000, Math.max(0, at(top.to)))
    expect(top.toAltitude).toBeCloseTo((3000 - metres * 0.577) * TERRAIN_EXAGGERATION, -1)
  })

  it('stands at the other end of a line recorded going up', () => {
    expect(view([[...descent].reverse()])).toEqual(view([descent]))
  })

  it('stands at the top in the middle and looks down the longer way', () => {
    const up = view([line(2000, 2100, 2200, 2100, 2000, 1900, 1800, 1700, 1600, 1500)])
    expect(at(up.from)).toBeLessThan(200)
    expect(at(up.to)).toBeGreaterThan(200)
    const reversed = view([line(1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200, 2100, 2000)])
    expect(at(reversed.from)).toBeGreaterThan(700)
    expect(at(reversed.to)).toBeLessThan(700)
  })

  it('keeps the start on the screen when the highest point is a few metres in', () => {
    // Up 2 m in the first 30, then down.
    const start: TrackPosition = [LNG, north(-30), 2998]
    const top = view([[start, ...descent]])
    expect(at(top.from)).toBeLessThan(-30)
    expect(under(top, -30, DRAWN_TOP)).toBeCloseTo(12, 0)
  })

  it('uses the segment with the highest point', () => {
    const low = line(1000, 900, 800)
    const high = descent.map(([, lat, ele]): TrackPosition => [0.7, lat, ele as number])
    expect(view([low, high]).to[0]).toBeCloseTo(0.7, 5)
  })

  it('gives nothing without elevations, or ones no ground has', () => {
    expect(viewFromTop([line(undefined, undefined)], none)).toBeNull()
    expect(viewFromTop([line(-9999, -9999)], none)).toBeNull()
    expect(viewFromTop([], none)).toBeNull()
  })

  it('gives nothing for a line of one place', () => {
    const place: TrackPosition = [LNG, LAT, 2000]
    expect(viewFromTop([[place, place]], none)).toBeNull()
  })

  it('takes the heights of the drawn terrain over those of the line', () => {
    expect(view([descent], () => 5000).fromAltitude).toBeGreaterThanOrEqual(5030)
  })

  /** The fall of the descent as drawn, with what `extra` adds to it. */
  const terrain =
    (extra: (metres: number) => number): DrawnGround =>
    (_, lat) => {
      const metres = at([LNG, lat])
      return (3000 - Math.max(0, metres) * 0.577) * TERRAIN_EXAGGERATION + extra(metres)
    }

  it('stands over ground that rises behind the top', () => {
    const top = view(
      [descent],
      terrain((metres) => (metres < -10 ? 300 : 0)),
    )
    expect(top.fromAltitude).toBeGreaterThanOrEqual(DRAWN_TOP + 300 + 30)
  })

  it('passes 10 m over a ridge between the camera and the line', () => {
    const ridge = terrain((metres) => Math.max(0, 100 - 2 * Math.abs(metres + 50)))
    const top = view([descent], ridge)
    expect(top.fromAltitude).toBeGreaterThan(
      view(
        [descent],
        terrain(() => 0),
      ).fromAltitude,
    )
    // To the top itself, at every place checked.
    for (let i = 1; i <= 64; i++) {
      const t = (i / 64) * 0.6
      const sight = top.fromAltitude + (DRAWN_TOP - top.fromAltitude) * t
      const lat = top.from[1] + (LAT - top.from[1]) * t
      expect(sight).toBeGreaterThanOrEqual((ridge(LNG, lat) as number) + 10 - 1e-6)
    }
  })

  it('does not put the middle of the screen on the face of a step in the terrain', () => {
    // Fine terrain that falls as the line does, and coarse terrain 1300 m over it from 900 m on.
    const ground: DrawnGround = (_, lat) => {
      const metres = at([LNG, lat])
      return DRAWN_TOP - metres * 0.577 * TERRAIN_EXAGGERATION + (metres > 900 ? 1300 : 0)
    }
    // Wherever the top is asked for: one of these rays meets the face.
    for (let below = 5; below <= 35; below += 1) {
      const top = view([descent], ground, below)
      expect(Math.abs((ground(...top.to) ?? 0) - top.toAltitude), `${below}`).toBeLessThan(10)
      expect(under(top, 0, DRAWN_TOP), `${below}`).toBeGreaterThan(0)
    }
  })

  it('does not tilt past the limit of the map', () => {
    const flat = line(2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000)
    expect(pitchOf(view([flat], none, 60))).toBeLessThanOrEqual(MAP_MAX_PITCH + 1e-6)
  })
})

describe('linesOfColumns', () => {
  it('splits the columns by segment and leaves out unknown elevations', () => {
    const column = (segment: number, elevation: number | null) => ({
      lng: LNG,
      lat: LAT,
      segment,
      elevation,
    })
    expect(linesOfColumns([column(0, 10), column(0, null), column(2, 20)])).toEqual([
      [
        [LNG, LAT, 10],
        [LNG, LAT],
      ],
      [[LNG, LAT, 20]],
    ])
  })
})
