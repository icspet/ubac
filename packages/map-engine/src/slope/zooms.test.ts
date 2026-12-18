import { describe, expect, it } from 'vitest'
import * as engine from '../index'
import * as slope from './index'
import { SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from './zooms'

describe('slope zooms (T026, confirmed by Alex on 2026-12-18)', () => {
  it('shows the layer from z10 and reads class tiles from z8', () => {
    expect(SLOPE_MIN_ZOOM).toBe(10)
    expect(SLOPE_PYRAMID_ZOOM).toBe(8)
  })

  it('never shows the layer below the lowest built level, and stays above the map minimum zoom 5', () => {
    expect(SLOPE_MIN_ZOOM).toBeGreaterThanOrEqual(SLOPE_PYRAMID_ZOOM)
    expect(SLOPE_MIN_ZOOM).toBeLessThanOrEqual(13)
    expect(SLOPE_PYRAMID_ZOOM).toBeGreaterThan(5)
  })

  it('is exported where the layer (T029) and the legend (T017) read it', () => {
    expect(engine.SLOPE_MIN_ZOOM).toBe(SLOPE_MIN_ZOOM)
    expect(slope.SLOPE_PYRAMID_ZOOM).toBe(SLOPE_PYRAMID_ZOOM)
  })
})
