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
  const { clientWidth, clientHeight } = map.getContainer()
  if (clientWidth <= NARROW_MAP_PX || clientHeight <= LOW_MAP_PX) startCollapsed(map)
}

/** The app's phone layout (app.css). The full text there covered the controls under it. */
const NARROW_MAP_PX = 720
/** A phone held sideways can be wider than that, but it is always low. */
const LOW_MAP_PX = 500

/**
 * MapLibre opens a compact control expanded and closes it on the first drag. On a phone it starts
 * closed, one tap away: with the compact class already set, MapLibre does not open it again.
 */
function startCollapsed(map: MapLibreMap) {
  const element = map.getContainer().querySelector('.maplibregl-ctrl-attrib')
  element?.classList.add('maplibregl-compact')
  element?.classList.remove('maplibregl-compact-show')
  element?.removeAttribute('open')
}
