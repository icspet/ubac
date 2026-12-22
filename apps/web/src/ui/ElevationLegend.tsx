import { ELEVATION_BANDS } from '@ubac/map-engine'

/** Highest band first, as on a mountain. */
const bands = ELEVATION_BANDS.toReversed()

export function ElevationLegend() {
  return (
    <section className="legend legend--elevation surface" aria-label="Elevation legend">
      <h2 className="legend__title">Elevation</h2>
      <ul className="legend__list">
        {bands.map((band) => (
          <li key={band.from} className="legend__row">
            <span className="legend__swatch" style={{ background: band.colour }} />
            <span className="legend__figure">{band.label}</span>
          </li>
        ))}
      </ul>
      <p className="legend__note">Elevation data: Mapterhorn.</p>
    </section>
  )
}
