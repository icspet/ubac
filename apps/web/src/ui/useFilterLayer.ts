import { type FilterView, filterData, type TerrainFilter } from '@ubac/map-engine'
import type { createFilterLayer } from '@ubac/map-engine/filter-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'

type FilterLayer = ReturnType<typeof createFilterLayer>

declare global {
  interface Window {
    /** Exposed for end-to-end tests only. */
    __ubacFilterLayer?: FilterLayer
  }
}

/**
 * Paints the filter on the map while there is one, and says what of the view it shows. The layer
 * is loaded with the first filter and not before; with none, it and its worker are gone.
 */
export function useFilterLayer(map: MapLibreMap | null, filter: TerrainFilter | null) {
  const [view, setView] = useState<FilterView>({})
  const layer = useRef<FilterLayer>(undefined)
  const latest = useRef(filter)
  latest.current = filter
  const on = filter !== null

  useEffect(() => {
    if (!map || !on) return
    let dropped = false
    import('@ubac/map-engine/filter-layer')
      .then(({ createFilterLayer }) => {
        if (dropped || !latest.current) return
        layer.current = createFilterLayer(map, {
          data: filterData(),
          filter: latest.current,
          onView: setView,
        })
        if (import.meta.env.VITE_TEST_HOOKS) window.__ubacFilterLayer = layer.current
      })
      .catch((error) => {
        console.error('Cannot load the terrain filter:', error)
        if (!dropped) setView({ unavailable: true, notLoaded: true })
      })
    return () => {
      dropped = true
      layer.current?.destroy()
      layer.current = undefined
      setView({})
    }
  }, [map, on])

  useEffect(() => {
    if (filter) layer.current?.setFilter(filter)
  }, [filter])

  return view
}
