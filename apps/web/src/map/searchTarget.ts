import { type CameraTarget, cameraForResult, FLIGHT, type SearchResult } from '@ubac/map-engine'
import { type Map as MapLibreMap, Marker, type MarkerOptions } from 'maplibre-gl'
import { motionQuery } from '../media'

/** A discreet ring in the accent colour (never warm) on the point of the picked result. */
export function addSearchMarker(
  map: MapLibreMap,
  point: [number, number],
  options?: MarkerOptions,
): Marker {
  const element = document.createElement('div')
  element.className = 'search-marker'
  element.setAttribute('aria-hidden', 'true')
  return new Marker({ ...options, element }).setLngLat(point).addTo(map)
}

/** Flies, or jumps when the target says no time, telling the colours where the flight ends. The
    bearing is kept. `offset` puts the target that many pixels from the middle of the screen. */
export function moveCamera(
  map: MapLibreMap,
  { center, zoom, pitch, duration }: CameraTarget,
  offset: [number, number] = [0, 0],
): void {
  const data = { [FLIGHT]: { center, zoom, pitch, bearing: map.getBearing() } }
  const to = { center, zoom, pitch }
  if (duration > 0) map.flyTo({ ...to, offset, duration, essential: true }, data)
  // A jump takes no offset: an ease of no time does.
  else if (offset[0] || offset[1]) map.easeTo({ ...to, offset, duration }, data)
  else map.jumpTo(to, data)
}

/** Moves the camera to a result by the rule for its type. */
export function goToResult(map: MapLibreMap, result: SearchResult): void {
  const container = map.getContainer()
  moveCamera(
    map,
    cameraForResult(
      result,
      { width: container.clientWidth, height: container.clientHeight },
      motionQuery().matches,
    ),
  )
}
