import { describe, expect, it } from 'vitest'
import { sunPosition } from './position'

// JPL Horizons (https://ssd.jpl.nasa.gov/horizons), airless apparent azimuth and elevation, read
// on 2026-12-24. Spec 016, SC-002 asks for ten cases within 0.1 degrees.
const ANETO: [number, number] = [0.65, 42.63]
const CHAMONIX: [number, number] = [6.87, 45.92]
const PUBLISHED: [[number, number], string, number, number][] = [
  [ANETO, '2026-12-21T08:00Z', 128.029271, 4.578198],
  [ANETO, '2026-12-21T12:00Z', 181.137637, 23.922569],
  [ANETO, '2026-12-21T15:30Z', 228.16422, 7.528364],
  [ANETO, '2027-03-20T07:00Z', 99.573652, 9.918218],
  [ANETO, '2027-03-20T12:00Z', 178.184478, 47.215445],
  [ANETO, '2027-06-21T05:00Z', 63.046735, 5.575506],
  [ANETO, '2027-06-21T12:00Z', 180.578874, 70.805634],
  [CHAMONIX, '2026-12-21T08:00Z', 132.867239, 5.836063],
  [CHAMONIX, '2027-01-15T11:00Z', 169.455906, 22.289301],
  [CHAMONIX, '2027-02-10T15:00Z', 228.755509, 15.717777],
  [CHAMONIX, '2027-04-10T17:30Z', 274.939885, 6.438287],
  [CHAMONIX, '2028-02-29T09:00Z', 133.899805, 24.965468],
]

describe('sunPosition', () => {
  it.each(PUBLISHED)(
    'is within 0.1 degrees of JPL Horizons at %s, %s',
    (place, at, azimuth, altitude) => {
      const sun = sunPosition(new Date(at), ...place)
      expect(Math.abs(sun.airless - altitude)).toBeLessThan(0.1)
      expect(Math.abs(sun.azimuth - azimuth)).toBeLessThan(0.1)
    },
  )

  it('is lifted by the air near the horizon, and hardly at all high up', () => {
    const low = sunPosition(new Date('2026-12-21T08:00Z'), ...ANETO)
    expect(low.altitude - low.airless).toBeGreaterThan(0.1)
    expect(low.altitude - low.airless).toBeLessThan(0.25)
    const high = sunPosition(new Date('2027-06-21T12:00Z'), ...ANETO)
    expect(high.altitude - high.airless).toBeLessThan(0.01)
  })

  it('is down at night', () => {
    expect(sunPosition(new Date('2026-12-21T23:00Z'), ...ANETO).altitude).toBeLessThan(-30)
  })
})
