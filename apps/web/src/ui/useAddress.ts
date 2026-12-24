import { type LinkedPoint, type MapViewId, type TerrainFilter, viewAddress } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'

/**
 * Safari refuses more than 100 history changes in 10 s. A change is written at once, or a reload
 * right after it would open the view before; only a burst, such as a held key, waits.
 */
const BURST = { writes: 10, ms: 3000 }

/**
 * Keeps the page's address saying the view, so that copying it is sharing. It adds no history
 * entry. MapLibre keeps the hash after it, and this leaves the hash as it is.
 */
export function useAddress(
  map: MapLibreMap | null,
  view: MapViewId,
  filter: TerrainFilter,
  /** Asked at each write: the hold of the hash changes with no change here. */
  point: () => LinkedPoint | null,
) {
  /** When the last writes were made, oldest first. */
  const written = useRef<number[]>([])
  useEffect(() => {
    const write = () => {
      const next = viewAddress(window.location.href, view, filter, point())
      if (next === window.location.href) return
      written.current = [...written.current, performance.now()].slice(-BURST.writes)
      window.history.replaceState(window.history.state, '', next)
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    let gone = false
    const schedule = () => {
      if (gone) return
      clearTimeout(timer)
      const [oldest = 0] = written.current
      const wait = oldest + BURST.ms - performance.now()
      if (written.current.length < BURST.writes || wait <= 0) write()
      else timer = setTimeout(write, wait)
    }
    schedule()
    // Back and Forward bring an entry with its old query: what is painted has not changed.
    window.addEventListener('popstate', schedule)
    // A move can end the hold of the hash. After the other listeners, one of which ends it.
    const moved = () => queueMicrotask(schedule)
    map?.on('moveend', moved)
    return () => {
      gone = true
      clearTimeout(timer)
      window.removeEventListener('popstate', schedule)
      map?.off('moveend', moved)
    }
  }, [map, view, filter, point])
}
