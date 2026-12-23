import {
  type ColourState,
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
 * (spec 009). Says whether all of them are on the map, which the legend passes on: ground not
 * painted must not be read as ground with nothing to paint.
 * `prefetch`: what to read while a flight is on its way. `waiting`: something else is missing.
 * `painted`: names what the colours show, when that can change under the same view. `stale`: the
 * source may hold what was shown before, which then stays hidden until it has read the change,
 * whatever the hand or the time limit do.
 */
export function useReveal(
  map: MapLibreMap | null,
  colours: Colours,
  { prefetch, waiting = false, painted, stale = false }: Options = {},
): ColourState {
  const [state, setState] = useState<ColourState>('shown')
  const reveal = useRef<ReturnType<typeof createReveal>>(null)
  // Read when the reveal is made, which may be after `waiting` was set.
  const missing = useRef(waiting)
  missing.current = waiting
  const old = useRef(stale)
  old.current = stale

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
      onChange: setState,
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
    current.hold(old.current)
    current.wait(missing.current)
    window.addEventListener('online', current.retry)
    return () => {
      window.removeEventListener('online', current.retry)
      ahead?.abort()
      current.destroy()
      reveal.current = null
    }
  }, [map, colours, prefetch])

  // Held again, so that the old colours are never seen under the words for the new ones.
  const last = useRef(painted)
  useEffect(() => {
    if (last.current === painted) return
    last.current = painted
    reveal.current?.hold(old.current)
  }, [painted])

  useEffect(() => reveal.current?.wait(waiting), [waiting])

  return state
}

interface Options {
  prefetch?: 'slope' | 'elevation'
  waiting?: boolean
  painted?: string
  stale?: boolean
}
