import { altitud, blau, grafit } from '@ubac/design-tokens'
import { describe, expect, it } from 'vitest'
import { baseStyle, HILLSHADE_SOURCE } from '../style'
import { ELEVATION_BANDS, ELEVATION_LAYER, elevationBand, elevationLayer } from './elevation-layer'

/** Relative luminance of `#RRGGBB` (WCAG). */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('elevation bands', () => {
  it('steps every 500 m up to 4000 m', () => {
    expect(ELEVATION_BANDS.map((b) => b.from)).toEqual([
      0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000,
    ])
    expect(ELEVATION_BANDS.map((b) => b.label)).toEqual([
      'Below 500 m',
      '500–1000 m',
      '1000–1500 m',
      '1500–2000 m',
      '2000–2500 m',
      '2500–3000 m',
      '3000–3500 m',
      '3500–4000 m',
      '4000 m and over',
    ])
  })

  it('puts a boundary height in the band above it', () => {
    expect(elevationBand(2499.9).from).toBe(2000)
    expect(elevationBand(2500).from).toBe(2500)
    expect(elevationBand(-3).from).toBe(0)
    expect(elevationBand(4808).from).toBe(4000)
  })

  it('takes cool or neutral token colours only, lighter as the ground rises', () => {
    const allowed: string[] = [...Object.values(blau), ...Object.values(grafit)]
    const colours = ELEVATION_BANDS.map((b) => b.colour)
    expect(colours).toEqual([...altitud])
    for (const colour of colours) expect(allowed).toContain(colour)
    const light = colours.map(luminance)
    expect(light).toEqual([...light].sort((a, b) => a - b))
    expect(new Set(colours).size).toBe(colours.length)
  })
})

describe('elevation layer', () => {
  const layer = elevationLayer(HILLSHADE_SOURCE)

  it('paints by elevation from the source the hillshade reads, hidden by default', () => {
    expect(layer).toMatchObject({
      id: ELEVATION_LAYER,
      type: 'color-relief',
      source: HILLSHADE_SOURCE,
      layout: { visibility: 'none' },
    })
  })

  // MapLibre reads an `interpolate` only, so each step is two stops 1 m apart with the same
  // colour on both sides of it.
  it('keeps each band flat, with its edge within a metre of the boundary', () => {
    const expression = (layer.paint as Record<string, unknown>)['color-relief-color'] as unknown[]
    expect(expression.slice(0, 3)).toEqual(['interpolate', ['linear'], ['elevation']])
    const stops = expression.slice(3)
    const expected = ELEVATION_BANDS.slice(1).flatMap((band, i) => [
      band.from - 1,
      ELEVATION_BANDS[i]?.colour,
      band.from,
      band.colour,
    ])
    expect(stops).toEqual(expected)
  })

  it('lies under the hillshade, so relief reads on it, and under the slope and the names', () => {
    const ids = baseStyle().layers.map((l) => l.id)
    expect(ids.indexOf(ELEVATION_LAYER)).toBeGreaterThan(ids.indexOf('background'))
    expect(ids.indexOf(ELEVATION_LAYER)).toBeLessThan(ids.indexOf('hillshade'))
  })
})
