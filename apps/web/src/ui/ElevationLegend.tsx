import { ELEVATION_BANDS } from '@ubac/map-engine'
import { RELIEF_NOTE } from './ReliefLegend'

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
      {/* The high bands are close to white, and the hillshade is over them. */}
      <p className="legend__note">{RELIEF_NOTE}</p>{' '}
      <p className="legend__note">Elevation data: Mapterhorn.</p>
    </section>
  )
}
