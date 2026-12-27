import { glacierHatched, glacierLayerIds, type MapViewId } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GLACIER_HATCHED_NOTE, GLACIER_UNMARKED_NOTE } from './filterNote'
import { useInView } from './useInView'

/** The crevasse warning while a glacier is in view (spec 002, FR-023). */
export function GlacierNote({ map, view }: { map: MapLibreMap | null; view: MapViewId }) {
  const seen = useInView(map, glacierLayerIds)
  if (!seen) return null
  const hatched = glacierHatched(view)
  return (
    <div className="glacier-note">
      {hatched && <span className="glacier-note__swatch" aria-hidden="true" />}
      <p className="legend__note">{hatched ? GLACIER_HATCHED_NOTE : GLACIER_UNMARKED_NOTE}</p>
    </div>
  )
}
