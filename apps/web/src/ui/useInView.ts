import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'

/**
 * Whether any of these layers has something on screen, asked each time the map rests. `layerIds`
 * is a function of the map engine, the same one on every render.
 */
export function useInView(map: MapLibreMap | null, layerIds: () => string[]): boolean {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!map) return
    const check = () => {
      // Before the style is read there are no layers to ask, and asking is an error.
      const layers = layerIds().filter((id) => map.getLayer(id))
      setSeen(layers.length > 0 && map.queryRenderedFeatures({ layers }).length > 0)
    }
    check()
    map.on('idle', check)
    return () => {
      map.off('idle', check)
    }
  }, [map, layerIds])
  return seen
}
