import type { LineProfile } from '@ubac/map-engine/profile'
import { SAMPLE_STEP } from '@ubac/map-engine/profile'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { type ReactNode, useRef } from 'react'
import { COARSE_NOTE, longLineNote, SLOPE_NOTE } from '../ui/filterNote'
import { LineCharts } from './LineCharts'
import { TerrainFigures } from './TerrainFigures'

/** The European Avalanche Warning Services, as in the slope legend. An e2e test compares them. */
export const BULLETINS_URL = 'https://www.avalanches.org/'

interface Props {
  map: MapLibreMap | null
  profile: LineProfile | null
  failed: boolean
  coarse: boolean
  broken: boolean
  /** The profile is of the line or trim before. */
  stale: boolean
  /** The key of the line's colours is up: it says what slope is not, and of coarse data. */
  keyed: boolean
  onRetry: () => void
  /** The trim: right under the charts, so that no message above moves it while it is dragged. */
  children?: ReactNode
}

/** The charts of a line, and everything that has to be said about them. */
export function LineProfileView(props: Props) {
  const { map, profile, failed, coarse, broken, stale, keyed, onRetry, children } = props
  const go = useRef<((column: number) => void) | null>(null)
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
        <LineCharts map={map} profile={profile} stale={stale} keyed={keyed} go={go} />
      </div>
      {/* Right under the charts, before the figures, so that it is the first thing read after
          them (constitution I). */}
      <div className="profile__notes" data-stale={stale} inert={stale}>
        {!keyed && (
          <>
            <p className="profile__text">{SLOPE_NOTE}</p>
            <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
              Avalanche bulletins
            </a>
          </>
        )}
        <TerrainFigures profile={profile} stale={stale} onShow={(column) => go.current?.(column)} />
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
          {coarse && !keyed && <p className="profile__status">{COARSE_NOTE}</p>}
          {profile.step > SAMPLE_STEP && (
            <p className="profile__status">{longLineNote(profile.step)}</p>
          )}
        </div>
        {failed && retry}
      </div>
    </>
  )
}
