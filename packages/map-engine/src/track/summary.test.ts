import { describe, expect, it } from 'vitest'
import { lineLength } from './line'
import { climb, interpolateElevations } from './summary'
import type { TrackLines } from './track-layer'

/** A degree of latitude on the sphere the distances use. */
const DEGREE = 111_195

describe('lineLength', () => {
  it('measures a known line within 1 %', () => {
    const lines: TrackLines = [
      [
        [0, 42],
        [0, 42.01],
        [0, 42.02],
      ],
    ]
    expect(lineLength(lines) / (0.02 * DEGREE)).toBeCloseTo(1, 2)
  })

  it('does not count the jump between two segments', () => {
    const lines: TrackLines = [
      [
        [0, 42],
        [0, 42.01],
      ],
      [
        [1, 43],
        [1, 43.01],
      ],
    ]
    expect(lineLength(lines) / (0.02 * DEGREE)).toBeCloseTo(1, 2)
  })
})

describe('climb', () => {
  it('adds what goes up and what goes down, with the highest and the lowest', () => {
    expect(climb([[1000, 1100, 1200, 1150, 900]])).toEqual({
      ascent: 200,
      descent: 300,
      highest: 1200,
      lowest: 900,
    })
  })

  it('does not know the climb when no two elevations follow each other', () => {
    expect(climb([[undefined, 1200, undefined], [900]])).toEqual({
      ascent: null,
      descent: null,
      highest: 1200,
      lowest: 900,
    })
  })

  it('counts nothing for noise under 5 m', () => {
    const noisy = Array.from({ length: 200 }, (_, i) => 2000 + (i % 2) * 4)
    expect(climb([noisy])).toMatchObject({ ascent: 0, descent: 0 })
  })

  it('counts a slow climb made of small steps', () => {
    const slow = Array.from({ length: 101 }, (_, i) => 1000 + i * 2)
    expect(climb([slow]).ascent).toBeGreaterThanOrEqual(195)
    expect(climb([slow]).ascent).toBeLessThanOrEqual(200)
  })

  it('adds nothing across segments or across a missing elevation', () => {
    expect(
      climb([
        [1000, 1000],
        [2000, 2000],
      ]).ascent,
    ).toBe(0)
    expect(climb([[1000, undefined, 2000]]).ascent).toBeNull()
  })

  it('has no figures without elevations', () => {
    expect(climb([[undefined, undefined]])).toEqual({
      ascent: null,
      descent: null,
      highest: null,
      lowest: null,
    })
  })
})

describe('interpolateElevations', () => {
  it('leaves a line that has them all as it is', () => {
    const lines: TrackLines = [
      [
        [0, 42, 1000],
        [0, 42.001, 1100],
      ],
    ]
    expect(interpolateElevations(lines)[0]).toBe(lines[0])
  })

  it('fills a few missing ones by distance, inside one segment only', () => {
    const lines: TrackLines = [
      [
        [0, 42, 1000],
        [0, 42.001],
        [0, 42.004, 1400],
        [0, 42.005],
      ],
      [
        [0, 43],
        [0, 43.001],
      ],
    ]
    const [first, second] = interpolateElevations(lines)
    expect(first?.[1]?.[2]).toBeCloseTo(1100, 0)
    // Nothing to interpolate towards: they stay missing.
    expect(first?.[3]?.[2]).toBeUndefined()
    expect(second?.[0]?.[2]).toBeUndefined()
    expect(lines[0]?.[1]).toHaveLength(2)
  })
})
