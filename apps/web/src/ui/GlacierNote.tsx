import { glacierHatched, glacierLayerIds, type MapViewId } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GLACIER_NOTE, OUTLINE_NOTE } from './filterNote'
import { legendHeight } from './publishHeight'
import { useInView } from './useInView'

/** The crevasse warning of a legend, while a glacier is in view (spec 002, FR-023). */
export function GlacierNote({ map, view }: { map: MapLibreMap | null; view: MapViewId }) {
  const seen = useInView(map, glacierLayerIds)
  if (!seen) return null
  return (
    <div className="glacier-note">
      {glacierHatched(view) && <span className="glacier-note__swatch" aria-hidden="true" />}
      <p className="legend__note">
        {GLACIER_NOTE} {OUTLINE_NOTE}
      </p>
    </div>
  )
}

/** The Filter view has no legend of its own: one while there is a glacier to warn of. */
export function GlacierLegend({ map }: { map: MapLibreMap | null }) {
  const seen = useInView(map, glacierLayerIds)
  if (!seen) return null
  return (
    <section
      ref={legendHeight}
      className="legend legend--glacier surface"
      aria-label="Glacier legend"
    >
      <GlacierNote map={map} view="filter" />
    </section>
  )
}
