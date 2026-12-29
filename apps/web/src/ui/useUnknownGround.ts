import {
  createUnknownLayer,
  ELEVATION_LAYER,
  FILTER_LAYER,
  filterMinZoom,
  HILLSHADE_SOURCE,
  type MapViewId,
  SLOPE_MIN_ZOOM,
  SLOPE_SOURCE,
  slopeGaps,
  type TerrainFilter,
  UNKNOWN_PENDING,
  type UnknownState,
  type UnknownView,
  WINTER_MIN_ZOOM,
  WINTER_SOURCE,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useCallback, useEffect, useRef, useState } from 'react'

export interface UnknownGround extends UnknownState {
  /** Asks again for what could not be read. */
  retry: () => void
}

/** The views that paint the ground from terrain data; the others mark nothing (spec 021). */
function unknownView(view: MapViewId, filterZoom: number): UnknownView | null {
  switch (view) {
    case 'slope':
      return { source: SLOPE_SOURCE, minZoom: SLOPE_MIN_ZOOM, find: slopeGaps }
    case 'filter':
      // The id of the filter's source is its layer's.
      return { source: FILTER_LAYER, minZoom: filterZoom, find: slopeGaps }
    case 'winter':
      return {
        source: WINTER_SOURCE,
        minZoom: WINTER_MIN_ZOOM,
        // Its code comes with the layer's.
        find: async (tiles, signal) =>
          (await import('@ubac/map-engine/winter-layer')).winterGaps(tiles, signal),
        under: WINTER_SOURCE,
      }
    case 'elevation':
      return { source: HILLSHADE_SOURCE, minZoom: 0, under: ELEVATION_LAYER }
    default:
      return null
  }
}

/** Marks in grey the ground of the view that is not known, and says what there is of it. */
export function useUnknownGround(
  map: MapLibreMap | null,
  view: MapViewId,
  filter: TerrainFilter,
): UnknownGround {
  const [state, setState] = useState(UNKNOWN_PENDING)
  const layer = useRef<ReturnType<typeof createUnknownLayer>>(undefined)
  const filterZoom = filterMinZoom(filter)

  useEffect(() => {
    const config = unknownView(view, filterZoom)
    if (!map || !config) return
    const current = createUnknownLayer(map, config, setState)
    layer.current = current
    window.addEventListener('online', current.retry)
    return () => {
      window.removeEventListener('online', current.retry)
      current.destroy()
      layer.current = undefined
      // Nothing of one view is said of another.
      setState(UNKNOWN_PENDING)
    }
  }, [map, view, filterZoom])

  const retry = useCallback(() => layer.current?.retry(), [])
  return { ...state, retry }
}
