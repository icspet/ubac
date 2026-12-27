import { describe, expect, it } from 'vitest'
import { lineLength } from './line'
import type { ProfileColumn } from './profile'
import { columnClass, steepMarks } from './steep'
import type { TrackLines, TrackPosition } from './track-layer'

const KM = 1 / 111.195
const place = (km: number): TrackPosition => [0, 42 + km * KM]
const line = (...km: number[]) => km.map(place)
const columns = (
  length: number,
  ...slopes: (number | null | [number, 'incomplete'])[]
): ProfileColumn[] =>
  slopes.map((given, i) => ({
    from: (i * length) / slopes.length,
    to: ((i + 1) * length) / slopes.length,
    distance: 0,
    lng: 0,
    lat: 0,
    segment: 0,
    elevation: null,
    slope: Array.isArray(given) ? given[0] : given,
    aspect: null,
    gradient: null,
    incomplete: Array.isArray(given),
  }))

/** Each mark as its class and the kilometres it goes from and to. */
const marked = (drawn: TrackLines, slopes: ProfileColumn[], measured = drawn) =>
  steepMarks(drawn, measured, slopes).map(({ slope, line }) => [
    slope,
    ...[line[0], line.at(-1)].map((p) => Number((((p?.[1] ?? 0) - 42) / KM).toFixed(2))),
  ])

describe('columnClass', () => {
  it('never tells no data as gentle ground, nor steep ground as no data', () => {
    const of = (slope: number | null, incomplete = false) => columnClass({ slope, incomplete })
    expect([of(null), of(12), of(29.99), of(30), of(45)]).toEqual([null, 0, 0, 30, 45])
    expect(of(12, true)).toBeNull()
    expect(of(37, true)).toBe(35)
  })
})

describe('steepMarks', () => {
  it('marks the stretches of 30° and over and leaves the rest', () => {
    const one = [line(0, 4)]
    expect(marked(one, columns(lineLength(one), 20, 31, 46, 29.9))).toEqual([
      [30, 1, 2],
      [45, 2, 3],
    ])
  })

  it('joins columns of one class, whatever the points of the line', () => {
    const one = [line(0, 0.5, 1, 1.7, 3.2, 4)]
    const marks = steepMarks(one, one, columns(lineLength(one), 41, 42, 44, 10))
    expect(marked(one, columns(lineLength(one), 41, 42, 44, 10))).toEqual([[40, 0, 3]])
    // Its own points are all in it.
    expect(marks[0]?.line.length).toBeGreaterThanOrEqual(5)
  })

  it('marks what could not be read, and part of it with the rest under 30°', () => {
    const one = [line(0, 4)]
    const slopes = columns(lineLength(one), null, [20, 'incomplete'], [36, 'incomplete'], 5)
    expect(marked(one, slopes)).toEqual([
      [null, 0, 2],
      [35, 2, 3],
    ])
  })

  it('does not join two segments', () => {
    const two = [line(0, 1), line(5, 6)]
    expect(marked(two, columns(lineLength(two), 33, 33))).toEqual([
      [30, 0, 1],
      [30, 5, 6],
    ])
    // One column with the end of the first and the start of the second.
    expect(marked(two, columns(lineLength(two), 10, 47, 10))).toEqual([
      [45, 0.67, 1],
      [45, 5, 5.33],
    ])
  })

  it('places the metres of the profile on a drawn line of another length', () => {
    const drawn = [line(0, 4)]
    const measured = [line(0, 2)]
    expect(marked(drawn, columns(lineLength(measured), 10, 50), measured)).toEqual([[45, 2, 4]])
  })

  it('says it has no data when there are no columns, and nothing of no line', () => {
    expect(marked([line(0, 1)], [])).toEqual([[null, 0, 1]])
    expect(steepMarks([], [], [])).toEqual([])
    expect(steepMarks([[place(0)]], [[place(0)]], columns(10, 40))).toEqual([])
  })
})
