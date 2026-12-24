import { type CameraTarget, cameraForResult, FLIGHT, type SearchResult } from '@ubac/map-engine'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import { motionQuery } from '../media'

/** A discreet ring in the accent colour (never warm) on the point of the picked result. */
export function addSearchMarker(map: MapLibreMap, point: [number, number]): Marker {
  const element = document.createElement('div')
  element.className = 'search-marker'
  element.setAttribute('aria-hidden', 'true')
  return new Marker({ element }).setLngLat(point).addTo(map)
}

/** Flies, or jumps when the target says no time, telling the colours where the flight ends. The
    bearing is kept. */
export function moveCamera(
  map: MapLibreMap,
  { center, zoom, pitch, duration }: CameraTarget,
): void {
  const data = { [FLIGHT]: { center, zoom, pitch, bearing: map.getBearing() } }
  if (duration === 0) map.jumpTo({ center, zoom, pitch }, data)
  else map.flyTo({ center, zoom, pitch, duration, essential: true }, data)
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
