import { type Colours, SLOPE_LAYER, SLOPE_SOURCE } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useState } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { LoadingColours } from './LoadingColours'
import { useReveal } from './useReveal'
import { useSlopeCoverage } from './useSlopeCoverage'
import { useViewSource } from './useViewSource'

const classes = [
  { id: 30, label: '30–35°' },
  { id: 35, label: '35–40°' },
  { id: 40, label: '40–45°' },
  { id: 45, label: '45° and over' },
] as const

const COLOURS: Colours = { source: SLOPE_SOURCE, layers: [[SLOPE_LAYER, 'raster-opacity']] }

interface Props {
  map: MapLibreMap | null
}

export function SlopeLegend({ map }: Props) {
  const coverage = useSlopeCoverage(map)
  const { source, reduced } = useViewSource(map)
  const zoomedOut = coverage === 'zoomed-out'
  const colours = useReveal(map, COLOURS, { prefetch: 'slope' })
  // The index of the archive could not be read: whether all the colours are there is not known.
  const unread = coverage === 'unknown' && colours === 'shown'
  // Phone only: the stylesheet hides the button and keeps everything open on wider screens.
  const [open, setOpen] = useState(false)

  return (
    <section
      id="slope-legend"
      className="legend legend--slope surface"
      aria-label="Slope legend"
      data-coverage={coverage}
      data-source={source?.status ?? 'pending'}
      data-open={open}
    >
      <div className="legend__head">
        <h2 className="legend__title">
          Slope
          <LoadingColours state={unread ? 'incomplete' : colours} />
        </h2>
        <button
          type="button"
          className="legend__toggle"
          aria-expanded={open}
          aria-controls="slope-legend-more"
          onClick={() => setOpen(!open)}
        >
          Details
        </button>
      </div>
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
      <div id="slope-legend-more" className="legend__more">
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
        <p className="legend__note">Elevation data: Mapterhorn.</p>
      </div>
      {/* Outside the folded part: a painted map is never shown without it (FR-012). Also when
          only part of the view has data, because that part is painted. */}
      {coverage !== 'pending' && !zoomedOut && (
        <p className="legend__note">Short steep faces can read flatter than they are.</p>
      )}
      <p className="legend__note">Slope is not avalanche danger.</p>
      <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
        Avalanche bulletins
      </a>
    </section>
  )
}
