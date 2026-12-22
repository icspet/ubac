import { type DangerLevel, formatDay } from '@ubac/map-engine'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { AvalancheScale } from './AvalancheScale'
import { BULLETINS_URL, NOTES } from './avalancheCopy'
import { RegionCard } from './RegionCard'
import { type Summary, useSummaries } from './useBulletin'
import { type Tapped, useBulletinMap } from './useBulletinMap'

const NO_LEVELS: ReadonlyMap<string, DangerLevel> = new Map()

function levelsOf(summary: Summary): ReadonlyMap<string, DangerLevel> {
  if (summary.status !== 'ready') return NO_LEVELS
  const levels = new Map<string, DangerLevel>()
  for (const [region, { level }] of summary.regions) if (level) levels.set(region, level)
  return levels
}

function message(summary: Summary, levels: number, shapesFailed: boolean) {
  if (shapesFailed) return 'Cannot load the region shapes.'
  switch (summary.status) {
    case 'loading':
      return 'Loading'
    case 'none':
      return 'No bulletin published for this day.'
    case 'error':
      return 'Cannot load the bulletins.'
    default:
      return levels === 0 ? 'No region has a bulletin on this day.' : ''
  }
}

/** The legend and the card of the avalanche view. Nothing is asked for while it is not mounted. */
export function AvalancheView({ map }: { map: MapLibreMap | null }) {
  const { today, tomorrow, todaySummary, tomorrowSummary } = useSummaries()
  const [pickedTomorrow, pickTomorrow] = useState(false)
  const hasTomorrow = tomorrowSummary.status === 'ready'
  const isTomorrow = pickedTomorrow && hasTomorrow
  const day = isTomorrow ? tomorrow : today
  const summary = isTomorrow ? tomorrowSummary : todaySummary
  const levels = useMemo(() => levelsOf(summary), [summary])
  const [tapped, setTapped] = useState<Tapped | null>(null)
  const { shapesFailed } = useBulletinMap(
    map,
    { day, levels, loading: summary.status === 'loading' },
    setTapped,
  )

  const close = useCallback(() => {
    setTapped(null)
    map?.getCanvas().focus()
  }, [map])

  useEffect(() => {
    if (!tapped) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tapped, close])

  return (
    <>
      <section
        className="legend legend--avalanche surface"
        aria-label="Avalanche legend"
        data-card={tapped !== null}
      >
        <div className="legend__head">
          <h2 className="legend__title">
            Avalanche danger
            <span className="legend__day">{formatDay(day)}</span>
          </h2>
          {hasTomorrow && (
            <fieldset className="day-pick">
              <legend className="visually-hidden">Day</legend>
              {[false, true].map((next) => (
                <label key={String(next)}>
                  <input
                    type="radio"
                    name="bulletin-day"
                    checked={isTomorrow === next}
                    onChange={() => pickTomorrow(next)}
                  />
                  <span>{next ? 'Tomorrow' : 'Today'}</span>
                </label>
              ))}
            </fieldset>
          )}
        </div>
        {/* Always mounted, so screen readers announce the text when it is set or cleared. */}
        <p className="legend__status" role="status">
          {message(summary, levels.size, shapesFailed)}
        </p>
        <AvalancheScale />
        {NOTES.map((note) => (
          // The space keeps the two apart where they run as one paragraph.
          <Fragment key={note}>
            <p className="legend__note">{note}</p>{' '}
          </Fragment>
        ))}
        <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
          Official bulletins
        </a>
      </section>
      {tapped && <RegionCard tapped={tapped} day={day} summary={summary} onClose={close} />}
    </>
  )
}
