import { ELEVATION_LAYER } from '../layers/elevation-layer'
import { SLOPE_LAYER } from '../layers/slope-layer'

/**
 * The views of the map: one colour at a time over the terrain. The picker lists them in this order.
 * `layers` are the style layers the view turns on. Its icon has its id (apps/web/src/ui/icons.ts).
 */
export const mapViews = [
  { id: 'relief', label: 'Relief', layers: [] },
  { id: 'slope', label: 'Slope', layers: [SLOPE_LAYER] },
  { id: 'elevation', label: 'Elevation', layers: [ELEVATION_LAYER] },
  // No style layers: the avalanche view adds its own when it is picked, so that nothing of the
  // bulletins is asked for in any other view (spec 007, FR-007).
  { id: 'avalanche', label: 'Avalanche', layers: [] },
  // Drawn from the relief when it is picked (spec 019).
  { id: 'winter', label: 'Winter', layers: [] },
  // What the snow stations measured, asked only while it is picked (spec 020). Apart from Winter,
  // which is drawn and says nothing of today.
  { id: 'stations', label: 'Stations', layers: [] },
  // Its layers are added when it is picked too: the photo services are asked in no other view.
  { id: 'aerial', label: 'Aerial', layers: [] },
  // Added when it is picked, as the elevation it computes with is read for it.
  { id: 'sun', label: 'Sun', layers: [] },
  // No style layers either: what it marks is painted by its own layer, added while it is picked.
  { id: 'filter', label: 'Filter', layers: [] },
] as const satisfies readonly {
  id: string
  label: string
  layers: readonly string[]
}[]

export type MapViewId = (typeof mapViews)[number]['id']

/**
 * Whether a point of the map can be read. Not where a slope figure beside what the view shows would
 * read as a rating (spec 007, FR-001; spec 020, FR-007).
 */
export const readsPoints = (id: MapViewId): boolean => id !== 'avalanche' && id !== 'stations'

/** Whether the view paints nothing on the ground, which then looks as in Relief. */
export const leavesGroundBare = (id: MapViewId): boolean => id === 'relief' || id === 'stations'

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
