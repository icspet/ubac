import { describe, expect, it } from 'vitest'
import { SLOPE_BASE_ZOOM } from '../slope/class-source'
import { lngLatToTilePixel } from '../slope/point'
import { SLOPE_FINEST_ZOOM, SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from '../slope/zooms'
import { baseStyle } from '../style'
import {
  paintedSlopeZoom,
  SLOPE_LAYER,
  SLOPE_SOURCE,
  slopeLayer,
  slopeSource,
  type TileCover,
} from './slope-layer'
import { FILTER_LAYER } from '../slope/filter-controls'

describe('slope source', () => {
  it('reads tiles from the ubac-slope protocol at 512 px', () => {
    const src = slopeSource()
    expect(src.tiles).toEqual(['ubac-slope://{z}/{x}/{y}'])
    expect(src.tileSize).toBe(512)
  })

  it('goes from Zp to z15, finer than its data, and is overzoomed above', () => {
    expect(slopeSource().minzoom).toBe(SLOPE_PYRAMID_ZOOM)
    expect(slopeSource().maxzoom).toBe(SLOPE_FINEST_ZOOM)
    expect(SLOPE_FINEST_ZOOM).toBe(15)
    expect(SLOPE_PYRAMID_ZOOM).toBe(8)
    expect(SLOPE_BASE_ZOOM).toBe(13)
  })
})

describe('paintedSlopeZoom', () => {
  const no = () => false
  const aneto = { lng: 0.6572, lat: 42.6314 }
  const over = (z: number) => {
    const at = lngLatToTilePixel(aneto.lng, aneto.lat, z)
    if (!at) throw new Error('off the map')
    return at.tile
  }
  const covered = (...tiles: { z: number; x: number; y: number }[]): TileCover => ({
    coveringTiles: () => tiles.map((canonical) => ({ canonical })),
    getLayer: (id) => (id === SLOPE_LAYER ? {} : undefined),
    getLayoutProperty: () => 'visible',
  })

  it('is the zoom of the tile over the point, near and far in one view', () => {
    const near = over(15)
    const far = over(14)
    expect(paintedSlopeZoom(covered({ ...far, x: far.x - 1 }, near), aneto, no)).toBe(15)
    expect(paintedSlopeZoom(covered(far, { ...near, x: near.x + 1 }), aneto, no)).toBe(14)
  })

  it('is z13 where the tile is coarser, or where no tile is drawn', () => {
    expect(paintedSlopeZoom(covered(over(11)), aneto, no)).toBe(13)
    expect(paintedSlopeZoom(covered(), aneto, no)).toBe(13)
  })
})

describe('the pixels of z13 on the card', () => {
  const point = { lng: 0.6572, lat: 42.6314 }
  const tile = lngLatToTilePixel(point.lng, point.lat, 15)?.tile ?? { z: 0, x: 0, y: 0 }
  const map = (visibility: string): TileCover => ({
    coveringTiles: () => [{ canonical: tile }],
    getLayer: (id) => (id === SLOPE_LAYER ? {} : undefined),
    getLayoutProperty: () => visibility,
  })

  it('are read where the tile shows the classes of the archive', () => {
    expect(paintedSlopeZoom(map('visible'), point, () => false)).toBe(15)
    expect(paintedSlopeZoom(map('visible'), point, (t) => t === tile)).toBe(13)
  })

  it('are read in the views that paint neither slope nor filter', () => {
    expect(paintedSlopeZoom(map('none'), point, () => false)).toBe(13)
  })

  it('are not those of the filter view, which paints between them too', () => {
    const filter = (visibility?: string): TileCover => ({
      ...map('none'),
      getLayer: (id) => (id === FILTER_LAYER ? {} : {}),
      getLayoutProperty: (id) => (id === FILTER_LAYER ? visibility : 'none'),
    })
    // Where the elevation of the slope tile failed says nothing of the filter's.
    expect(paintedSlopeZoom(filter(), point, () => true)).toBe(15)
    // Given up: nothing is marked.
    expect(paintedSlopeZoom(filter('none'), point, () => false)).toBe(13)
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
