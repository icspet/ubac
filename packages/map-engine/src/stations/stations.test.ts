import { describe, expect, it } from 'vitest'
import { ageOf, cleanName, currentStations, latestByStation, nearestStation } from './stations'

const NOW = Date.parse('2026-12-28T12:00:00Z')
const HOUR = 3_600_000

const reading = (over: object = {}) => ({
  id: 'meteocat:Z1',
  source: 'meteocat' as const,
  name: 'Bonaigua',
  lat: 42.6,
  lon: 1,
  altitude: 2262,
  depthCm: 40,
  time: NOW - HOUR,
  ...over,
})

describe('the age of a reading', () => {
  it('is fresh under 24 h, old up to 48 h and gone after', () => {
    expect(ageOf(NOW - 24 * HOUR + 1, NOW)).toBe('fresh')
    expect(ageOf(NOW - 24 * HOUR, NOW)).toBe('old')
    expect(ageOf(NOW - 48 * HOUR, NOW)).toBe('old')
    expect(ageOf(NOW - 48 * HOUR - 1, NOW)).toBe('gone')
  })

  it('leaves out what is over 48 h old', () => {
    const list = [reading(), reading({ id: 'b', time: NOW - 49 * HOUR })]
    expect(currentStations(list, NOW).map((s) => s.id)).toEqual(['meteocat:Z1'])
  })
})

describe('the last reading of each station', () => {
  it('takes the latest, whatever the order, with its name', () => {
    const [station] = latestByStation(
      [
        reading({ time: NOW - 2 * HOUR, depthCm: 41 }),
        reading({ time: NOW - HOUR, depthCm: 39, name: 'New name' }),
        reading({ time: NOW - 3 * HOUR, depthCm: 42 }),
      ],
      NOW,
    )
    expect(station).toMatchObject({ depthCm: 39, name: 'New name' })
  })

  it('keeps a zero', () => {
    expect(latestByStation([reading({ depthCm: 0 })], NOW)[0]?.depthCm).toBe(0)
  })

  it.each([Number.NaN, -1, 1001, Number.POSITIVE_INFINITY])(
    'counts a depth of %s as an empty box, and keeps the reading before',
    (depthCm) => {
      const found = latestByStation(
        [reading({ time: NOW - 2 * HOUR, depthCm: 30 }), reading({ depthCm })],
        NOW,
      )
      expect(found.map((s) => s.depthCm)).toEqual([30])
    },
  )

  it('takes a reading up to an hour ahead of the clock, and no further', () => {
    const before = reading({ depthCm: 30 })
    const ahead = (ms: number) =>
      latestByStation([before, reading({ time: NOW + ms, depthCm: 50 })], NOW)[0]?.depthCm
    expect(ahead(HOUR)).toBe(50)
    expect(ahead(HOUR + 1)).toBe(30)
  })

  it('leaves out a station with no place or a reading with no time', () => {
    expect(latestByStation([reading({ lat: Number.NaN })], NOW)).toEqual([])
    expect(latestByStation([reading({ lon: Number.NaN })], NOW)).toEqual([])
    expect(latestByStation([reading({ time: Number.NaN })], NOW)).toEqual([])
  })
})

describe('station names', () => {
  it.each([
    ['SUPER DEVOLUY_NIVO', 'SUPER DEVOLUY'],
    ['REALLON _NIVO', 'REALLON'],
    ['SUPER DEVOLUY_NIVO2', 'SUPER DEVOLUY'],
    ['CHATEL NIVO', 'CHATEL'],
    ['VAUJANY-NIVO', 'VAUJANY'],
    ['CAUTERETS_LYS', 'CAUTERETS LYS'],
    ['Bonaigua (2.262 m)', 'Bonaigua'],
    ["Cadí Nord (2.145 m) - Prat d'Aguiló", "Cadí Nord - Prat d'Aguiló"],
    ['Les Aillons (Margeriaz)', 'Les Aillons (Margeriaz)'],
  ])('writes %s as %s', (from, to) => {
    expect(cleanName(from)).toBe(to)
  })
})

describe('the station under a tap', () => {
  const points = [
    { id: 'a', x: 100, y: 100 },
    { id: 'b', x: 140, y: 100 },
  ]
  it('is the nearest within the reach', () => {
    expect(nearestStation(points, { x: 123, y: 100 }, 24)?.id).toBe('b')
    expect(nearestStation(points, { x: 100, y: 124 }, 24)?.id).toBe('a')
    expect(nearestStation(points, { x: 100, y: 125 }, 24)).toBeUndefined()
    expect(nearestStation([], { x: 0, y: 0 }, 24)).toBeUndefined()
  })
})
