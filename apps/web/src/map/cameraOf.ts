import type { CameraState } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'

export function cameraOf(map: MapLibreMap): CameraState {
  const { lng, lat } = map.getCenter()
  return { lng, lat, zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() }
}
