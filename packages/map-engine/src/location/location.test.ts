import { describe, expect, it } from 'vitest'
import { accuracyRing, LOCATION_ZOOM, locationCamera, locationReach } from './location'

const position = { lng: 0.657123, lat: 42.636789, accuracy: 20 }
/** Metres between two points, near enough at these sizes. */
const metres = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180), (a[1] - b[1]) * 111_320)

describe('locationCamera', () => {
  it('centres on the position rounded to 0.01 degrees', () => {
    expect(locationCamera(position).center).toEqual([0.66, 42.64])
  })

  it('gives the same camera for every position of one rounded cell', () => {
    const near = { ...position, lng: 0.6649, lat: 42.6351 }
    expect(locationCamera(near)).toEqual(locationCamera(position))
  })

  it('goes to one zoom with a good accuracy', () => {
    expect(locationCamera(position).zoom).toBe(LOCATION_ZOOM)
  })

  it('stays further out with a poor one, and never past the minimum', () => {
    const poor = locationCamera({ ...position, accuracy: 5000 }).zoom
    expect(poor).toBeLessThan(LOCATION_ZOOM)
    expect(locationCamera({ ...position, accuracy: 20_000 }).zoom).toBeLessThan(poor)
    expect(locationCamera({ ...position, accuracy: 5_000_000 }).zoom).toBe(5)
  })

  it('keeps the exact point close enough to the centre for the smallest screen', () => {
    // Worst case: half a cell each way. At zoom 12 a pixel is some 14 m here, and the
    // smallest screen has 160 px from its centre to its edge.
    const corner: [number, number] = [0.6649999, 42.6449999]
    const { center, zoom } = locationCamera({ ...position, lng: corner[0], lat: corner[1] })
    const perPixel = (40_075_016 * Math.cos((center[1] * Math.PI) / 180)) / (512 * 2 ** zoom)
    expect(metres(center, corner) / perPixel).toBeLessThan(60)
  })
})

describe('locationReach', () => {
  const at = (lat: number) => locationReach(locationCamera({ ...position, lat }))

  it('covers the rounding of the centre and the dot itself', () => {
    // Half a cell is some 40 px up and down at zoom 12 in the Pyrenees, and the dot some 12.
    expect(at(42.64)).toBeCloseTo(51, 0)
  })

  it('grows towards the north, where a degree takes more pixels', () => {
    expect(at(70)).toBeGreaterThan(at(60) + 20)
    expect(at(60)).toBeGreaterThan(at(42.64))
  })
})

describe('accuracyRing', () => {
  it('is a closed ring at the given distance from the position', () => {
    const ring = accuracyRing(position.lng, position.lat, 500)
    expect(ring.length).toBeGreaterThan(32)
    expect(ring.at(-1)).toEqual(ring[0])
    for (const point of ring) {
      expect(metres([position.lng, position.lat], point)).toBeCloseTo(500, -1)
    }
  })
})
