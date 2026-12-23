import {
  creditHtml,
  SLOPE_BASE_ZOOM,
  SLOPE_MIN_ZOOM,
  setViewCredit,
  type ViewSource,
  viewSource,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'

/** Same wait as the coverage check: a quick series of moves costs one read. */
const SETTLE_MS = 200

/** Same answer as before: keeps the state, so the legend and the map credit are not redone. */
const same = (a: ViewSource | undefined, b: ViewSource) =>
  a !== undefined &&
  a.status === b.status &&
  (a.status === 'known' ? a.source === (b as typeof a).source : true)

export interface ViewSourceState {
  /** The source under the view centre. `undefined` until read, and below Zmin where nothing is read. */
  source: ViewSource | undefined
  /** The view is between Zmin and the zoom the classes are computed at: the steepest class rule applies. */
  reduced: boolean
}

/**
 * Source and resolution of the elevation data at the view centre (T016, FR-011), read after the
 * map settles, and its credit in the map attribution while the hook is mounted. The read is
 * skipped below Zmin, where the layer is hidden. `credit: false` leaves the attribution to whoever
 * else reads the source: taking it back on unmount would take theirs too.
 */
export function useViewSource(map: MapLibreMap | null, { credit = true } = {}): ViewSourceState {
  const [state, setState] = useState<ViewSourceState>({ source: undefined, reduced: false })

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
      const zoom = map.getZoom()
      const reduced = zoom >= SLOPE_MIN_ZOOM && zoom < SLOPE_BASE_ZOOM
      if (zoom < SLOPE_MIN_ZOOM) {
        setState({ source: undefined, reduced: false })
        return
      }
      setState((s) => (s.reduced === reduced ? s : { ...s, reduced }))
      const { lng, lat } = map.getCenter()
      const current = new AbortController()
      abort = current
      viewSource(lng, lat, current.signal).then(
        (source) => {
          if (!current.signal.aborted)
            setState((s) =>
              same(s.source, source) && s.reduced === reduced ? s : { source, reduced },
            )
        },
        // Aborted by a newer move, which runs its own read.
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
    return () => {
      cancel()
      map.off('movestart', cancel)
      map.off('moveend', schedule)
    }
  }, [map])

  const { source } = state
  useEffect(() => {
    if (!map || !credit) return
    setViewCredit(map, source?.status === 'known' ? creditHtml(source) : undefined)
  }, [map, source, credit])

  // Back to the generic attribution when the legend goes away.
  useEffect(() => {
    if (!map || !credit) return
    return () => setViewCredit(map)
  }, [map, credit])

  return state
}
