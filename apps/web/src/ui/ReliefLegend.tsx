import { pisteGradeLayerIds } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { GlacierNote } from './GlacierNote'
import { LegendBox } from './LegendBox'
import { useInView } from './useInView'
import { ViewPanel } from './ViewPanel'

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
    <ViewPanel
      map={map}
      view="relief"
      label="Relief legend"
      slots={{
        title: 'Relief',
        note: <p className="legend__note">{RELIEF_NOTE}</p>,
        details: pisteGrades && coloured && <p className="legend__note">{PISTE_NOTE}</p>,
        warning: <GlacierNote map={map} view="relief" />,
      }}
      wide={(s) => (
        <>
          {s.note}
          {s.details}
          <LegendBox>{s.warning}</LegendBox>
        </>
      )}
    />
  )
}
