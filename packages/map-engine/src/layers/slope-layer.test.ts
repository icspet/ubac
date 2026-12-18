import { describe, expect, it } from 'vitest'
import { SLOPE_BASE_ZOOM } from '../slope/class-source'
import { SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from '../slope/zooms'
import { baseStyle } from '../style'
import { SLOPE_LAYER, SLOPE_SOURCE, setSlopeVisible, slopeLayer, slopeSource } from './slope-layer'

describe('slope source', () => {
  it('reads tiles from the ubac-slope protocol at 512 px', () => {
    const src = slopeSource()
    expect(src.tiles).toEqual(['ubac-slope://{z}/{x}/{y}'])
    expect(src.tileSize).toBe(512)
  })

  it('spans the class pyramid: Zp to z13, overzoomed above', () => {
    expect(slopeSource().minzoom).toBe(SLOPE_PYRAMID_ZOOM)
    expect(slopeSource().maxzoom).toBe(SLOPE_BASE_ZOOM)
    expect(SLOPE_PYRAMID_ZOOM).toBe(8)
    expect(SLOPE_BASE_ZOOM).toBe(13)
  })
})

describe('slope layer', () => {
  it('is a raster layer on the slope source, hidden by default', () => {
    expect(slopeLayer()).toMatchObject({
      id: SLOPE_LAYER,
      type: 'raster',
      source: SLOPE_SOURCE,
      layout: { visibility: 'none' },
    })
  })

  it('draws classes with hard edges and no fade', () => {
    expect(slopeLayer().paint).toEqual({
      'raster-resampling': 'nearest',
      'raster-fade-duration': 0,
    })
  })

  it('is hidden below Zmin, where the pyramid would paint too much steep ground', () => {
    expect(slopeLayer().minzoom).toBe(SLOPE_MIN_ZOOM)
    expect(SLOPE_MIN_ZOOM).toBeGreaterThanOrEqual(SLOPE_PYRAMID_ZOOM)
    expect(SLOPE_MIN_ZOOM).toBeLessThanOrEqual(SLOPE_BASE_ZOOM)
  })

  it('can be created visible', () => {
    expect(slopeLayer(true).layout?.visibility).toBe('visible')
  })
})

describe('slope in the base style', () => {
  it('draws the slope layer above the hillshade, hidden', () => {
    const { layers, sources } = baseStyle()
    const ids = layers.map((l) => l.id)
    expect(sources[SLOPE_SOURCE]).toBeDefined()
    expect(ids.indexOf(SLOPE_LAYER)).toBeGreaterThan(ids.indexOf('hillshade'))
    expect(layers.find((l) => l.id === SLOPE_LAYER)?.layout?.visibility).toBe('none')
  })
})

describe('setSlopeVisible', () => {
  it('toggles the layout visibility on the map', () => {
    const calls: unknown[][] = []
    const map = { setLayoutProperty: (...args: unknown[]) => calls.push(args) }
    setSlopeVisible(map, true)
    setSlopeVisible(map, false)
    expect(calls).toEqual([
      [SLOPE_LAYER, 'visibility', 'visible'],
      [SLOPE_LAYER, 'visibility', 'none'],
    ])
  })
})
