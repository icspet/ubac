import { isCoarse } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useSlopeCoverage } from './useSlopeCoverage'
import { useViewSource } from './useViewSource'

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
  const { source, reduced } = useViewSource(map)
  const zoomedOut = coverage === 'zoomed-out'
  // Where the source is unknown the data may be coarse, so the warning stays (constitution I).
  const coarse =
    source?.status === 'unknown' || (source?.status === 'known' && isCoarse(source.resolution))

  return (
    <section
      id="slope-legend"
      className="legend surface"
      aria-label="Slope legend"
      data-coverage={coverage}
      data-source={source?.status ?? 'pending'}
    >
      <h2 className="legend__title">Slope</h2>
      {/* Says the blank ground is unknown, so it is never read as under 30° (constitution I). */}
      {/* Always mounted, so screen readers announce the text when it is set or cleared. */}
      <p className="legend__status" role="status">
        {zoomedOut
          ? 'Zoom in to see slope'
          : coverage === 'outside'
            ? 'No slope data here yet'
            : ''}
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
      {coverage === 'covered' && source?.status === 'known' && (
        <p className="legend__note">
          Slope from {source.name}, <span className="legend__figure">{source.resolution} m</span>
        </p>
      )}
      {coverage === 'covered' && source?.status === 'unknown' && (
        <p className="legend__note">Source unknown</p>
      )}
      {!zoomedOut && reduced && (
        <p className="legend__note">
          Steepest class in each pixel when zoomed out, so steep ground can look larger.
        </p>
      )}
      {coverage === 'covered' && coarse && (
        <p className="legend__note">Short steep faces can read flatter where the data is coarse.</p>
      )}
      <p className="legend__note">
        Slope is measured over stretches of about <span className="legend__figure">7 m</span>.
      </p>
      <p className="legend__note">Slope is not avalanche danger.</p>
      <p className="legend__note">Elevation data: Mapterhorn.</p>
    </section>
  )
}
