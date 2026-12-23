import type { LineProfile } from '@ubac/map-engine/profile'
import { SAMPLE_STEP } from '@ubac/map-engine/profile'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type { ReactNode } from 'react'
import { LineCharts } from './LineCharts'

/** The European Avalanche Warning Services, as in the slope legend. An e2e test compares them. */
const BULLETINS_URL = 'https://www.avalanches.org/'

interface Props {
  map: MapLibreMap | null
  profile: LineProfile | null
  failed: boolean
  coarse: boolean
  broken: boolean
  /** The profile is of the line or trim before. */
  stale: boolean
  onRetry: () => void
  /** The trim: right under the charts, so that no message above moves it while it is dragged. */
  children?: ReactNode
}

/** The charts of a line, and everything that has to be said about them. */
export function LineProfileView(props: Props) {
  const { map, profile, failed, coarse, broken, stale, onRetry, children } = props
  const retry = (
    <button type="button" className="profile__button" onClick={onRetry}>
      Try again
    </button>
  )
  if (broken) {
    return (
      <>
        <p className="profile__status" role="status">
          The charts could not be made.
        </p>
        {retry}
      </>
    )
  }
  // Nothing to say about a line that is not the one read: "two points apart" would be false.
  if (!profile || (stale && profile.columns.length === 0)) return null
  if (profile.columns.length === 0) {
    return (
      <p className="profile__status" role="status">
        A chart needs two points apart.
      </p>
    )
  }
  return (
    <>
      {/* The old chart stays in its place, dimmed and out of reach, so the panel keeps its height. */}
      <div className="profile__charts" data-stale={stale} inert={stale}>
        <LineCharts map={map} profile={profile} stale={stale} />
      </div>
      {/* What never changes with the trim stays with the charts (constitution I). */}
      <div className="profile__notes" data-stale={stale} inert={stale}>
        <p className="profile__text">
          Terrain slope estimated from Mapterhorn elevation data.{' '}
          {profile.elevationSource === 'file'
            ? 'Line gradient from the file’s elevations.'
            : 'Line gradient from the same data.'}
        </p>
        <p className="profile__text">
          Slope is not avalanche danger. Short steep faces can read flatter than they are.
        </p>
        <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
          Avalanche bulletins
        </a>
      </div>
      {children}
      <div className="profile__notes" data-stale={stale} inert={stale}>
        <div role="status">
          {failed ? (
            <p className="profile__status">Some terrain data could not be loaded.</p>
          ) : (
            profile.missingTerrain && (
              <p className="profile__status">
                No terrain data for part of the line: the chart is hatched there.
              </p>
            )
          )}
          {profile.columns.some((c) => c.slope !== null && c.gradient === null) && (
            <p className="profile__status">
              No line gradient for part of the line: the strip at the top there is the terrain
              slope.
            </p>
          )}
          {profile.elevationSource === 'file' && profile.missingElevation && (
            <p className="profile__status">
              No elevation for part of the line: ascent and descent leave it out.
            </p>
          )}
          {profile.elevationSource === 'terrain' && profile.missingElevation && (
            <p className="profile__status">Ascent and descent leave out the part with no data.</p>
          )}
          {coarse && (
            <p className="profile__status">
              Coarser elevation data for part of the line: slopes can read flatter there.
            </p>
          )}
          {profile.step > SAMPLE_STEP && (
            <p className="profile__status">
              Long line: the terrain is read every {Math.ceil(profile.step)} m.
            </p>
          )}
        </div>
        {failed && retry}
      </div>
    </>
  )
}
