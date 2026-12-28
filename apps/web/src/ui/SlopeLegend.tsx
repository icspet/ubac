import { type Colours, SLOPE_LAYER, SLOPE_SOURCE } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { BULLETINS_URL } from './avalancheCopy'
import { SLOPE_NOTE, STEEP_FACES_NOTE } from './filterNote'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { legendHeight } from './publishHeight'
import { SlopeSwatch } from './SlopeSwatch'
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
  return (
    <section
      id="slope-legend"
      ref={legendHeight}
      className="legend legend--slope surface"
      aria-label="Slope legend"
      data-coverage={coverage}
      data-source={source?.status ?? 'pending'}
    >
      {/* First in the box, which hangs from its bottom: what is said comes and goes without moving
          the "i" (DESIGN.md). */}
      <LegendBox>
        <GlacierNote map={map} view="slope" />
      </LegendBox>
      {/* Says the blank ground is unknown, so it is never read as under 30° (constitution I). */}
      {/* Always mounted, so screen readers announce the text when it is set or cleared. */}
      <p className="legend__status" role="status">
        {zoomedOut
          ? 'Zoom in to see slope'
          : coverage === 'outside'
            ? 'No slope data here yet'
            : ''}
      </p>
      {/* Not a detail: it says that something is not known (constitution I). */}
      {coverage === 'covered' && source?.status === 'unknown' && (
        <p className="legend__note">Source unknown</p>
      )}
      <div className="legend__head">
        <h2 className="legend__title">Slope</h2>
        <Info label="Slope details">
          <p className="legend__note">
            Below <span className="legend__figure">30°</span> is not painted.
          </p>
          {coverage === 'covered' && source?.status === 'known' && (
            <p className="legend__note">
              Slope from {source.name},{' '}
              <span className="legend__figure">{source.resolution} m</span>
            </p>
          )}
          {!zoomedOut && reduced && (
            <p className="legend__note">
              Steepest class in each pixel when zoomed out, so steep ground can look larger.
            </p>
          )}
          <p className="legend__note">Elevation data: Mapterhorn.</p>
          {/* Also when only part of the view has data, because that part is painted (FR-012). */}
          {coverage !== 'pending' && !zoomedOut && (
            <p className="legend__note">{STEEP_FACES_NOTE}</p>
          )}
        </Info>
        {/* After the "i", so that the words never push it along. */}
        <LoadingColours state={unread ? 'incomplete' : colours} />
      </div>
      <ul className="legend__list">
        {classes.map((c) => (
          <li key={c.id} className="legend__row">
            <SlopeSwatch cls={c.id} />
            <span className="legend__figure">{c.label}</span>
          </li>
        ))}
      </ul>
      <p className="legend__note">{SLOPE_NOTE}</p>
      <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
        Avalanche bulletins
      </a>
    </section>
  )
}
