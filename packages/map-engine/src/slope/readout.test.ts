import { describe, expect, it } from 'vitest'
import { pointMoved, readoutAnnouncement } from './readout'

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

describe('readoutAnnouncement', () => {
  it('reads elevation and slope with units', () => {
    expect(readoutAnnouncement({ elevation: 3404.2, slope: 32.94 })).toBe(
      'Elevation 3,404 m. Slope 32.9°.',
    )
  })

  it('says there is no data instead of numbers', () => {
    expect(readoutAnnouncement(undefined)).toBe('No data for this point.')
  })

  it('never calls the ground safe', () => {
    for (const slope of [0, 12, 29.96, 50]) {
      expect(readoutAnnouncement({ elevation: 100, slope })).not.toMatch(/safe|segur|risk-free/i)
    }
  })
})
