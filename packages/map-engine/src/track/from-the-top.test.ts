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
const view = (lines: TrackLines, ground = none, lift = 0): TopView => {
  const found = viewFromTop(lines, ground, lift)
  if (!found) throw new Error('no view')
  return found
}
/** Metres north of the start of `line`. */
const at = (point: [number, number]) => (point[1] - LAT) * 111_320
const pitchOf = ({ from, to, fromAltitude, toAltitude }: TopView) =>
  (Math.atan2(metresBetween(from, to), fromAltitude - toAltitude) * 180) / Math.PI

/** 1 km down from 3000 m at 30°. */
const descent = line(...Array.from({ length: 11 }, (_, i) => 3000 - i * 57.7))

describe('viewFromTop', () => {
  it('stands behind and above the start of a descent, looking down it', () => {
    const top = view([descent])
    expect(at(top.from)).toBeCloseTo(-60, 0)
    expect(top.fromAltitude).toBeCloseTo(3000 * TERRAIN_EXAGGERATION + 60, 5)
    expect(at(top.to)).toBeCloseTo(500, 0)
    expect(top.toAltitude).toBeCloseTo((3000 - 5 * 57.7) * TERRAIN_EXAGGERATION, 0)
    expect(pitchOf(top)).toBeGreaterThan(45)
    expect(pitchOf(top)).toBeLessThan(MAP_MAX_PITCH)
  })

  it('stands at the other end of a line recorded going up', () => {
    const top = view([[...descent].reverse()])
    expect(at(top.from)).toBeCloseTo(-60, 0)
    expect(at(top.to)).toBeCloseTo(500, 0)
  })

  it('stands at the top in the middle and looks down the longer way', () => {
    const top = view([line(2000, 2100, 2200, 2100, 2000, 1900, 1800, 1700, 1600, 1500)])
    expect(at(top.from)).toBeCloseTo(140, 0)
    expect(at(top.to)).toBeCloseTo(550, 0)
    const reversed = view([line(1500, 1600, 1700, 1800, 1900, 2000, 2100, 2200, 2100, 2000)])
    expect(at(reversed.from)).toBeCloseTo(760, 0)
    expect(at(reversed.to)).toBeCloseTo(350, 0)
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
    expect(
      viewFromTop(
        [
          [
            [LNG, LAT, 2000],
            [LNG, LAT, 2000],
          ],
        ],
        none,
      ),
    ).toBeNull()
  })

  it('takes the heights of the drawn terrain over those of the line', () => {
    const top = view([descent], () => 5000)
    expect(top.fromAltitude).toBeGreaterThanOrEqual(5060)
  })

  it('stands over ground that rises behind the top', () => {
    // A summit behind, 300 drawn metres over the start of the line.
    const behind: DrawnGround = (_, lat) =>
      (3000 - Math.max(0, at([LNG, lat])) * 0.577) * TERRAIN_EXAGGERATION +
      (lat < LAT - 10 / 111_320 ? 300 : 0)
    const top = view([descent], behind)
    expect(top.fromAltitude).toBeGreaterThanOrEqual(3000 * TERRAIN_EXAGGERATION + 300 + 30)
  })

  it('rises to see over a ridge between the camera and the line', () => {
    const ridge: DrawnGround = (_, lat) => {
      const metres = at([LNG, lat])
      const fall = (3000 - Math.max(0, metres) * 0.577) * TERRAIN_EXAGGERATION
      // As steep as a rock step, not a wall: the terrain is read every few metres.
      return fall + Math.max(0, 100 - Math.abs(metres - 150))
    }
    const top = view([descent], ridge)
    // The straight line from the camera to what it looks at passes over the ridge.
    for (let t = 0; t <= 0.6; t += 0.01) {
      const lat = top.from[1] + (top.to[1] - top.from[1]) * t
      const sight = top.fromAltitude + (top.toAltitude - top.fromAltitude) * t
      expect(sight).toBeGreaterThan(ridge(LNG, lat) as number)
    }
  })

  it('goes higher instead of tilting past the limit of the map over level ground', () => {
    const top = view([line(2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000)])
    expect(pitchOf(top)).toBeCloseTo(MAP_MAX_PITCH, 1)
    expect(top.fromAltitude).toBeGreaterThan(2000 * TERRAIN_EXAGGERATION + 60)
  })

  it('looks above the point by the lift, from the same place, at ground further on', () => {
    // 30 degrees down for 500 m, then level.
    const ground: DrawnGround = (_, lat) =>
      (3000 - Math.min(500, Math.max(0, at([LNG, lat]))) * 0.577) * TERRAIN_EXAGGERATION
    const level = view([descent], ground)
    const lifted = view([descent], ground, 8)
    expect(lifted.from).toEqual(level.from)
    expect(lifted.fromAltitude).toBe(level.fromAltitude)
    expect(pitchOf(lifted)).toBeCloseTo(pitchOf(level) + 8, 0)
    expect(at(lifted.to)).toBeGreaterThan(at(level.to))
    expect(lifted.toAltitude).toBeCloseTo(ground(...lifted.to) as number, -1)
    expect(pitchOf(view([descent], ground, 80))).toBeLessThanOrEqual(MAP_MAX_PITCH)
  })

  it('does not lift where the higher ray meets no known ground', () => {
    expect(view([descent], none, 8)).toEqual(view([descent]))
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
