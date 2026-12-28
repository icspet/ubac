import { pisteGradeLayerIds } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GlacierNote } from './GlacierNote'
import { LegendBox } from './LegendBox'
import { legendHeight } from './publishHeight'
import { useInView } from './useInView'

export const RELIEF_NOTE = 'Shading shows relief, not snow or aspect.'
const PISTE_NOTE =
  "Piste colours: the resort's own grade. Grey, from closer: another grade, or none in the map data."

/** Shown while no data layer is on: the grey shading is a hillshade, not snow or aspect. */
export function ReliefLegend({
  map,
  pisteGrades,
}: {
  map: MapLibreMap | null
  pisteGrades: boolean
}) {
  // No zoom or view tells this: an archive may have no grades, and so may the pistes in view.
  const coloured = useInView(map, pisteGradeLayerIds)
  return (
    <section
      ref={legendHeight}
      className="legend legend--relief surface"
      aria-label="Relief legend"
    >
      <p className="legend__note">{RELIEF_NOTE}</p>
      {pisteGrades && coloured && <p className="legend__note">{PISTE_NOTE}</p>}
      <LegendBox>
        <GlacierNote map={map} view="relief" />
      </LegendBox>
    </section>
  )
}
