import type { Map as MapLibreMap } from 'maplibre-gl'
import { useSlopeCoverage } from './useSlopeCoverage'

const classes = [
  { id: 30, label: '30–35°' },
  { id: 35, label: '35–40°' },
  { id: 40, label: '40–45°' },
  { id: 45, label: '45° and over' },
] as const

interface Props {
  map: MapLibreMap | null
}

export function SlopeLegend({ map }: Props) {
  const coverage = useSlopeCoverage(map)

  return (
    <section
      id="slope-legend"
      className="legend surface"
      aria-label="Slope legend"
      data-coverage={coverage}
    >
      <h2 className="legend__title">Slope</h2>
      {/* Says the blank ground is unknown, so it is never read as under 30° (constitution I). */}
      {/* Always mounted, so screen readers announce the text when it is set or cleared. */}
      <p className="legend__status" role="status">
        {coverage === 'outside' ? 'No slope data here yet' : ''}
      </p>
      <ul className="legend__list">
        {classes.map((c) => (
          <li key={c.id} className="legend__row">
            <span className="legend__swatch" style={{ background: `var(--ubac-risc-${c.id})` }} />
            <span className="legend__figure">{c.label}</span>
          </li>
        ))}
      </ul>
      <p className="legend__note">
        Below <span className="legend__figure">30°</span> is not painted.
      </p>
      <p className="legend__note">Slope is not avalanche danger.</p>
      <p className="legend__note">Source: Mapterhorn elevation data.</p>
    </section>
  )
}
