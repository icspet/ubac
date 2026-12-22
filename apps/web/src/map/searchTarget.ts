import { cameraForResult, FLIGHT, type SearchResult } from '@ubac/map-engine'
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'

/** A discreet ring in the accent colour (never warm) on the point of the picked result. */
export function addSearchMarker(map: MapLibreMap, point: [number, number]): Marker {
  const element = document.createElement('div')
  element.className = 'search-marker'
  element.setAttribute('aria-hidden', 'true')
  return new Marker({ element }).setLngLat(point).addTo(map)
}

/** Moves the camera to a result by the rule for its type. The bearing is kept. */
export function goToResult(map: MapLibreMap, result: SearchResult): void {
  const container = map.getContainer()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const { center, zoom, pitch, duration } = cameraForResult(
    result,
    { width: container.clientWidth, height: container.clientHeight },
    reduced,
  )
  const data = { [FLIGHT]: { center, zoom, pitch, bearing: map.getBearing() } }
  if (duration === 0) map.jumpTo({ center, zoom, pitch }, data)
  else map.flyTo({ center, zoom, pitch, duration, essential: true }, data)
}
