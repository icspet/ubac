import { createExpression, latest } from '@maplibre/maplibre-gl-style-spec'
import { risc } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import type { ProfileColumn } from '../track/profile'
import type { TrackLines } from '../track/track-layer'
import { GENTLE_COLOUR, lineGradient, NO_DATA_COLOUR, slopeColour } from './line-paint'
import { videoPath } from './path'

const KM = 1 / 111.195
const line = (from: number, to: number): TrackLines[number] => [
  [0, 42 + from * KM],
  [0, 42 + to * KM],
]
const columns = (length: number, ...slopes: (number | null)[]): ProfileColumn[] =>
  slopes.map((slope, i) => ({
    from: (i * length) / slopes.length,
    to: ((i + 1) * length) / slopes.length,
    distance: 0,
    lng: 0,
    lat: 0,
    segment: 0,
    elevation: null,
    slope,
    aspect: null,
    gradient: null,
    incomplete: false,
  }))

/** The colour MapLibre gives at each of these places, as #rrggbb, or "clear". */
function read(expression: ReturnType<typeof lineGradient>, ...places: number[]) {
  const made = createExpression(
    expression,
    'line-gradient',
    latest.paint_line['line-gradient'] as never,
  )
  if (made.result !== 'success') throw new Error(JSON.stringify(made.value))
  return places.map((at) => {
    const c = made.value.evaluate({ zoom: 14, lineProgress: at })
    if (c.a === 0) return 'clear'
    const hex = (v: number) =>
      Math.round((v / c.a) * 255)
        .toString(16)
        .padStart(2, '0')
    return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`.toUpperCase()
  })
}
const path = (lines: TrackLines) => {
  const made = videoPath(lines, lines)
  if (!made) throw new Error('no path')
  return made
}

describe('slopeColour', () => {
  it('tells no data, under 30° and the four classes apart', () => {
    const all = [null, 0, 30, 35, 40, 45].map(slopeColour)
    expect(new Set(all).size).toBe(6)
    expect(slopeColour(29.99)).toBe(GENTLE_COLOUR)
    expect(slopeColour(45)).toBe(risc[45])
    expect(slopeColour(null)).toBe(NO_DATA_COLOUR)
  })
})

describe('lineGradient', () => {
  it('paints each stretch by its slope, no data too', () => {
    const one = path([line(0, 1)])
    const paint = lineGradient(one, columns(one.length, 20, 41, null, 46))
    expect(read(paint, 0, 0.1, 0.3, 0.6, 0.9, 1)).toEqual([
      GENTLE_COLOUR,
      GENTLE_COLOUR,
      risc[40],
      NO_DATA_COLOUR,
      risc[45],
      risc[45],
    ])
  })

  it('is clear past where the video is', () => {
    const one = path([line(0, 1)])
    const slopes = columns(one.length, 32, 36)
    expect(read(lineGradient(one, slopes, { until: 0.6 }), 0.1, 0.55, 0.65, 1)).toEqual([
      risc[30],
      risc[35],
      'clear',
      'clear',
    ])
    expect(read(lineGradient(one, slopes, { until: 0 }), 0, 0.5)).toEqual(['clear', 'clear'])
  })

  it('draws nothing between two segments, and goes on with the right colour', () => {
    const two = path([line(0, 1), line(2, 3)])
    const paint = lineGradient(two, columns(two.length, 32, 36, 41, 46))
    expect(read(paint, 0.1, 0.3, 0.5, 0.7, 0.9)).toEqual([
      risc[30],
      risc[35],
      'clear',
      risc[40],
      risc[45],
    ])
  })

  it('takes one colour for the whole line', () => {
    const one = path([line(0, 1)])
    const paint = lineGradient(one, columns(one.length, 32, 46), { colour: '#0E0F12' })
    expect(read(paint, 0.1, 0.9)).toEqual(['#0E0F12', '#0E0F12'])
  })
})
