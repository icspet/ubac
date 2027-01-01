import { type Colours, SLOPE_LAYER, SLOPE_SOURCE } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { BULLETINS_URL } from './avalancheCopy'
import { SLOPE_NOTE, STEEP_FACES_NOTE } from './filterNote'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LoadingColours } from './LoadingColours'
import { SlopeSwatch } from './SlopeSwatch'
import { UnknownKey, UnknownSwatch } from './UnknownKey'
import { unstopped } from './unstopped'
import { useReveal } from './useReveal'
import type { UnknownGround } from './useUnknownGround'
import { useViewSource } from './useViewSource'
import { ViewPanel } from './ViewPanel'

const SOURCE_UNKNOWN = 'Source unknown'

const classes = [
  { id: 30, label: '30–35°' },
  { id: 35, label: '35–40°' },
  { id: 40, label: '40–45°' },
  { id: 45, label: '45° and over' },
] as const

const COLOURS: Colours = { source: SLOPE_SOURCE, layers: [[SLOPE_LAYER, 'raster-opacity']] }

/** What `data-coverage` says of the ground in view, for tests and tools. */
function coverageOf({ zoomedOut, gaps, failed }: UnknownGround) {
  if (zoomedOut) return 'zoomed-out'
  if (gaps === 'pending') return 'pending'
  if (gaps !== 'none') return 'outside'
  return failed ? 'unknown' : 'covered'
}

interface Props {
  map: MapLibreMap | null
  unknown: UnknownGround
}

export function SlopeLegend({ map, unknown }: Props) {
  const coverage = coverageOf(unknown)
  const { source, reduced } = useViewSource(map)
  const zoomedOut = unknown.zoomedOut
  const colours = useReveal(map, COLOURS, { prefetch: 'slope' })
  // Something in view could not be read: whether all the colours are there is not known.
  const unread = unknown.failed && colours === 'shown'
  const said = zoomedOut
    ? 'Zoom in to see slope'
    : unknown.gaps === 'all'
      ? 'No slope data here yet'
      : unknown.gaps === 'part'
        ? 'No slope data in places'
        : ''
  return (
    <ViewPanel
      map={map}
      view="slope"
      label="Slope legend"
      id="slope-legend"
      data-coverage={coverage}
      data-source={source?.status ?? 'pending'}
      slots={{
        title: 'Slope',
        grey: true,
        loading: <LoadingColours state={unread ? 'incomplete' : colours} />,
        warning: <GlacierNote map={map} view="slope" />,
        status: (
          <>
            {/* Says the blank ground is unknown, so it is never read as under 30°
                (constitution I). Always mounted, so screen readers announce it. */}
            <p className="legend__status" role="status" {...unstopped(said)}>
              {(unknown.gaps === 'all' || unknown.gaps === 'part') && <UnknownSwatch />}
              {said}
            </p>
            {/* Not a detail: it says that something is not known (constitution I). */}
            {coverage === 'covered' && source?.status === 'unknown' && (
              <p className="legend__note" {...unstopped(SOURCE_UNKNOWN)}>
                {SOURCE_UNKNOWN}
              </p>
            )}
          </>
        ),
        details: (
          <>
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
          </>
        ),
        strip: (
          <ul className="legend__list">
            {classes.map((c) => (
              <li key={c.id} className="legend__row">
                <SlopeSwatch cls={c.id} />
                <span className="legend__figure">{c.label}</span>
              </li>
            ))}
            <UnknownKey>No data</UnknownKey>
          </ul>
        ),
        note: <p className="legend__note">{SLOPE_NOTE}</p>,
        links: (
          <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
            Avalanche bulletins
          </a>
        ),
      }}
      wide={(s) => (
        <>
          {/* First in the box, which hangs from its bottom: what is said comes and goes without
              moving the "i" (DESIGN.md). */}
          <LegendBox>{s.warning}</LegendBox>
          {s.status}
          <div className="legend__head">
            <h2 className="legend__title">{s.title}</h2>
            <Info label="Slope details">{s.details}</Info>
            {/* After the "i", so that the words never push it along. */}
            {s.loading}
          </div>
          {s.strip}
          {s.note}
          {s.links}
        </>
      )}
    />
  )
}
