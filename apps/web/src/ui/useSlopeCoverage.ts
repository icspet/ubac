import {
  SLOPE_MIN_ZOOM,
  slopeViewCoverage,
  type ViewCoverage,
  viewSamplePoints,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'

/** `zoomed-out`: below Zmin the layer is hidden, so coverage is not checked (T017 says so). */
export type LegendCoverage = ViewCoverage | 'pending' | 'zoomed-out'

/** Wait after the map stops before checking, so a quick series of moves costs one check. */
const SETTLE_MS = 200

/**
 * Whether the slope archives cover the view: its centre, corners, edge midpoints and top edge,
 * with the top row kept under the horizon when the sky shows. Checked after each move
 * and again when the map goes idle: the terrain loads after the move ends, and a mountain under
 * the centre pushes the corners onto lower ground farther away, with no new `moveend`.
 * `minZoom` and `covers`: the first zoom of the view that asks and the archives it needs, for one
 * that is not the slope's. `covers` must be the same function on every render.
 */
export function useSlopeCoverage(
  map: MapLibreMap | null,
  minZoom = SLOPE_MIN_ZOOM,
  covers = slopeViewCoverage,
): LegendCoverage {
  const [coverage, setCoverage] = useState<LegendCoverage>('pending')

  useEffect(() => {
    if (!map) return
    let timer: number | undefined
    let abort: AbortController | undefined

    const cancel = () => {
      window.clearTimeout(timer)
      timer = undefined
      abort?.abort()
    }
    const check = () => {
      cancel()
      if (map.getZoom() < minZoom) {
        setCoverage('zoomed-out')
        return
      }
      const { clientWidth: w, clientHeight: h } = map.getContainer()
      const samples = viewSamplePoints(w, h, map.getPitch(), map.getVerticalFieldOfView())
      const points = samples.map((xy) => {
        const p = map.unproject(xy)
        return [p.lng, p.lat] as const
      })
      const current = new AbortController()
      abort = current
      covers(points, current.signal).then(
        (result) => {
          if (!current.signal.aborted) setCoverage(result)
        },
        // Aborted by a newer move, which runs its own check, or a view whose code did not load.
        () => {},
      )
    }
    const schedule = () => {
      cancel()
      timer = window.setTimeout(check, SETTLE_MS)
    }

    check()
    map.on('movestart', cancel)
    map.on('moveend', schedule)
    map.on('idle', schedule)
    return () => {
      cancel()
      map.off('movestart', cancel)
      map.off('moveend', schedule)
      map.off('idle', schedule)
    }
  }, [map, minZoom, covers])

  return coverage
}
