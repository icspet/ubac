/** The names on the poster: a few peaks, none over the line. A still picture has no other zoom. */
import { PEAK_LAYERS } from '@ubac/map-engine'
import { pointsAlong } from '@ubac/map-engine/poster'
import type { TrackLines } from '@ubac/map-engine/track'
import type { ExpressionSpecification, Map as MapLibreMap } from 'maplibre-gl'

const BLOCKER = 'ubac-poster-line-room'
const CLEAR = 'ubac-poster-clear'
/** Metres between the places of the line that hold names off, and the side of each, in points. */
const EVERY = 40
const ROOM = 18
/** Room round each name. MapLibre moves a name that may sit on any side this far from its summit
    too, so it is little: the names are thinned by height instead. */
const PADDING = 8
/** Summits lower than the top of the line by more than this are not named. */
const BELOW_TOP = 150

export function keepPeakNames(
  map: MapLibreMap,
  line: TrackLines,
  highest: number | null,
  /** Screen points; the map's own without it. */
  size?: number,
) {
  const peaks: string[] = Object.values(PEAK_LAYERS)
  for (const id of map.getLayersOrder()) {
    if (map.getLayer(id)?.type !== 'symbol') continue
    if (!peaks.includes(id)) {
      map.setLayoutProperty(id, 'visibility', 'none')
      continue
    }
    if (highest !== null) {
      const height: ExpressionSpecification = ['to-number', ['get', 'ele'], 0]
      map.setFilter(id, ['all', ['has', 'name'], ['>=', height, highest - BELOW_TOP]])
    }
    if (size) map.setLayoutProperty(id, 'text-size', size)
    map.setLayoutProperty(id, 'text-padding', PADDING)
    // The summit a line starts from has its triangle under the line: it is named all the same.
    map.setLayoutProperty(id, 'icon-optional', true)
    // A summit the line starts from keeps its name, beside it. One still picture: its cost is nil.
    map.setLayoutProperty(id, 'text-variable-anchor', ['top', 'left', 'right', 'bottom'])
  }
  // An invisible mark at each place of the line. It is placed before the names, being over them,
  // so a name that would cover it goes elsewhere or is left out.
  map.addImage(CLEAR, { width: 1, height: 1, data: new Uint8Array(4) })
  map.addSource(BLOCKER, {
    type: 'geojson',
    data: {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPoint', coordinates: pointsAlong(line, EVERY) },
    },
  })
  map.addLayer({
    id: BLOCKER,
    type: 'symbol',
    source: BLOCKER,
    layout: { 'icon-image': CLEAR, 'icon-size': ROOM, 'icon-allow-overlap': true },
  })
}
