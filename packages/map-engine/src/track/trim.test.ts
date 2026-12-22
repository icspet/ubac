import { describe, expect, it } from 'vitest'
import { lineLength } from './line'
import type { TrackLines } from './track-layer'
import { clampTrim, MIN_TRIMMED, trimLines } from './trim'

const LINES: TrackLines = [
  [
    [0, 42, 1000],
    [0, 42.01, 2000],
  ],
  [
    [1, 43],
    [1, 43.01],
  ],
]
const whole = lineLength(LINES)

describe('trimLines', () => {
  it('cuts between two points, at the metre asked for', () => {
    const cut = trimLines(LINES, 300, 0)
    expect(lineLength(cut)).toBeCloseTo(whole - 300, 3)
    expect(cut[0]?.[0]?.[1]).toBeCloseTo(42 + 300 / 111_195, 5)
    expect(cut[0]?.[0]?.[2]).toBeCloseTo(1000 + 300 / 1.11195, 0)
  })

  it('cuts across segments', () => {
    const cut = trimLines(LINES, whole * 0.75, 0)
    expect(cut).toHaveLength(1)
    expect(lineLength(cut)).toBeCloseTo(whole * 0.25, 3)
    const end = trimLines(LINES, 0, whole * 0.75)
    expect(end).toHaveLength(1)
    expect(lineLength(end)).toBeCloseTo(whole * 0.25, 3)
  })

  it('leaves nothing when everything is trimmed', () => {
    expect(trimLines(LINES, whole, 0)).toEqual([])
    expect(trimLines(LINES, whole / 2, whole / 2 + 1)).toEqual([])
  })

  it('never changes the original, and zero undoes it', () => {
    const copy = structuredClone(LINES)
    trimLines(LINES, 300, 300)
    expect(LINES).toEqual(copy)
    expect(trimLines(LINES, 0, 0)).toEqual(copy)
  })
})

describe('clampTrim', () => {
  it('always leaves a piece, taking from the control being moved', () => {
    expect(clampTrim({ start: 5000, end: 0 }, 'start', 1000)).toEqual({
      start: 1000 - MIN_TRIMMED,
      end: 0,
    })
    expect(clampTrim({ start: 600, end: 700 }, 'end', 1000)).toEqual({ start: 600, end: 350 })
    expect(clampTrim({ start: 100, end: 100 }, 'end', 1000)).toEqual({ start: 100, end: 100 })
  })

  it('trims nothing from a line shorter than that piece', () => {
    expect(clampTrim({ start: 30, end: 0 }, 'start', MIN_TRIMMED - 10)).toEqual({
      start: 0,
      end: 0,
    })
  })

  it('keeps to the steps of the control', () => {
    expect(clampTrim({ start: 2000, end: 0 }, 'start', 1234).start % 10).toBe(0)
  })
})
