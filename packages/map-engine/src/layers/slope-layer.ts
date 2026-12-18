import type { LayerSpecification, RasterSourceSpecification } from 'maplibre-gl'
import { SLOPE_BASE_ZOOM } from '../slope/class-source'
import { SLOPE_MIN_ZOOM, SLOPE_PYRAMID_ZOOM } from '../slope/zooms'

export const SLOPE_SOURCE = 'ubac-slope'
export const SLOPE_LAYER = 'slope'

/** Raster source of precomputed class tiles, fed by `ubac-slope://` (see `slope/class-source.ts`). */
export function slopeSource(): RasterSourceSpecification {
  return {
    type: 'raster',
    tiles: ['ubac-slope://{z}/{x}/{y}'],
    tileSize: 512,
    // The archives hold z13 down to Zp. A pitched view still asks for lower zooms far away,
    // and those stop at Zp; above z13 MapLibre overzooms.
    minzoom: SLOPE_PYRAMID_ZOOM,
    maxzoom: SLOPE_BASE_ZOOM,
  }
}

/** Slope classes drawn over the terrain. Hidden by default; the toggle (T006) shows it. */
export function slopeLayer(visible = false): LayerSpecification {
  return {
    id: SLOPE_LAYER,
    type: 'raster',
    source: SLOPE_SOURCE,
    minzoom: SLOPE_MIN_ZOOM,
    layout: { visibility: visible ? 'visible' : 'none' },
    // Classes are discrete: no blur across their borders, and no fade while panning.
    paint: { 'raster-resampling': 'nearest', 'raster-fade-duration': 0 },
  }
}

export function setSlopeVisible(
  map: {
    setLayoutProperty: (layer: string, name: 'visibility', value: 'visible' | 'none') => unknown
  },
  visible: boolean,
): void {
  map.setLayoutProperty(SLOPE_LAYER, 'visibility', visible ? 'visible' : 'none')
}
