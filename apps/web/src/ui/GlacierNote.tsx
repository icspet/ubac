import {
  glacierHatched,
  glacierLayerIds,
  type MapViewId,
  type SteadyMap,
  steadyGlaciers,
} from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect } from 'react'
import { GLACIER_HATCHED_NOTE, GLACIER_UNMARKED_NOTE } from './filterNote'
import { useInView } from './useInView'

/** The crevasse warning while a glacier is in view (spec 002, FR-023). */
export function GlacierNote({ map, view }: { map: MapLibreMap | null; view: MapViewId }) {
  const seen = useInView(map, glacierLayerIds)
  const hatched = glacierHatched(view)
  // Only with ice on the map: it draws ground again at each step of a zoom.
  useEffect(() => {
    if (map && seen && hatched) return steadyGlaciers(map as unknown as SteadyMap)
    return undefined
  }, [map, seen, hatched])
  if (!seen) return null
  return (
    <div className="glacier-note">
      {hatched && <span className="glacier-note__swatch" aria-hidden="true" />}
      <p className="legend__note">{hatched ? GLACIER_HATCHED_NOTE : GLACIER_UNMARKED_NOTE}</p>
    </div>
  )
}
