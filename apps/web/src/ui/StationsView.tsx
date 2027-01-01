import { setCredit } from '@ubac/map-engine'
import {
  createStationsLayer,
  nearestStation,
  OLD_HOURS,
  SHOWN_HOURS,
  STATION_SOURCES,
  type Station,
} from '@ubac/map-engine/stations'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { BULLETINS_URL } from './avalancheCopy'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LegendTrouble } from './LegendTrouble'
import { LoadingColours } from './LoadingColours'
import { StationCard } from './StationCard'
import { StationNotes } from './StationNotes'
import { useEscape } from './useEscape'
import { useStations } from './useStations'
import { ViewPanel } from './ViewPanel'

/** Half the side of a touch target (48 px). */
const REACH_PX = 24

const CREDIT = `Snow depth: ${STATION_SOURCES.map(
  ({ name, url, licence }) => `<a href="${url}">${name}</a>${licence ? ` (${licence})` : ''}`,
).join(', ')}`

const NONE = `No station in view has a reading from the last ${SHOWN_HOURS} h.`

/** Where the stations are in the window, less those outside it. */
function onScreen(map: MapLibreMap, stations: readonly Station[]) {
  const { clientWidth, clientHeight } = map.getCanvas()
  // Of a tilted map, a place behind the camera projects into the window too.
  const bounds = map.getBounds()
  return stations.flatMap((station) => {
    const at: [number, number] = [station.lon, station.lat]
    if (!bounds.contains(at)) return []
    const { x, y } = map.project(at)
    const inside = x >= 0 && y >= 0 && x <= clientWidth && y <= clientHeight
    return inside ? [{ id: station.id, x, y }] : []
  })
}

interface Props {
  map: MapLibreMap | null
  /** While a line is drawn a tap adds a point, so it opens no station. */
  drawing?: boolean | undefined
}

/** The legend, the dots and the card of the stations view. Nothing is asked while not mounted. */
export default function StationsView({ map, drawing = false }: Props) {
  const { stations, now, loading, failed, allFailed, retry } = useStations()
  const [picked, pick] = useState<string>()
  const [inView, setInView] = useState(true)
  const station = stations.find(({ id }) => id === picked)
  const latest = useRef({ stations, drawing })
  latest.current = { stations, drawing }
  const layer = useRef<ReturnType<typeof createStationsLayer>>(undefined)

  useEffect(() => {
    if (!map) return
    layer.current = createStationsLayer(map)
    setCredit(map, 'stations', CREDIT)
    return () => {
      layer.current?.destroy()
      layer.current = undefined
      setCredit(map, 'stations')
    }
  }, [map])

  useEffect(() => layer.current?.show(stations, now), [stations, now])

  useEffect(() => {
    if (!map) return
    const look = () => setInView(onScreen(map, stations).length > 0)
    look()
    map.on('moveend', look)
    return () => {
      map.off('moveend', look)
    }
  }, [map, stations])

  useEffect(() => {
    if (!map) return
    const open = (at: { x: number; y: number }, reach: number) => {
      const { stations, drawing } = latest.current
      if (!drawing) pick(nearestStation(onScreen(map, stations), at, reach)?.id)
    }
    const onClick = (event: MapMouseEvent) => open(event.point, REACH_PX)
    // Enter on the focused map opens the station nearest its centre.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return
      event.preventDefault()
      open(map.project(map.getCenter()), Number.POSITIVE_INFINITY)
    }
    const canvas = map.getCanvas()
    map.on('click', onClick)
    canvas.addEventListener('keydown', onKey)
    return () => {
      map.off('click', onClick)
      canvas.removeEventListener('keydown', onKey)
    }
  }, [map])

  const close = useCallback(() => {
    pick(undefined)
    map?.getCanvas().focus()
  }, [map])

  useEffect(() => {
    if (drawing) pick(undefined)
  }, [drawing])

  // Its reading got too old, or its source is gone: the card goes, and the focus it had with it.
  useEffect(() => {
    if (picked && !station && document.activeElement === document.body) close()
  }, [picked, station, close])

  useEscape(station !== undefined, close, 'window')

  const said = [
    failed.length > 0 && `${failed.join(' and ')} did not load.`,
    !loading && !allFailed && !inView && NONE,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <>
      <ViewPanel
        map={map}
        view="stations"
        label="Stations legend"
        data-card={station !== undefined}
        slots={{
          title: 'Stations',
          status: <LegendTrouble said={said} retry={failed.length > 0 && retry} />,
          loading: <LoadingColours state={loading ? 'loading' : 'shown'} loading="Loading" />,
          details: (
            <>
              <p className="legend__note">
                Readings over {SHOWN_HOURS} h old are not shown. Some are automatic and not checked
                yet: a few centimetres can be an error of the sensor.
              </p>
              <p className="legend__note">
                No stations yet from Aragon, Andorra, Switzerland, Italy or Austria.
              </p>
            </>
          ),
          note: <StationNotes />,
          strip: (
            <ul className="stations-key">
              <li>
                <span className="stations-key__dot" aria-hidden="true" />
                Under {OLD_HOURS} h old
              </li>
              <li>
                <span className="stations-key__dot stations-key__dot--old" aria-hidden="true" />
                {OLD_HOURS} to {SHOWN_HOURS} h old
              </li>
            </ul>
          ),
          warning: <GlacierNote map={map} view="stations" />,
          source: (
            <p className="legend__note">
              Snow depth:{' '}
              {STATION_SOURCES.map(({ id, name, url }, i) => (
                <Fragment key={id}>
                  {i > 0 && ', '}
                  <a href={url} target="_blank" rel="noopener">
                    {name}
                  </a>
                </Fragment>
              ))}
              .
            </p>
          ),
          links: (
            <a className="legend__link" href={BULLETINS_URL} target="_blank" rel="noopener">
              Avalanche bulletins
            </a>
          ),
        }}
        wide={(s) => (
          <LegendBox>
            {s.status}
            <div className="legend__head">
              <h2 className="legend__title">{s.title}</h2>
              <Info label="Stations details">{s.details}</Info>
              {s.loading}
            </div>
            {s.note}
            {s.strip}
            {s.warning}
            {s.source}
            {s.links}
          </LegendBox>
        )}
      />
      {station && <StationCard map={map} station={station} now={now} onClose={close} />}
    </>
  )
}
