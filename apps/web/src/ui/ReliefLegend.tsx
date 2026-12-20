/** Shown while no data layer is on: the grey shading is a hillshade, not snow or aspect. */
export function ReliefLegend() {
  return (
    <section className="legend legend--relief surface" aria-label="Relief legend">
      <p className="legend__note">Shading shows relief, not snow or aspect.</p>
    </section>
  )
}
