import {
  glacierHatched,
  glacierLayerIds,
  type MapViewId,
  type SteadyMap,
  steadyGlaciers,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { useInView } from './useInView'

/**
 * Keeps the hatch on the ice at one size while the map zooms, only with ice in view: it draws ground
 * again at each step. Once per map: two of them would draw twice as much.
 */
export function useSteadyGlaciers(map: MapLibreMap | null, view: MapViewId): void {
  const drawn = useInView(map, glacierLayerIds) && glacierHatched(view)
  useEffect(() => {
    if (map && drawn) return steadyGlaciers(map as unknown as SteadyMap)
    return undefined
  }, [map, drawn])
}
