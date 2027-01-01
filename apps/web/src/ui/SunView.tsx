import {
  clockText,
  DAY_MINUTES,
  formatDay,
  momentOf,
  type PlaceTime,
  placeTime,
  sunRelief,
} from '@ubac/map-engine'
import type { createSunLayer, Light, SunState } from '@ubac/map-engine/sun-layer'
import type { Map as MapLibreMap } from 'maplibre-gl'
import { useEffect, useRef, useState } from 'react'
import { DayPicker } from './DayPicker'
import { GlacierNote } from './GlacierNote'
import { Info } from './Info'
import { LegendBox } from './LegendBox'
import { LegendTrouble } from './LegendTrouble'
import { LoadingColours } from './LoadingColours'
import { UnknownKey } from './UnknownKey'
import { ViewPanel } from './ViewPanel'

/** On screen with the legend; the open calendar covers it for a moment (spec 016, FR-006). */
export const SUN_NOTE =
  'Sun and shade from the terrain, an estimate. Clouds and trees are not counted.'
const STEP_MINUTES = 10

export type LightAt = (lng: number, lat: number) => Light | undefined

const START: SunState = {
  status: 'loading',
  missing: false,
  incomplete: false,
  down: false,
  pictures: 0,
}

function now(): PlaceTime {
  const { day, minutes } = placeTime(new Date())
  return { day, minutes: Math.floor(minutes / STEP_MINUTES) * STEP_MINUTES }
}

/** The layer is there while this is mounted, and its code is loaded with it. */
function useSunLayer(
  map: MapLibreMap | null,
  at: Date,
  onLight: (lightAt: LightAt | null) => void,
) {
  const [state, setState] = useState(START)
  const [broken, setBroken] = useState(false)
  const layer = useRef<ReturnType<typeof createSunLayer>>(undefined)
  const latest = useRef(at)
  latest.current = at

  useEffect(() => {
    if (!map) return
    let dropped = false
    let pictures = START.pictures
    import('@ubac/map-engine/sun-layer')
      .then(({ createSunLayer }) => {
        if (dropped) return
        const made = createSunLayer(map, {
          getRelief: sunRelief,
          at: latest.current,
          onState: (next) => {
            setState((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next))
            if (next.pictures === pictures) return
            pictures = next.pictures
            // A new function, so that who asks hears that the answers have changed.
            onLight((lng, lat) => layer.current?.lightAt(lng, lat))
          },
        })
        layer.current = made
      })
      .catch((error) => {
        console.error('Cannot load the sun view:', error)
        if (!dropped) setBroken(true)
      })
    return () => {
      dropped = true
      layer.current?.destroy()
      layer.current = undefined
      onLight(null)
    }
  }, [map, onLight])

  const time = at.getTime()
  useEffect(() => layer.current?.setTime(new Date(time)), [time])

  return { ...state, broken, retry: () => layer.current?.retry() }
}

interface Props {
  map: MapLibreMap | null
  onLight: (lightAt: LightAt | null) => void
}

/** The legend of the sun view, with its day and hour. It opens on now, in the place's time. */
export function SunView({ map, onLight }: Props) {
  const [picked, setPicked] = useState(now)
  const today = placeTime(new Date()).day
  const at = momentOf(picked) ?? new Date()
  const { status, missing, incomplete, down, broken, retry } = useSunLayer(map, at, onLight)
  const failed = broken || status === 'failed'

  const said = failed
    ? 'Cannot compute sun and shade.'
    : status === 'far'
      ? 'Zoom in to see sun and shade'
      : [
          down && 'The sun is down.',
          incomplete &&
            status === 'shown' &&
            (missing ? 'Grey ground: no terrain data.' : 'Grey ground: too far to compute.'),
        ]
          .filter(Boolean)
          .join(' ')

  return (
    <ViewPanel
      map={map}
      view="sun"
      label="Sun legend"
      slots={{
        title: 'Sun',
        date: `${formatDay(picked.day)}, ${clockText(picked.minutes)}.`,
        status: (
          <LegendTrouble
            said={said}
            retry={!broken && (failed || (missing && status === 'shown')) && retry}
          />
        ),
        warning: <GlacierNote map={map} view="sun" />,
        details: <p className="legend__note">Hours are in Central European time.</p>,
        loading: (
          <LoadingColours
            state={!failed && status === 'loading' ? 'loading' : 'shown'}
            loading="Computing"
          />
        ),
        aside: (
          <div className="sun-when">
            <DayPicker
              value={picked.day}
              today={today}
              onChange={(day) => setPicked({ ...picked, day })}
            />
            {/* The slider says it to a screen reader. */}
            <span className="legend__figure" aria-hidden="true">
              {clockText(picked.minutes)}
            </span>
          </div>
        ),
        strip: (
          <>
            <input
              type="range"
              className="sun-hour"
              aria-label="Hour"
              aria-valuetext={clockText(picked.minutes)}
              min={0}
              max={DAY_MINUTES - STEP_MINUTES}
              step={STEP_MINUTES}
              value={picked.minutes}
              onChange={(e) => setPicked({ ...picked, minutes: Number(e.target.value) })}
            />
            <ul className="legend__list sun-key">
              <li className="legend__row">
                <span className="legend__swatch sun-key__shade" />
                Shade
              </li>
              <UnknownKey>Not computed</UnknownKey>
            </ul>
          </>
        ),
        note: <p className="legend__note">{SUN_NOTE}</p>,
      }}
      wide={(s) => (
        <>
          {/* What scrolls on a very low screen. The calendar opens over the legend, so it stays
              out. */}
          <LegendBox>
            {s.status}
            {s.warning}
          </LegendBox>
          <div className="sun-top">
            <div className="legend__head">
              <h2 className="legend__title">{s.title}</h2>
              <Info label="Sun details">{s.details}</Info>
              {s.loading}
            </div>
            {s.aside}
          </div>
          {s.strip}
          {s.note}
        </>
      )}
    />
  )
}
