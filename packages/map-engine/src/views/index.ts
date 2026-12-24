import { altitud, blau, grafit, risc } from '@ubac/design-tokens'
import { ELEVATION_LAYER } from '../layers/elevation-layer'
import { SLOPE_LAYER } from '../layers/slope-layer'

/**
 * The views of the map: one colour at a time over the terrain. The picker lists them in this order.
 * `layers` are the style layers the view turns on, and `swatch` the colours that stand for it.
 */
export const mapViews = [
  { id: 'relief', label: 'Relief', layers: [], swatch: [grafit[600], grafit[400], grafit[200]] },
  {
    id: 'slope',
    label: 'Slope',
    layers: [SLOPE_LAYER],
    swatch: [risc[30], risc[35], risc[40], risc[45]],
  },
  {
    id: 'elevation',
    label: 'Elevation',
    layers: [ELEVATION_LAYER],
    swatch: [altitud[2], altitud[4], altitud[6], altitud[8]],
  },
  // No style layers: the avalanche view adds its own when it is picked, so that nothing of the
  // bulletins is asked for in any other view (spec 007, FR-007).
  {
    id: 'avalanche',
    label: 'Avalanche',
    layers: [],
    swatch: [grafit[200], grafit[600], grafit[200], grafit[600]],
  },
  // No style layers either: what it marks is painted by its own layer, added while it is picked.
  { id: 'filter', label: 'Filter', layers: [], swatch: [grafit[400], blau[600], grafit[400]] },
] as const satisfies readonly {
  id: string
  label: string
  layers: readonly string[]
  swatch: readonly string[]
}[]

export type MapViewId = (typeof mapViews)[number]['id']

export function setMapView(
  map: {
    setLayoutProperty: (layer: string, name: 'visibility', value: 'visible' | 'none') => unknown
  },
  id: MapViewId,
): void {
  for (const view of mapViews) {
    for (const layer of view.layers) {
      map.setLayoutProperty(layer, 'visibility', view.id === id ? 'visible' : 'none')
    }
  }
}
