import { pisteGradeLayerIds } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'
import { legendHeight } from './publishHeight'

export const RELIEF_NOTE = 'Shading shows relief, not snow or aspect.'
const PISTE_NOTE =
  "Piste colours: the resort's own grade. Grey: another grade, or none in the map data."

/**
 * Whether a piste is on screen in the colour of its grade, asked each time the map rests. No zoom
 * or view tells this: an archive may have no grades, and so may the pistes in view.
 */
function useColouredPistes(map: MapLibreMap | null) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    if (!map) return
    const check = () => {
      // Before the style is read there are no layers to ask, and asking is an error.
      const layers = pisteGradeLayerIds().filter((id) => map.getLayer(id))
      setSeen(layers.length > 0 && map.queryRenderedFeatures({ layers }).length > 0)
    }
    check()
    map.on('idle', check)
    return () => {
      map.off('idle', check)
    }
  }, [map])
  return seen
}

/** Shown while no data layer is on: the grey shading is a hillshade, not snow or aspect. */
export function ReliefLegend({
  map,
  pisteGrades,
}: {
  map: MapLibreMap | null
  pisteGrades: boolean
}) {
  const coloured = useColouredPistes(map)
  return (
    <section
      ref={legendHeight}
      className="legend legend--relief surface"
      aria-label="Relief legend"
    >
      <p className="legend__note">{RELIEF_NOTE}</p>
      {pisteGrades && coloured && <p className="legend__note">{PISTE_NOTE}</p>}
    </section>
  )
}
