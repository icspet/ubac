import { describe, expect, it } from 'vitest'
import { backInRoom, cameraForTrack } from './track-camera'
import type { TrackLines } from './track-layer'

const desktop = { width: 1440, height: 900 }
const phone = { width: 390, height: 844 }
const inset = { top: 80, right: 40, bottom: 90, left: 40 }

/** About 300 m, 60 km and 0 m. */
const short: TrackLines = [
  [
    [0.65, 42.63],
    [0.653, 42.632],
  ],
]
const long: TrackLines = [
  [
    [0.2, 42.6],
    [0.9, 42.75],
  ],
]
const onePlace: TrackLines = [
  [
    [0.65, 42.63],
    [0.65, 42.63],
  ],
]

const north = { bearing: 0 }

describe('cameraForTrack', () => {
  it('frames a line on a flat map when asked to', () => {
    const flat = cameraForTrack(long, desktop, inset, { bearing: 0, pitch: 0 }, false)
    expect(flat.pitch).toBe(0)
    expect(flat.center[0]).toBeCloseTo(0.55, 2)
    expect(flat.zoom).toBeGreaterThan(8)
  })

  it('turns to look up the slope', () => {
    expect(cameraForTrack(long, desktop, inset, { bearing: 40 }, false).bearing).toBe(40)
    const turned = cameraForTrack(long, phone, inset, { bearing: 40, uphill: 180 }, false)
    expect(turned.bearing).toBe(180)
  })

  it('stands further back from a face than from flat ground of the same size', () => {
    // 5 km going north, climbing 3 km when `rise` is 1.
    const line = (rise: number): TrackLines => [
      Array.from({ length: 50 }, (_, i) => [0.65, 42.6 + i * 0.001, 1000 + i * 60 * rise]),
    ]
    const flat = cameraForTrack(line(0), desktop, inset, north, false)
    const face = cameraForTrack(line(1), desktop, inset, north, false)
    expect(face.zoom).toBeLessThan(flat.zoom - 0.3)
  })

  it('gives a place on the map for huge elevations', () => {
    const huge: TrackLines = [
      [
        [0.65, 42.6, 1.7e299],
        [0.66, 42.61, 2.7e299],
        [0.67, 42.6, 2.6e298],
      ],
    ]
    const camera = cameraForTrack(huge, desktop, inset, north, false)
    for (const n of [...camera.center, camera.zoom]) expect(Number.isFinite(n)).toBe(true)
  })

  it('ignores elevations no ground has', () => {
    const wild: TrackLines = [
      [
        [0.65, 42.6, -32768],
        [0.66, 42.62, 1e300],
      ],
    ]
    const flat: TrackLines = [
      [
        [0.65, 42.6],
        [0.66, 42.62],
      ],
    ]
    expect(cameraForTrack(wild, desktop, inset, north, false)).toEqual(
      cameraForTrack(flat, desktop, inset, north, false),
    )
  })

  it.each([desktop, phone])('frames a short track at the closest zoom, z15 ($width px)', (size) => {
    const camera = cameraForTrack(short, size, inset, north, false)
    expect(camera.zoom).toBe(15)
    expect(camera.pitch).toBe(55)
    expect(camera.duration).toBe(2400)
    expect(camera.center[0]).toBeCloseTo(0.6515, 3)
    expect(camera.center[1]).toBeCloseTo(42.631, 2)
  })

  it('frames a long track whole, further out on a phone', () => {
    const wide = cameraForTrack(long, desktop, inset, north, false)
    const narrow = cameraForTrack(long, phone, inset, north, false)
    expect(wide.zoom).toBeGreaterThan(9)
    expect(wide.zoom).toBeLessThan(12)
    expect(narrow.zoom).toBeLessThan(wide.zoom - 1)
    // At the zoom it chose, the 0.7 degrees take the room between the insets. The tilt shrinks the
    // far end, so the flat width can pass it by a few pixels.
    const px = (0.7 / 360) * 512 * 2 ** narrow.zoom
    expect(px).toBeLessThan(390 - 80 + 8)
    expect(px).toBeGreaterThan((390 - 80) / 2)
  })

  it('does not zoom past z15 on a track that never moves', () => {
    for (const size of [desktop, phone]) {
      const camera = cameraForTrack(onePlace, size, inset, north, false)
      expect(camera.zoom).toBe(15)
      expect(camera.center[0]).toBeCloseTo(0.65, 4)
      expect(camera.center[1]).toBeCloseTo(42.63, 3)
    }
  })

  it('fits the line as the map is turned', () => {
    const upright = cameraForTrack(long, phone, inset, north, false)
    const east = cameraForTrack(long, phone, inset, { bearing: 90 }, false)
    // East up: the long side now runs down the tall screen.
    expect(east.zoom).toBeGreaterThan(upright.zoom + 0.5)
  })

  it('jumps under reduced motion', () => {
    expect(cameraForTrack(short, desktop, inset, north, true).duration).toBe(0)
  })

  it('handles a 200,000 point line', () => {
    const many: TrackLines = [
      Array.from({ length: 200_000 }, (_, i) => [0.1 + i * 1e-6, 42 + i * 1e-6]),
    ]
    expect(cameraForTrack(many, desktop, inset, north, false).zoom).toBeGreaterThan(9)
  })
})

describe('backInRoom', () => {
  const at = (...ys: number[]) => ys.map((y) => ({ x: 195, y }))
  /** Where a spot lands after the move, on a flat map. */
  const moved = (y: number, by: NonNullable<ReturnType<typeof backInRoom>>) =>
    422 + (y - 422) * 2 ** by.zoom + by.offset[1]

  it('leaves a line that is clear, or a hair past the room', () => {
    expect(backInRoom(at(80, 754), phone, inset)).toBeUndefined()
    expect(backInRoom(at(70, 760), phone, inset)).toBeUndefined()
  })

  it('moves a line that fits into the middle of the room, at the same zoom', () => {
    const by = backInRoom(at(20, 220), phone, inset)
    expect(by?.zoom).toBe(0)
    expect(by && moved(20, by)).toBeCloseTo(317)
    expect(by && moved(220, by)).toBeCloseTo(517)
    expect(by?.offset[0]).toBe(0)
  })

  it('steps back from a line that does not fit', () => {
    const by = backInRoom(at(-300, 1000), phone, inset)
    expect(by && moved(-300, by)).toBeCloseTo(80)
    expect(by && moved(1000, by)).toBeCloseTo(754)
  })

  it('sees a line that a panel at the side covers', () => {
    const side = { ...inset, right: 400 }
    const by = backInRoom(
      [
        { x: 1000, y: 300 },
        { x: 1200, y: 500 },
      ],
      desktop,
      side,
    )
    expect(by).toEqual({ zoom: 0, offset: [-560, 45] })
  })

  it('steps back no further than two zooms where no room is left', () => {
    const by = backInRoom(at(100, 700), phone, { ...inset, top: 500, bottom: 500 })
    expect(by?.zoom).toBe(-2)
    expect(by?.offset.every(Number.isFinite)).toBe(true)
  })
})
