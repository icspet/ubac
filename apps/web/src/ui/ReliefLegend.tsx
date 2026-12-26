import { legendHeight } from './publishHeight'
export const RELIEF_NOTE = 'Shading shows relief, not snow or aspect.'

/** Shown while no data layer is on: the grey shading is a hillshade, not snow or aspect. */
export function ReliefLegend() {
  return (
    <section
      ref={legendHeight}
      className="legend legend--relief surface"
      aria-label="Relief legend"
    >
      <p className="legend__note">{RELIEF_NOTE}</p>
    </section>
  )
}
