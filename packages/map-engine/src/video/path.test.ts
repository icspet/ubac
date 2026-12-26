import { describe, expect, it } from 'vitest'
import { lineLength } from '../track/line'
import type { TrackLines } from '../track/track-layer'
import { cameraAt, frameCount, shareAt, VIDEO, videoPath } from './path'

/** Two segments of 1 km going north, 1 km apart. */
const KM = 1 / 111.195
const split: TrackLines = [
  [
    [0, 42],
    [0, 42 + KM],
  ],
  [
    [0, 42 + 2 * KM],
    [0, 42 + 3 * KM],
  ],
]
const made = (lines: TrackLines, measured = lines) => {
  const path = videoPath(lines, measured)
  if (!path) throw new Error('no path')
  return path
}

describe('videoPath', () => {
  it('counts the metres as the profile does, with none between segments', () => {
    const path = made(split)
    expect(path.length).toBeCloseTo(lineLength(split))
    expect(path.length).toBeCloseTo(2000, -1)
  })

  it('leaves the jump between segments out of the drawn line, and passes it at once', () => {
    const path = made(split)
    expect(path.gaps).toHaveLength(1)
    expect(path.gaps[0]?.from).toBeCloseTo(1 / 3, 3)
    expect(path.gaps[0]?.to).toBeCloseTo(2 / 3, 3)
    const middle = path.gaps[0]?.metres ?? 0
    expect(path.progress(middle, 'before')).toBeCloseTo(1 / 3, 3)
    expect(path.progress(middle, 'after')).toBeCloseTo(2 / 3, 3)
    expect(path.progress(middle + 500, 'before')).toBeCloseTo(5 / 6, 2)
    expect([path.progress(0, 'after'), path.progress(1e9, 'before')]).toEqual([0, 1])
  })

  it('measures along the curve in the metres of the line itself', () => {
    const straight: TrackLines = [
      [
        [0, 42],
        [0.01, 42],
      ],
    ]
    const bent: TrackLines = [
      [
        [0, 42],
        [0.005, 42.003],
        [0.01, 42],
      ],
    ]
    const path = made(bent, straight)
    expect(path.length).toBeCloseTo(lineLength(straight), 3)
    expect(path.progress(path.length / 2, 'before')).toBeCloseTo(0.5, 2)
  })

  it('has no path for a line with no length', () => {
    expect(videoPath([], [])).toBeNull()
    expect(videoPath([[[0, 42]]], [[[0, 42]]])).toBeNull()
    const still: TrackLines = [
      [
        [0, 42],
        [0, 42],
      ],
    ]
    expect(videoPath(still, still)).toBeNull()
  })
})

describe('cameraAt', () => {
  it('looks back up the line, and further from a long one', () => {
    const near = cameraAt(made(split), 0.5)
    // The line goes north: the camera faces almost south.
    expect(near.bearing).toBeCloseTo(165, 0)
    expect(near.zoom).toBe(14)
    const long: TrackLines = [
      [
        [0, 42],
        [0, 42.18],
      ],
    ]
    expect(cameraAt(made(long), 0.5).zoom).toBeCloseTo(12, 1)
  })
})

describe('shareAt', () => {
  it('goes from one end to the other without going back, and holds there', () => {
    const shares = Array.from({ length: frameCount(VIDEO) }, (_, i) => shareAt(i, VIDEO))
    expect(shares[0]).toBe(0)
    expect(shares).toEqual([...shares].sort((a, b) => a - b))
    expect(shares.filter((share) => share === 1)).toHaveLength(VIDEO.holdSeconds * VIDEO.fps)
  })
})
