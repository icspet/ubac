import { AttributionControl, type Map as MapLibreMap } from 'maplibre-gl'

const controls = new WeakMap<MapLibreMap, AttributionControl>()

/**
 * Sets the map's attribution: what its sources declare, plus `credit` (HTML, escaped by the
 * caller) for the elevation source in view. The control is replaced, not edited, because
 * MapLibre reads custom attribution only when the control is made. Call without `credit` for the
 * generic attribution.
 */
export function setViewCredit(map: MapLibreMap, credit?: string): void {
  const previous = controls.get(map)
  if (previous) map.removeControl(previous)
  const control = new AttributionControl({
    compact: true,
    ...(credit ? { customAttribution: credit } : {}),
  })
  map.addControl(control)
  controls.set(map, control)
}
