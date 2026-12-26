import { MOUNTAIN_MIN_ZOOM } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useState } from 'react'
import { legendHeight } from './publishHeight'

export const RELIEF_NOTE = 'Shading shows relief, not snow or aspect.'
const PISTE_NOTE = "Piste colours: the resort's own grade. Grey: no colour grade."

/** Whether the map is near enough to draw ski pistes. */
function usePistesInReach(map: MapLibreMap | null) {
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!map) return
    const check = () => setNear(map.getZoom() >= MOUNTAIN_MIN_ZOOM.piste)
    check()
    map.on('zoom', check)
    return () => {
      map.off('zoom', check)
    }
  }, [map])
  return near
}

/** Shown while no data layer is on: the grey shading is a hillshade, not snow or aspect. */
export function ReliefLegend({
  map,
  pisteGrades,
}: {
  map: MapLibreMap | null
  pisteGrades: boolean
}) {
  const near = usePistesInReach(map)
  return (
    <section
      ref={legendHeight}
      className="legend legend--relief surface"
      aria-label="Relief legend"
    >
      <p className="legend__note">{RELIEF_NOTE}</p>
      {pisteGrades && near && <p className="legend__note">{PISTE_NOTE}</p>}
    </section>
  )
}
