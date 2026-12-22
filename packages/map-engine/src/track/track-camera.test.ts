import { describe, expect, it } from 'vitest'
import { cameraForTrack } from './track-camera'

const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }
const inset = { top: 80, right: 40, bottom: 90, left: 40 }

/** About 300 m, 60 km and 0 m. */
const short: [number, number][][] = [
  [
    [0.65, 42.63],
    [0.653, 42.632],
  ],
]
const long: [number, number][][] = [
  [
    [0.2, 42.6],
    [0.9, 42.75],
  ],
]
const onePlace: [number, number][][] = [
  [
    [0.65, 42.63],
    [0.65, 42.63],
  ],
]

describe('cameraForTrack', () => {
  it.each([desktop, phone])('frames a short track at the closest zoom, z15 ($width px)', (size) => {
    const camera = cameraForTrack(short, size, inset, 0, false)
    expect(camera.zoom).toBe(15)
    expect(camera.pitch).toBe(55)
    expect(camera.duration).toBe(2400)
    expect(camera.center[0]).toBeCloseTo(0.6515, 3)
    expect(camera.center[1]).toBeCloseTo(42.631, 2)
  })

  it('frames a long track whole, further out on a phone', () => {
    const wide = cameraForTrack(long, desktop, inset, 0, false)
    const narrow = cameraForTrack(long, phone, inset, 0, false)
    expect(wide.zoom).toBeGreaterThan(9)
    expect(wide.zoom).toBeLessThan(12)
    expect(narrow.zoom).toBeLessThan(wide.zoom - 1)
    // At the zoom it chose, the 0.7 degrees are no wider than the room between the insets.
    const px = (0.7 / 360) * 512 * 2 ** narrow.zoom
    expect(px).toBeLessThanOrEqual(390 - 80)
    expect(px).toBeGreaterThan((390 - 80) / 2)
  })

  it('does not zoom past z15 on a track that never moves', () => {
    for (const size of [desktop, phone]) {
      const camera = cameraForTrack(onePlace, size, inset, 0, false)
      expect(camera.zoom).toBe(15)
      expect(camera.center[0]).toBeCloseTo(0.65, 4)
      expect(camera.center[1]).toBeCloseTo(42.63, 3)
    }
  })

  it('fits the line as the map is turned', () => {
    const north = cameraForTrack(long, phone, inset, 0, false)
    const east = cameraForTrack(long, phone, inset, 90, false)
    // East up: the long side now runs down the tall screen.
    expect(east.zoom).toBeGreaterThan(north.zoom + 0.5)
  })

  it('jumps under reduced motion', () => {
    expect(cameraForTrack(short, desktop, inset, 0, true).duration).toBe(0)
  })

  it('handles a 200,000 point line', () => {
    const many: [number, number][][] = [
      Array.from({ length: 200_000 }, (_, i) => [0.1 + i * 1e-6, 42 + i * 1e-6]),
    ]
    expect(cameraForTrack(many, desktop, inset, 0, false).zoom).toBeGreaterThan(9)
  })
})
