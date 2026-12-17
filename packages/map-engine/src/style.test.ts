import { describe, expect, it } from 'vitest'
import { SLOPE_SOURCE } from './layers/slope-layer'
import { baseStyle, HILLSHADE_SOURCE, TERRAIN_SOURCE } from './style'

describe('baseStyle', () => {
  it('uses separate DEM sources for terrain and hillshade', () => {
    const style = baseStyle()
    expect(style.terrain?.source).toBe(TERRAIN_SOURCE)
    expect(Object.keys(style.sources)).toEqual([TERRAIN_SOURCE, HILLSHADE_SOURCE, SLOPE_SOURCE])
  })

  it('credits the elevation data', () => {
    const src = baseStyle().sources[TERRAIN_SOURCE] as { attribution?: string }
    expect(src.attribution).toContain('Mapterhorn')
  })

  it('accepts a custom DEM archive', () => {
    const src = baseStyle({ dem: { url: 'https://example.test/dem.pmtiles' } }).sources[
      TERRAIN_SOURCE
    ] as { url?: string }
    expect(src.url).toBe('pmtiles://https://example.test/dem.pmtiles')
  })
})
