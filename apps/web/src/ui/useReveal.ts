import {
  type Colours,
  createReveal,
  crossfade,
  type FadeMap,
  prefetchColours,
  REVEAL_FADE_MS,
  REVEAL_LIMIT_MS,
  type RevealMap,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

/**
 * Brings the colours of the view in all at once, when the view is picked and after a flight
 * (spec 009). True while part of them is not on the map, which the legend says: ground not yet
 * painted must not be read as ground with nothing to paint.
 * `prefetch`: what to read while a flight is on its way. `waiting`: something else is missing.
 */
export function useReveal(
  map: MapLibreMap | null,
  colours: Colours,
  { prefetch, waiting = false }: { prefetch?: 'slope' | 'elevation'; waiting?: boolean } = {},
): boolean {
  const [loading, setLoading] = useState(false)
  const reveal = useRef<ReturnType<typeof createReveal>>(null)
  // Read when the reveal is made, which may be after `waiting` was set.
  const missing = useRef(waiting)
  missing.current = waiting

  useEffect(() => {
    if (!map) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let ahead: AbortController | undefined
    const current = createReveal(map as unknown as RevealMap, {
      ...colours,
      ...(!reduced && {
        fade: (change: () => void) => crossfade(map as unknown as FadeMap, change, REVEAL_FADE_MS),
      }),
      limitMs: REVEAL_LIMIT_MS,
      onChange: setLoading,
      onFlight: (destination) => {
        ahead?.abort()
        ahead = new AbortController()
        if (!prefetch) return
        const { clientWidth: width, clientHeight: height } = map.getContainer()
        const dem = map.getSource(colours.source) as unknown as { tileSize: number }
        prefetchColours(prefetch, destination, { width, height }, dem.tileSize, ahead.signal)
      },
    })
    reveal.current = current
    current.hold()
    current.wait(missing.current)
    return () => {
      ahead?.abort()
      current.destroy()
      reveal.current = null
    }
  }, [map, colours, prefetch])

  useEffect(() => reveal.current?.wait(waiting), [waiting])

  return loading
}
