import { describe, expect, it } from 'vitest'
import {
  folding,
  follow,
  givingWay,
  nextHeight,
  openness,
  restingHeight,
  roomFor,
  SHEET,
  sheetStops,
  speedOf,
  type Trail,
} from './sheet'

// An iPhone 13 from its Home Screen: 844 px, 47 kept at the top and 34 at the foot.
const stops = sheetStops(800, 844, 34, 0)
const short = sheetStops(280, 300, 0, 200)

describe('the heights of the sheet', () => {
  it('leaves the same on screen at the low height, over what the phone keeps', () => {
    expect(800 - stops.low).toBe(SHEET.low + 34 + SHEET.side)
  })

  it('takes half of a tall screen at the middle one, and no less than its minimum', () => {
    expect(800 - (stops.middle ?? 0)).toBe(SHEET.middleMin)
    expect(1000 - (sheetStops(1000, 1040, 0, 0).middle ?? 0)).toBeCloseTo(1040 * 0.52)
  })

  it('leaves some map at the middle one of a short phone', () => {
    expect(sheetStops(500, 540, 0, 0).middle).toBe(SHEET.mapLeft)
  })

  it('has two heights where there is no room for three', () => {
    // The middle one would be under the low one.
    expect(short.middle).toBeUndefined()
  })

  it('makes the low height taller when what has to be read there takes more', () => {
    expect(800 - sheetStops(800, 844, 34, 260).low).toBe(260 + 34 + SHEET.side)
    expect(sheetStops(800, 844, 34, 100).low).toBe(stops.low)
  })

  it('takes no more than its share of a short screen', () => {
    expect(550 - sheetStops(550, 568, 0, 0).low).toBeCloseTo(568 * SHEET.lowShare + SHEET.side)
  })

  it('makes the middle height taller for what is used there, or leaves it out', () => {
    expect(800 - (sheetStops(800, 844, 34, 0, 500).middle ?? 0)).toBe(500 + 34 + SHEET.side)
    expect(sheetStops(800, 844, 34, 0, 100).middle).toBe(stops.middle)
    expect(sheetStops(500, 540, 0, 0, 450).middle).toBeUndefined()
    // The room to spare is the first to go.
    expect(sheetStops(500, 540, 0, 0, 400, 450).middle).toBe(SHEET.mapLeft)
  })

  it('gives its words room once, so that a line more moves nothing', () => {
    const room = roomFor(400, 0)
    expect(room).toBe(400 + SHEET.spare)
    expect(roomFor(room, room)).toBe(room)
    expect(roomFor(300, room)).toBe(room)
    expect(roomFor(room + 1, room)).toBe(room + 1 + SHEET.spare)
  })

  it('keeps what has to be read over the tabs', () => {
    expect(sheetStops(800, 844, 34, 100, 0, 0, 56).low).toBe(stops.low)
    expect(800 - sheetStops(800, 844, 34, 200, 0, 0, 56).low).toBe(200 + 56 + 34 + SHEET.side)
    expect(800 - (sheetStops(800, 844, 34, 0, 500, 500, 56).middle ?? 0)).toBe(
      500 + 56 + 34 + SHEET.side,
    )
  })

  it('is never under the foot of a tiny screen', () => {
    expect(sheetStops(150, 160, 0, 200).low).toBe(0)
  })
})

describe('letting it go', () => {
  const middle = stops.middle ?? 0

  it('stops at the nearest height when the finger is still', () => {
    expect(restingHeight(stops, 40, 0)).toBe('full')
    expect(restingHeight(stops, middle + 30, 0)).toBe('middle')
    expect(restingHeight(stops, stops.low - 20, 0)).toBe('low')
  })

  it('goes on the way of a flick', () => {
    expect(restingHeight(stops, middle, -1500)).toBe('full')
    expect(restingHeight(stops, middle, 1500)).toBe('low')
    expect(restingHeight(stops, stops.low, -900)).toBe('middle')
  })

  it('stays on screen however hard it is thrown down', () => {
    expect(restingHeight(stops, stops.low, 20_000)).toBe('low')
    expect(givingWay(stops, stops.low + 100)).toBe(stops.low + 25)
  })

  it('follows the finger between its ends and gives a little over the top', () => {
    expect(givingWay(stops, 123)).toBe(123)
    expect(givingWay(stops, -100)).toBe(-15)
  })
})

describe('with the keyboard', () => {
  it('goes one height at a time and stops at the ends', () => {
    expect(nextHeight(stops, 'low', true)).toBe('middle')
    expect(nextHeight(stops, 'middle', true)).toBe('full')
    expect(nextHeight(stops, 'full', true)).toBe('full')
    expect(nextHeight(stops, 'low', false)).toBe('low')
    expect(nextHeight(short, 'low', true)).toBe('full')
  })

  it('goes on from the middle height when a turn of the phone takes it away', () => {
    expect(nextHeight(short, 'middle', false)).toBe('low')
  })
})

describe('its look', () => {
  it('folds only between the middle and the low heights', () => {
    expect(folding(stops, 0)).toBe(0)
    expect(folding(stops, stops.middle ?? 0)).toBe(0)
    expect(folding(stops, stops.low)).toBe(1)
    expect(folding(stops, stops.low + 25)).toBe(1)
  })

  it('has its sides and corners from the middle height down', () => {
    expect(openness(stops, -10)).toBe(0)
    expect(openness(stops, stops.middle ?? 0)).toBe(1)
    expect(openness(stops, stops.low)).toBe(1)
  })
})

describe('the speed of the finger', () => {
  const at = (points: [number, number][]) =>
    points.reduce<Trail>((trail, [y, t]) => follow(trail, y, t), [])

  it('is that of its last moments', () => {
    expect(
      speedOf(
        at([
          [0, 0],
          [500, 100],
          [510, 110],
          [520, 120],
        ]),
        120,
      ),
    ).toBeCloseTo(1000)
  })

  it('is none once it has been still, or with one place only', () => {
    expect(
      speedOf(
        at([
          [0, 0],
          [50, 20],
        ]),
        200,
      ),
    ).toBe(0)
    expect(speedOf(at([[0, 0]]), 0)).toBe(0)
  })
})
