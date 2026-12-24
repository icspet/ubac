import { type MapViewId, type TerrainFilter, viewAddress } from '@ubac/map-engine'
import { useEffect, useRef } from 'react'

/** Between two writes: Safari refuses more than 100 history changes in 10 s. */
const WRITE_GAP_MS = 300

/**
 * Keeps the page's address saying the view, so that copying it is sharing. It adds no history
 * entry. MapLibre keeps the hash after it, and this leaves the hash as it is.
 */
export function useAddress(view: MapViewId, filter: TerrainFilter) {
  const written = useRef(Number.NEGATIVE_INFINITY)
  useEffect(() => {
    const write = () => {
      const next = viewAddress(window.location.href, view, filter)
      if (next === window.location.href) return
      written.current = performance.now()
      window.history.replaceState(window.history.state, '', next)
    }
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      clearTimeout(timer)
      const wait = written.current + WRITE_GAP_MS - performance.now()
      timer = setTimeout(write, Math.max(0, wait))
    }
    schedule()
    // Back and Forward bring an entry with its old query: what is painted has not changed.
    window.addEventListener('popstate', schedule)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('popstate', schedule)
    }
  }, [view, filter])
}
