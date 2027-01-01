import { formatForecastTime, formatReadingElevation } from '@ubac/map-engine'
import { depthText, hoursSince, STATION_SOURCES, type Station } from '@ubac/map-engine/stations'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { GlacierNote } from './GlacierNote'
import { Icon } from './Icon'
import { regionHeight } from './publishHeight'
import { LineWarning } from './SheetTabs'
import { StationNotes } from './StationNotes'

interface Props {
  map: MapLibreMap | null
  station: Station
  now: number
  onClose: () => void
}

/** One station's last reading. It has the place and the shape of a region's card. */
export function StationCard({ map, station, now, onClose }: Props) {
  const close = useRef<HTMLButtonElement>(null)
  const { id } = station

  // Focus follows each station opened, so that the keyboard and a screen reader land in the card.
  useEffect(() => {
    void id
    close.current?.focus({ preventScroll: true })
  }, [id])

  const hours = hoursSince(station.time, now)

  return (
    <section
      ref={regionHeight}
      className="region-card station-card surface"
      aria-label="Snow station"
    >
      <header className="region-card__head">
        <div>
          <h2 className="region-card__name">{station.name}</h2>
          <p className="region-card__source">
            {STATION_SOURCES.find((source) => source.id === station.source)?.name}
          </p>
        </div>
        <button
          type="button"
          ref={close}
          className="region-card__close icon-button"
          aria-label="Close snow station"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {/* It scrolls, so the keyboard has to reach it. */}
      <section
        className="region-card__body"
        aria-label="Station details"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus
        tabIndex={0}
      >
        <p className="station-card__figures">
          <span className="station-card__depth">{depthText(station.depthCm)}</span>
          <span className="region-card__band">
            {station.altitude === null
              ? 'Elevation unknown'
              : formatReadingElevation(station.altitude)}
          </span>
        </p>
        <p className="region-card__text">
          Measured {formatForecastTime(station.time)},{' '}
          {hours < 1 ? 'less than 1 h ago' : `${hours} h ago`}.
        </p>
        <StationNotes />
        <LineWarning />
        <div className="region-card__glacier">
          <GlacierNote map={map} view="stations" />
        </div>
      </section>
      <a
        className="legend__link region-card__link"
        href={BULLETINS_URL}
        target="_blank"
        rel="noopener"
      >
        Avalanche bulletins
      </a>
    </section>
  )
}
