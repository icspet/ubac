import { describe, expect, it } from 'vitest'
import type { TrackPoint } from './parse-gpx'
import { uphillBearing } from './uphill'

/** A zigzag over a plane that rises `gradeEast` and `gradeNorth` metres a metre. */
function face(gradeEast: number, gradeNorth: number): TrackPoint[][] {
  return [
    Array.from({ length: 60 }, (_, i) => {
      const east = Math.sin(i / 5) * 200
      const north = i * 20
      return {
        lng: 0.65 + east / (111_320 * Math.cos((42.6 * Math.PI) / 180)),
        lat: 42.6 + north / 111_320,
        ele: 2500 + east * gradeEast + north * gradeNorth,
      }
    }),
  ]
}

describe('uphillBearing', () => {
  it.each([
    ['a north face', 0, -0.6, 180],
    ['a south face', 0, 0.6, 0],
    ['a west face', 0.6, 0, 90],
    ['an east face', -0.6, 0, 270],
  ])('points up %s', (_, east, north, bearing) => {
    expect(Math.round(uphillBearing(face(east, north)) ?? Number.NaN) % 360).toBe(bearing)
  })

  it('follows a straight line, which fixes only the slope along it', () => {
    const bearing = uphillBearing([
      [
        { lng: 0.65, lat: 42.6, ele: 3000 },
        { lng: 0.65, lat: 42.61, ele: 2500 },
      ],
    ])
    expect(bearing).toBeCloseTo(180, 0)
  })

  it('says nothing without elevations, on flat ground or in one place', () => {
    expect(uphillBearing(face(0, 0))).toBeNull()
    expect(
      uphillBearing([face(0, -0.6)[0]?.map(({ lng, lat }) => ({ lng, lat })) ?? []]),
    ).toBeNull()
    const here = { lng: 0.65, lat: 42.6, ele: 3000 }
    expect(uphillBearing([[here, { ...here, ele: 3100 }]])).toBeNull()
  })
})
