import { describe, expect, it } from 'vitest'
import { formatReadingElevation, pointMoved, readoutAnnouncement } from './readout'

describe('pointMoved', () => {
  it('is false for the same point and for a shift under the threshold', () => {
    expect(pointMoved({ lng: 0.6563, lat: 42.6314 }, { lng: 0.6563, lat: 42.6314 })).toBe(false)
    // About 1 m north.
    expect(pointMoved({ lng: 0.6563, lat: 42.6314 }, { lng: 0.6563, lat: 42.63141 })).toBe(false)
  })

  it('is true when coarse terrain put the point hundreds of metres away', () => {
    // About 1 km north: the Aneto case, where the ray hit the wrong place.
    expect(pointMoved({ lng: 0.6563, lat: 42.6314 }, { lng: 0.6563, lat: 42.6404 })).toBe(true)
  })

  it('measures east-west shifts by the cosine of the latitude', () => {
    // 0.0002 degrees of longitude at 60 N is about 11 m.
    expect(pointMoved({ lng: 10, lat: 60 }, { lng: 10.0002, lat: 60 })).toBe(true)
    // The same shift at the pole is nothing.
    expect(pointMoved({ lng: 10, lat: 89.9999 }, { lng: 10.0002, lat: 89.9999 })).toBe(false)
  })
})

describe('formatReadingElevation', () => {
  it('writes whole metres as the peak labels do, with no thousands separator', () => {
    expect(formatReadingElevation(3230.4)).toBe('3230 m')
  })

  it('keeps sea level and ground below it', () => {
    expect(formatReadingElevation(-0.2)).toBe('0 m')
    expect(formatReadingElevation(-12.6)).toBe('-13 m')
  })
})

describe('readoutAnnouncement', () => {
  it('reads elevation and slope with units', () => {
    expect(readoutAnnouncement({ elevation: 3404.2, slope: 32.94 })).toBe(
      'Elevation 3404 m. Slope 32.9°.',
    )
  })

  it('says there is no data instead of numbers', () => {
    expect(readoutAnnouncement(undefined)).toBe('No data for this point.')
  })

  it('says what did not load, and gives no slope', () => {
    expect(readoutAnnouncement('failed')).toBe('The terrain here could not be read.')
    expect(readoutAnnouncement({ elevation: 3404.2, slope: null })).toBe(
      'Elevation 3404 m. Slope unknown. Part of the terrain here could not be read.',
    )
  })

  it('never calls the ground safe', () => {
    for (const slope of [0, 12, 29.96, 50]) {
      expect(readoutAnnouncement({ elevation: 100, slope })).not.toMatch(/safe|segur|risk-free/i)
    }
  })
})
