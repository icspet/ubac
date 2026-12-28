/**
 * The stations on the map: a dot for each, a ring when its reading is old, and its depth beside it
 * where there is room. The same colours for any depth (spec 020, FR-006).
 */
import { grafit } from '@ubac/design-tokens'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import { ELEVATION_FONT } from '../labels/fonts'
import { ageOf, type Station } from '../stations/stations'

const SOURCE = 'ubac-stations'
export const STATIONS_DOTS = 'ubac-stations-dots'
export const STATIONS_DEPTHS = 'ubac-stations-depths'
/** Unseen: it holds the room of every dot, so that no number is written over one. */
const ROOM = 'ubac-stations-room'

const DOT_RADIUS = 6
const RING = 2
const ACROSS = 2 * (DOT_RADIUS + RING)

export const depthText = (cm: number): string => `${cm} cm`

export function stationsGeoJson(stations: readonly Station[], now: number) {
  return {
    type: 'FeatureCollection' as const,
    features: stations.map((station) => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [station.lon, station.lat] },
      properties: {
        name: station.name,
        label: depthText(station.depthCm),
        old: ageOf(station.time, now) === 'old',
        // Where two numbers would cross, the higher station's stays.
        order: -(station.altitude ?? 0),
      },
    })),
  }
}

/** Above all there is. Returns what draws the stations and what takes them away. */
export function createStationsLayer(map: MapLibreMap) {
  let data = stationsGeoJson([], 0)
  const add = () => {
    if (!map.hasImage(ROOM)) {
      const data = new Uint8Array(ACROSS * ACROSS * 4)
      map.addImage(ROOM, { width: ACROSS, height: ACROSS, data })
    }
    map.addSource(SOURCE, { type: 'geojson', data })
    map.addLayer({
      id: STATIONS_DOTS,
      type: 'circle',
      source: SOURCE,
      paint: {
        'circle-radius': DOT_RADIUS,
        'circle-color': grafit[50],
        'circle-opacity': ['case', ['get', 'old'], 0, 1],
        // A dark edge keeps a dot apart from light ground; a ring is light all round.
        'circle-stroke-color': ['case', ['get', 'old'], grafit[50], grafit[950]],
        'circle-stroke-width': RING,
      },
    })
    map.addLayer({
      id: STATIONS_DEPTHS,
      type: 'symbol',
      source: SOURCE,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': [ELEVATION_FONT],
        'text-size': 13,
        'text-anchor': 'left',
        'text-offset': [0.8, 0],
        'symbol-sort-key': ['get', 'order'],
      },
      paint: {
        'text-color': grafit[50],
        'text-halo-color': grafit[950],
        'text-halo-width': 1.5,
      },
    })
    // Over the numbers, so that it is placed before them.
    map.addLayer({
      id: ROOM,
      type: 'symbol',
      source: SOURCE,
      layout: { 'icon-image': ROOM, 'icon-allow-overlap': true, 'icon-padding': 0 },
    })
  }
  // Before the style is parsed nothing can be added.
  if (map.getStyle()?.layers.length) add()
  else map.once('style.load', add)

  return {
    show(stations: readonly Station[], now: number) {
      data = stationsGeoJson(stations, now)
      map.getSource<GeoJSONSource>(SOURCE)?.setData(data)
    },
    destroy() {
      map.off('style.load', add)
      // The map may be gone already, when the whole app unmounts.
      if (!map.style || !map.getSource(SOURCE)) return
      map.removeLayer(ROOM)
      map.removeLayer(STATIONS_DEPTHS)
      map.removeLayer(STATIONS_DOTS)
      map.removeSource(SOURCE)
    },
  }
}
