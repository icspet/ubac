import type { LayerSpecification, RasterSourceSpecification } from 'maplibre-gl'
import { DEM_MAX_ZOOM } from '../sources'

export const SLOPE_SOURCE = 'ubac-slope'
export const SLOPE_LAYER = 'slope'

/** Raster source fed by the `ubac-slope://` protocol (see `slope/protocol.ts`). */
export function slopeSource(): RasterSourceSpecification {
  return {
    type: 'raster',
    tiles: ['ubac-slope://{z}/{x}/{y}'],
    tileSize: 512,
    minzoom: 0,
    // The protocol returns a transparent tile where the DEM has none, so the source must
    // stop at the archive's max zoom and let MapLibre overzoom above it.
    maxzoom: DEM_MAX_ZOOM,
  }
}

/** Slope classes drawn over the terrain. Hidden by default; the toggle (T006) shows it. */
export function slopeLayer(visible = false): LayerSpecification {
  return {
    id: SLOPE_LAYER,
    type: 'raster',
    source: SLOPE_SOURCE,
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
